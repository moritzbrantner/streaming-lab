"use client";

import { useMemo, useState } from "react";

import {
  type ChunkLodPromotionStrategy,
  chunkLodScenarioRoutes,
  simulateChunkLodPromotion,
} from "../lib/chunk-lod-promotion";
import { CompareTable } from "./compare-table";
import { Bar, Experiment, Key, SelectControl } from "./experiment";
import { NumericControl } from "./numeric-control";
import { formatAverage } from "./spatial-world-streaming-experiment";

type ScenarioId = keyof typeof chunkLodScenarioRoutes;

const scenarioLabels: Record<ScenarioId, string> = {
  stationary: "Standing still, nothing loaded",
  steady: "Square route",
  reversal: "Rapid direction changes",
};

const strategies: { strategy: ChunkLodPromotionStrategy; label: string }[] = [
  { strategy: "direct", label: "Target detail at once" },
  { strategy: "dependent-refinements", label: "Refine step by step" },
  { strategy: "independent-checkpoints", label: "Separate copy per level" },
];

function formatBytes(value: number) {
  return value < 1024 * 1024
    ? `${(value / 1024).toFixed(0)} KiB`
    : `${(value / (1024 * 1024)).toFixed(1)} MiB`;
}

export function ChunkLodPromotionExperiment() {
  const [scenarioId, setScenarioId] = useState<ScenarioId>("steady");
  const [movementIntervalMs, setMovementIntervalMs] = useState(70);

  const comparisons = useMemo(
    () =>
      strategies.map(({ strategy, label }) => ({
        strategy,
        label,
        result: simulateChunkLodPromotion({
          strategy,
          route: chunkLodScenarioRoutes[scenarioId],
          movementIntervalMs,
          warmStart: scenarioId !== "stationary",
        }),
      })),
    [scenarioId, movementIntervalMs],
  );
  const [direct, refined] = comparisons.map(({ result }) => result);
  const averageOnly = (value: number | null) => formatAverage(value, 0);
  const maxWork = Math.max(...comparisons.map(({ result }) => result.generatedWorkMs), 1);
  const maxMemory = Math.max(...comparisons.map(({ result }) => result.peakRetainedBytes), 1);

  return (
    <Experiment
      id="chunk-lod-promotion"
      finding={
        <>
          With coarse chunks first, something new is visible after{" "}
          <Key>{averageOnly(refined.averageFirstRenderableMs)}</Key> on average. At target detail it
          takes {averageOnly(direct.averageFirstRenderableMs)}. The near field at full detail is
          ready after {averageOnly(refined.averageNearFieldCompleteMs)} and{" "}
          {averageOnly(direct.averageNearFieldCompleteMs)}.
        </>
      }
      controls={
        <>
          <SelectControl
            label="Movement"
            value={scenarioId}
            options={scenarioLabels}
            onChange={setScenarioId}
          />
          <NumericControl
            label="Time per chunk crossed"
            value={movementIntervalMs}
            min={5}
            max={500}
            step={5}
            unit="ms"
            hint={
              scenarioId === "stationary"
                ? "Not used while the player stands still."
                : "How long the player takes to cross one chunk. Less time means a faster player."
            }
            disabled={scenarioId === "stationary"}
            onCommit={setMovementIntervalMs}
            slider
          />
        </>
      }
      note="Times are modeled generation work, not a benchmark. Refining 8 to 16 to 32 costs the same as going to 32 directly when nothing is abandoned. Separate copies regenerate each level and keep more data in memory."
    >
      <CompareTable
        headers={[
          "Strategy",
          "First visible",
          "Near field ready",
          "Generated work",
          "Abandoned work",
          "Peak memory",
        ]}
        rows={comparisons.map(({ strategy, label, result }) => ({
          id: strategy,
          name: label,
          cells: [
            formatAverage(result.averageFirstRenderableMs, result.missedFirstRenderableWindows),
            formatAverage(result.averageNearFieldCompleteMs, result.missedNearFieldWindows),
            <>
              {result.generatedWorkMs.toFixed(0)} ms
              <Bar value={result.generatedWorkMs} max={maxWork} />
            </>,
            `${(result.discardedWorkMs + result.cancelledQueuedWorkMs).toFixed(0)} ms`,
            <>
              {formatBytes(result.peakRetainedBytes)} in {result.peakRetainedEntries} entries
              <Bar value={result.peakRetainedBytes} max={maxMemory} />
            </>,
          ],
        }))}
      />
    </Experiment>
  );
}
