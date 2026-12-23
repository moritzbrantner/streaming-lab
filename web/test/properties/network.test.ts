import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";

import { chooseQuality, simulateAdaptiveBitrate, simulateNetwork } from "../../lib/models";
import { simulateObjectStreaming } from "../../lib/object-streaming";
import { settings } from "./settings";

const percent = fc.integer({ min: 0, max: 100 });
const seed = fc.integer({ min: 0, max: 0xffffffff });

describe("loss and retry", () => {
  test("a retry changes only the packets that were lost", () => {
    fc.assert(
      fc.property(percent, fc.nat({ max: 200 }), seed, (lossPercent, jitterMs, seedValue) => {
        const input = { packetCount: 60, lossPercent, jitterMs, seed: seedValue };
        const without = simulateNetwork({ ...input, retry: false });
        const withRetry = simulateNetwork({ ...input, retry: true });
        withRetry.packets.forEach((packet, index) => {
          const before = without.packets[index]!;
          if (before.status === "delivered") expect(packet).toEqual(before);
          else expect(packet.status).not.toBe("delivered");
          if (packet.status === "retried") expect(packet.latencyMs).toBeGreaterThanOrEqual(120);
        });
        expect(withRetry.lost + withRetry.retried).toBe(without.lost);
        expect(withRetry.delivered + withRetry.lost).toBe(60);
      }),
      settings,
    );
  });

  test("more loss never delivers a packet that less loss drops", () => {
    fc.assert(
      fc.property(percent, percent, seed, (first, second, seedValue) => {
        const run = (lossPercent: number) =>
          simulateNetwork({
            packetCount: 60,
            lossPercent,
            jitterMs: 40,
            retry: true,
            seed: seedValue,
          });
        expect(run(Math.min(first, second)).lost).toBeLessThanOrEqual(
          run(Math.max(first, second)).lost,
        );
      }),
      settings,
    );
  });
});

describe("adaptive bitrate", () => {
  test("more throughput never lowers the quality, and only the lowest one can stall", () => {
    const throughput = fc.double({ min: 0.01, max: 50, noNaN: true });
    fc.assert(
      fc.property(throughput, throughput, (first, second) => {
        const [slow, fast] = [Math.min(first, second), Math.max(first, second)];
        expect(chooseQuality(slow).bitrateMbps).toBeLessThanOrEqual(
          chooseQuality(fast).bitrateMbps,
        );
        for (const segment of simulateAdaptiveBitrate(first)) {
          if (segment.atRisk) expect(segment.quality.label).toBe("240p");
        }
      }),
      settings,
    );
  });
});

describe("progressive model", () => {
  const network = fc.record({
    bandwidthMbps: fc.integer({ min: 1, max: 100 }),
    latencyMs: fc.nat({ max: 300 }),
    lossPercent: percent,
    seed,
  });
  const strategy = fc.constantFrom("dependent-refinements" as const, "independent-lods" as const);

  test("a level is usable exactly when it arrived and everything it needs is usable", () => {
    fc.assert(
      fc.property(network, strategy, fc.boolean(), (input, chosen, retry) => {
        const result = simulateObjectStreaming({ ...input, strategy: chosen, retry });
        let previous = true;
        let clock = 0;
        for (const lod of result.lods) {
          const arrived = lod.remainingLostPackets === 0;
          const usable: boolean = arrived && (chosen === "independent-lods" || previous);
          expect(lod.status).toBe(usable ? "available" : arrived ? "blocked" : "lost");
          expect(lod.completedAtMs).toBeGreaterThan(clock);
          clock = lod.completedAtMs;
          previous = usable;
        }
        const usable = result.lods.filter((lod) => lod.status === "available");
        expect(result.bestTriangles).toBe(Math.max(0, ...usable.map((lod) => lod.triangles)));
        expect(result.wireBytes).toBeGreaterThanOrEqual(result.payloadBytes);
      }),
      settings,
    );
  });

  test("a retry only adds usable levels", () => {
    fc.assert(
      fc.property(network, strategy, (input, chosen) => {
        const run = (retry: boolean) =>
          simulateObjectStreaming({ ...input, strategy: chosen, retry }).lods;
        const retried = run(true);
        run(false).forEach((lod, level) => {
          expect(retried[level]!.firstAttemptLostPackets).toBe(lod.firstAttemptLostPackets);
          if (lod.status === "available") expect(retried[level]!.status).toBe("available");
        });
      }),
      settings,
    );
  });
});
