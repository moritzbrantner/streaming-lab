"use client";

import { useMemo, useState } from "react";

import { simulateSpatialWorldStreaming } from "../lib/spatial-world-streaming";
import { CompareTable } from "./compare-table";
import { Bar, Experiment, Key } from "./experiment";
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
  const [one, two, four] = comparisons.map(({ result }) => result);
  const maxPending = Math.max(...comparisons.map(({ result }) => result.maxQueueDepth), 1);

  return (
    <Experiment
      id="spatial-worker-lanes"
      finding={
        <>
          One worker finishes the chunks next to the player too late in{" "}
          <Key>
            {one.missedNearFieldWindows} of {one.steps.length}
          </Key>{" "}
          moves. With two workers it is {two.missedNearFieldWindows}, with four{" "}
          {four.missedNearFieldWindows}.
        </>
      }
      controls={
        <NumericControl
          label="Time per chunk crossed"
          value={movementIntervalMs}
          min={5}
          max={500}
          step={5}
          unit="ms"
          hint="How long the player takes to cross one chunk. Less time means a faster player."
          onCommit={setMovementIntervalMs}
          slider
        />
      }
      note="A worker generates one chunk at a time. “Missed” counts the moves that ended first. All workers share one priority queue, and running work is never interrupted. More workers change only how many chunks are generated at once. Times are modeled. Wasted work finished after it stopped being needed."
    >
      <CompareTable
        headers={[
          "Workers",
          "First useful chunk",
          "Near field ready",
          "Most waiting",
          "Wasted work",
          "Queue empty after",
          "Busy",
        ]}
        rows={comparisons.map(({ workerLanes, result }) => ({
          id: String(workerLanes),
          name: `${workerLanes} ${workerLanes === 1 ? "worker" : "workers"}`,
          cells: [
            formatAverage(result.averageFirstUsefulMs, result.missedFirstUsefulWindows),
            formatAverage(result.averageNearFieldCompleteMs, result.missedNearFieldWindows),
            <>
              {result.maxQueueDepth}
              <Bar value={result.maxQueueDepth} max={maxPending} />
            </>,
            `${result.wastedGenerationMs.toFixed(0)} ms`,
            `${result.durationMs.toFixed(0)} ms`,
            <>
              {result.workerUtilizationPercent.toFixed(1)}%, up to {result.maxBusyWorkers} at once
              <Bar value={result.workerUtilizationPercent} max={100} />
            </>,
          ],
        }))}
      />
    </Experiment>
  );
}
