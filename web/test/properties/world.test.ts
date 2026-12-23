import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";

import {
  type ChunkLodPromotionStrategy,
  simulateChunkLodPromotion,
} from "../../lib/chunk-lod-promotion";
import {
  type SpatialBoundaryPolicy,
  type SpatialChunkCoord,
  type SpatialPriorityStrategy,
  planSpatialView,
  simulateSpatialWorldStreaming,
  worldgenChunkGenerationCostMs,
} from "../../lib/spatial-world-streaming";
import { settings } from "./settings";

/** A walk of single steps, including standing still and turning around. */
const route = fc
  .array(fc.constantFrom([1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]), {
    minLength: 1,
    maxLength: 14,
  })
  .map((moves) => {
    const path: SpatialChunkCoord[] = [[0, 0]];
    for (const [x, z] of moves) path.push([path.at(-1)![0] + x!, path.at(-1)![1] + z!]);
    return path;
  });
const walk = fc.record({
  route,
  strategy: fc.constantFrom<SpatialPriorityStrategy>("distance", "movement", "view"),
  boundaryPolicy: fc.constantFrom<SpatialBoundaryPolicy>("restart", "retain"),
  movementIntervalMs: fc.integer({ min: 5, max: 150 }),
  workerLanes: fc.integer({ min: 1, max: 8 }),
  cacheLimit: fc.integer({ min: 49, max: 110 }),
});
type Walk = typeof walk extends fc.Arbitrary<infer Value> ? Value : never;

type Job = { key: string; order: number; left: number; useless: boolean };

/**
 * The same scheduler, one millisecond at a time. It shares the plan of wanted chunks with the
 * model and nothing else: no events, no sorted queue, and the cache is a list from old to new.
 */
function tickByTick(input: Walk) {
  const unit = ([ax, az]: SpatialChunkCoord, [bx, bz]: SpatialChunkCoord) =>
    [bx - ax, bz - az] as const;
  const planAt = (index: number) => {
    const center = input.route[index]!;
    const view = unit(center, input.route[index + 1] ?? center);
    const movement = index === 0 ? view : unit(input.route[index - 1]!, center);
    return planSpatialView({ center, movement, view, strategy: input.strategy });
  };

  let plan = planAt(0);
  const used = new Map(plan.map(({ key }) => [key, 0]));
  let waiting: Job[] = [];
  const workers: (Job | undefined)[] = Array.from({ length: input.workerLanes });
  const nearField: (number | null)[] = [];
  let missing = new Set<string>();
  let movedAt = 0;
  let step = 0;
  let done = 0;
  let wasted = 0;
  let cancelled = 0;
  const startFreeWorkers = () => {
    for (let lane = 0; lane < workers.length && waiting.length > 0; lane += 1) {
      if (workers[lane]) continue;
      const next = waiting.reduce((best, job) => (job.order < best.order ? job : best));
      waiting.splice(waiting.indexOf(next), 1);
      workers[lane] = next;
    }
  };

  // Each worker that finishes takes its next chunk before the player moves.
  for (let now = 0; ; now += 1) {
    for (let lane = 0; lane < workers.length; lane += 1) {
      const job = workers[lane];
      if (!job || --job.left > 0) continue;
      workers[lane] = undefined;
      if (job.useless) wasted += 1;
      else {
        done += 1;
        used.set(job.key, now);
        if (used.size > input.cacheLimit) {
          const wanted = new Set(plan.map(({ key }) => key));
          const [oldest] = [...used]
            .filter(([key]) => !wanted.has(key))
            .sort(([a, first], [b, second]) => first - second || a.localeCompare(b));
          used.delete(oldest![0]);
        }
        if (missing.delete(job.key) && missing.size === 0) nearField[step - 1] = now - movedAt;
      }
      startFreeWorkers();
    }

    if (step + 1 < input.route.length && now === step * input.movementIntervalMs) {
      step += 1;
      movedAt = now;
      plan = planAt(step);
      const wanted = new Set(plan.map(({ key }) => key));
      const keep = (job: Job) =>
        input.boundaryPolicy === "retain" && !job.useless && wanted.has(job.key);
      cancelled += waiting.filter((job) => !keep(job)).length;
      waiting = waiting.filter(keep);
      for (const job of workers) if (job && !keep(job)) job.useless = true;
      const known = new Set([
        ...waiting.map(({ key }) => key),
        ...workers.flatMap((job) => (job && !job.useless ? [job.key] : [])),
      ]);
      for (const { key, generationMs } of plan) {
        if (used.has(key)) used.set(key, now);
        else if (!known.has(key))
          waiting.push({ key, order: 0, left: generationMs, useless: false });
      }
      for (const job of waiting) job.order = plan.findIndex(({ key }) => key === job.key);
      missing = new Set(plan.filter((c) => c.collision && !used.has(c.key)).map(({ key }) => key));
      nearField.push(missing.size === 0 ? 0 : null);
    }

    startFreeWorkers();
    if (step + 1 === input.route.length && !workers.some(Boolean)) {
      return { nearField, done, wasted, cancelled, now };
    }
  }
}

describe("chunks around a moving player", () => {
  test("the event scheduler matches a simulation of every millisecond", () => {
    fc.assert(
      fc.property(walk, (input) => {
        const result = simulateSpatialWorldStreaming(input);
        expect({
          nearField: result.steps.map((step) => step.nearFieldCompleteMs),
          done: result.completedChunks,
          wasted: result.staleCompletions,
          cancelled: result.cancelledQueuedTasks,
          now: result.durationMs,
        }).toEqual(tickByTick(input));
      }),
      { ...settings, numRuns: 100 },
    );
  });

  test("every requested chunk is finished, cancelled or wasted", () => {
    fc.assert(
      fc.property(walk, (input) => {
        const result = simulateSpatialWorldStreaming(input);
        expect(result.completedChunks + result.cancelledQueuedTasks + result.staleCompletions).toBe(
          result.requestedChunks,
        );
        expect(result.maxCacheSize).toBeLessThanOrEqual(input.cacheLimit);
        expect(result.maxBusyWorkers).toBeLessThanOrEqual(input.workerLanes);
      }),
      settings,
    );
  });
});

describe("coarse chunks first", () => {
  const strategies: ChunkLodPromotionStrategy[] = [
    "direct",
    "dependent-refinements",
    "independent-checkpoints",
  ];
  const input = fc.record({
    route,
    strategy: fc.constantFrom(...strategies),
    movementIntervalMs: fc.integer({ min: 5, max: 150 }),
    warmStart: fc.boolean(),
  });

  test("the work adds up and refinements keep one version of each chunk", () => {
    fc.assert(
      fc.property(input, (walked) => {
        const result = simulateChunkLodPromotion(walked);
        expect(result.discardedWorkMs).toBeLessThanOrEqual(result.generatedWorkMs);
        expect(result.discardedWorkMs > 0).toBe(result.staleCompletions > 0);
        const seen = new Set<string>();
        for (const [x, z] of walked.route) {
          for (let i = 0; i < 49; i += 1) seen.add(`${x + (i % 7)}:${z + Math.floor(i / 7)}`);
        }
        if (walked.strategy === "dependent-refinements") {
          expect(result.peakRetainedEntries).toBeLessThanOrEqual(seen.size);
          expect(result.staleCompletions + result.completedTasks).toBeGreaterThanOrEqual(
            result.promotions,
          );
        }
      }),
      settings,
    );
  });

  test("without jumps, separate versions cost the same as full detail at once", () => {
    fc.assert(
      fc.property(route, fc.integer({ min: 5, max: 150 }), (path, movementIntervalMs) => {
        const run = (strategy: ChunkLodPromotionStrategy) =>
          simulateChunkLodPromotion({ strategy, route: path, movementIntervalMs });
        expect(run("independent-checkpoints")).toEqual(run("direct"));
      }),
      settings,
    );
  });

  test("standing still ends with the same detail, at the known price", () => {
    fc.assert(
      fc.property(fc.integer({ min: -50, max: 50 }), fc.integer({ min: -50, max: 50 }), (x, z) => {
        const run = (strategy: ChunkLodPromotionStrategy) =>
          simulateChunkLodPromotion({ strategy, route: [[x, z]], warmStart: false });
        const [direct, refined, checkpoints] = strategies.map(run) as [
          ReturnType<typeof run>,
          ReturnType<typeof run>,
          ReturnType<typeof run>,
        ];
        let full = 0;
        let allLevels = 0;
        for (let dz = -3; dz <= 3; dz += 1) {
          for (let dx = -3; dx <= 3; dx += 1) {
            const distance = Math.max(Math.abs(dx), Math.abs(dz));
            const levels = ([8, 16, 32] as const).slice(0, distance <= 1 ? 3 : 4 - distance);
            const costs = levels.map((level) =>
              worldgenChunkGenerationCostMs(x + dx, z + dz, level),
            );
            full += costs.at(-1)!;
            allLevels += costs.reduce((sum, cost) => sum + cost, 0);
          }
        }
        expect(direct.generatedWorkMs).toBe(full);
        expect(refined.generatedWorkMs).toBe(full);
        expect(checkpoints.generatedWorkMs).toBe(allLevels);
        expect(refined.averageFirstRenderableMs!).toBeLessThan(direct.averageFirstRenderableMs!);
        for (const result of [direct, refined, checkpoints]) {
          expect(result.missedNearFieldWindows).toBe(0);
          expect(result.discardedWorkMs).toBe(0);
        }
      }),
      settings,
    );
  });
});
