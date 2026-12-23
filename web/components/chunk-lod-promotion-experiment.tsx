"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
import { useMemo, useState } from "react";

import {
  type ChunkLodPromotionStrategy,
  chunkLodScenarioRoutes,
  simulateChunkLodPromotion,
} from "../lib/chunk-lod-promotion";
import { Bar, Experiment, SelectControl } from "./experiment";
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
  const maxWork = Math.max(...comparisons.map(({ result }) => result.generatedWorkMs), 1);
  const maxMemory = Math.max(...comparisons.map(({ result }) => result.peakRetainedBytes), 1);

  return (
    <Experiment
      id="chunk-lod-promotion"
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
            disabled={scenarioId === "stationary"}
            onCommit={setMovementIntervalMs}
            slider
          />
        </>
      }
      note="Times are modeled generation work, not a benchmark. Refining 8 to 16 to 32 costs the same as going to 32 directly when nothing is abandoned. Separate copies regenerate each level and keep more data in memory."
    >
      <Table className="tabular-nums">
        <TableHeader>
          <TableRow>
            <TableHead>Strategy</TableHead>
            <TableHead>First visible</TableHead>
            <TableHead>Near field ready</TableHead>
            <TableHead className="w-1/5">Generated work</TableHead>
            <TableHead>Abandoned work</TableHead>
            <TableHead className="w-1/5">Peak memory</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {comparisons.map(({ strategy, label, result }) => (
            <TableRow key={strategy}>
              <TableHead scope="row">{label}</TableHead>
              <TableCell>
                {formatAverage(
                  result.averageFirstRenderableMs,
                  result.missedFirstRenderableWindows,
                )}
              </TableCell>
              <TableCell>
                {formatAverage(result.averageNearFieldCompleteMs, result.missedNearFieldWindows)}
              </TableCell>
              <TableCell>
                {result.generatedWorkMs.toFixed(0)} ms
                <Bar value={result.generatedWorkMs} max={maxWork} />
              </TableCell>
              <TableCell>
                {(result.discardedWorkMs + result.cancelledQueuedWorkMs).toFixed(0)} ms
              </TableCell>
              <TableCell>
                {formatBytes(result.peakRetainedBytes)} in {result.peakRetainedEntries} entries
                <Bar value={result.peakRetainedBytes} max={maxMemory} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Experiment>
  );
}
