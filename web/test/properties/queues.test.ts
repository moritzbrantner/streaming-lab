import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";

import { simulateBuffer } from "../../lib/models";
import { type QueuePressurePolicy, simulateQueuePressure } from "../../lib/queue-pressure";
import { settings } from "./settings";

/** Whole chunks per step, so that an array of numbered chunks can check the model exactly. */
const perStep = fc.nat({ max: 12 });
const stepsPerSecond = 10;

/** The same queue written as an array of numbered chunks. Shares no code with the model. */
function queueOfChunks(input: {
  produced: number;
  consumed: number;
  low: number;
  high: number;
  steps: number;
  policy: QueuePressurePolicy;
}) {
  const queue: number[] = [];
  const read: number[] = [];
  const lengths: number[] = [];
  let next = 0;
  let paused = false;
  let blocked = 0;
  let droppedIncoming = 0;
  let evicted = 0;
  for (let step = 0; step < input.steps; step += 1) {
    if (queue.length <= input.low) paused = false;
    const oldest = next;
    for (let count = 0; count < input.produced; count += 1) {
      if (input.policy === "pause" && (paused || queue.length === input.high)) {
        blocked += 1;
        continue;
      }
      const chunk = next++;
      if (input.policy === "drop-newest" && queue.length === input.high) {
        droppedIncoming += 1;
        continue;
      }
      queue.push(chunk);
      if (queue.length > input.high) {
        if (queue.shift()! < oldest) evicted += 1;
        else droppedIncoming += 1;
      }
    }
    if (input.policy === "pause" && queue.length === input.high) paused = true;
    read.push(...queue.splice(0, input.consumed));
    lengths.push(queue.length);
  }
  return { lengths, read, blocked, droppedIncoming, evicted };
}

describe("queues", () => {
  test("every policy matches a queue of real chunks", () => {
    fc.assert(
      fc.property(
        fc.constantFrom<QueuePressurePolicy>("pause", "drop-newest", "drop-oldest"),
        perStep,
        perStep,
        fc.integer({ min: 1, max: 5 }).map((value) => value * 20),
        fc.integer({ min: 1, max: 18 }),
        fc.integer({ min: 1, max: 19 }),
        (policy, produced, consumed, capacity, lowStep, highStep) => {
          fc.pre(lowStep < highStep);
          const result = simulateQueuePressure({
            producerRate: produced * stepsPerSecond,
            consumerRate: consumed * stepsPerSecond,
            capacity,
            lowWatermarkPercent: lowStep * 5,
            highWatermarkPercent: highStep * 5,
            policy,
          });
          const chunks = queueOfChunks({
            produced,
            consumed,
            low: (capacity * lowStep) / 20,
            high: (capacity * highStep) / 20,
            steps: result.samples.length,
            policy,
          });
          result.samples.forEach((sample, step) =>
            expect(sample.occupancy).toBeCloseTo(chunks.lengths[step]!, 6),
          );
          expect(result.totalConsumed).toBeCloseTo(chunks.read.length, 6);
          expect(result.totalBlocked).toBeCloseTo(chunks.blocked, 6);
          expect(result.totalDroppedIncoming).toBeCloseTo(chunks.droppedIncoming, 6);
          expect(result.totalEvictedQueued).toBeCloseTo(chunks.evicted, 6);
        },
      ),
      settings,
    );
  });

  test("no chunk appears or disappears without a count", () => {
    const rate = fc.double({ min: 0, max: 120, noNaN: true });
    fc.assert(
      fc.property(rate, rate, fc.integer({ min: 1, max: 100 }), (producer, consumer, capacity) => {
        const plain = simulateBuffer({ producerRate: producer, consumerRate: consumer, capacity });
        const left = plain.samples.at(-1)!.occupancy;
        expect(plain.totalProduced).toBeCloseTo(plain.totalConsumed + left, 6);
        expect(plain.totalProduced + plain.totalBlocked).toBeCloseTo(producer * 4, 6);
        for (const policy of ["pause", "drop-newest", "drop-oldest"] as const) {
          const result = simulateQueuePressure({
            producerRate: producer,
            consumerRate: consumer,
            capacity,
            lowWatermarkPercent: 35,
            highWatermarkPercent: 75,
            policy,
          });
          expect(result.totalOffered).toBeCloseTo(
            result.totalConsumed +
              result.totalBlocked +
              result.totalDroppedIncoming +
              result.totalEvictedQueued +
              result.samples.at(-1)!.occupancy,
            6,
          );
          expect(result.peakOccupancy).toBeLessThanOrEqual(result.highWatermark + 1e-9);
        }
      }),
      settings,
    );
  });
});
