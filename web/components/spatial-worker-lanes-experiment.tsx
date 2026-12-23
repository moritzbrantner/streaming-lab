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

import { simulateSpatialWorldStreaming } from "../lib/spatial-world-streaming";
import { Bar, Experiment } from "./experiment";
import { NumericControl } from "./numeric-control";
import { formatAverage } from "./spatial-world-streaming-experiment";

const laneCounts = [1, 2, 4] as const;

export function SpatialWorkerLanesExperiment() {
  const [movementIntervalMs, setMovementIntervalMs] = useState(35);
  const comparisons = useMemo(
    () =>
      laneCounts.map((workerLanes) => ({
        workerLanes,
        result: simulateSpatialWorldStreaming({
          strategy: "view",
          boundaryPolicy: "retain",
          movementIntervalMs,
          workerLanes,
        }),
      })),
    [movementIntervalMs],
  );
  const maxPending = Math.max(...comparisons.map(({ result }) => result.maxQueueDepth), 1);

  return (
    <Experiment
      id="spatial-worker-lanes"
      controls={
        <NumericControl
          label="Time per chunk crossed"
          value={movementIntervalMs}
          min={5}
          max={500}
          step={5}
          unit="ms"
          onCommit={setMovementIntervalMs}
          slider
        />
      }
      note="All workers share one priority queue, and running work is never interrupted. More workers change only how many chunks are generated at once. Times are modeled. Wasted work finished after it stopped being needed."
    >
      <Table className="tabular-nums">
        <TableHeader>
          <TableRow>
            <TableHead>Workers</TableHead>
            <TableHead>First useful chunk</TableHead>
            <TableHead>Near field ready</TableHead>
            <TableHead className="w-1/5">Most waiting</TableHead>
            <TableHead>Wasted work</TableHead>
            <TableHead>Queue empty after</TableHead>
            <TableHead className="w-1/5">Busy</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {comparisons.map(({ workerLanes, result }) => (
            <TableRow key={workerLanes}>
              <TableHead scope="row">{workerLanes}</TableHead>
              <TableCell>
                {formatAverage(result.averageFirstUsefulMs, result.missedFirstUsefulWindows)}
              </TableCell>
              <TableCell>
                {formatAverage(result.averageNearFieldCompleteMs, result.missedNearFieldWindows)}
              </TableCell>
              <TableCell>
                {result.maxQueueDepth}
                <Bar value={result.maxQueueDepth} max={maxPending} />
              </TableCell>
              <TableCell>{result.wastedGenerationMs.toFixed(0)} ms</TableCell>
              <TableCell>{result.durationMs.toFixed(0)} ms</TableCell>
              <TableCell>
                {result.workerUtilizationPercent.toFixed(1)}%, up to {result.maxBusyWorkers} at once
                <Bar value={result.workerUtilizationPercent} max={100} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Experiment>
  );
}
