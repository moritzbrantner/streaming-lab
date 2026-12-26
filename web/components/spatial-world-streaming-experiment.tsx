"use client";

import { Button } from "@moritzbrantner/ui/components/stable/button";
import { useMemo, useState } from "react";

import {
  type SpatialBoundaryPolicy,
  type SpatialChunkState,
  type SpatialPriorityStrategy,
  type SpatialTraversalStepResult,
  WORLDGEN_CACHE_LIMIT,
  simulateSpatialWorldStreaming,
} from "../lib/spatial-world-streaming";
import { CompareTable } from "./compare-table";
import { Experiment, Key, Legend, SelectControl, type Tone, toneClass } from "./experiment";
import { NumericControl } from "./numeric-control";
import { PlaybackControls, usePlayback } from "./playback";

type ScenarioId = "distance-restart" | "distance-retain" | "movement-retain" | "view-retain";
const scenarioLabels: Record<ScenarioId, string> = {
  "distance-restart": "Nearest first, restart",
  "distance-retain": "Nearest first",
  "movement-retain": "Movement first",
  "view-retain": "View first",
};
const scenarioHints: Record<ScenarioId, string> = {
  "distance-restart": "The closest missing chunk first. Forgets all waiting work at every move.",
  "distance-retain": "The closest missing chunk first. Waiting work is kept.",
  "movement-retain": "Prefers chunks in the direction of movement. Waiting work is kept.",
  "view-retain": "Prefers chunks that the player looks at. Waiting work is kept.",
};
const scenarioIds = Object.keys(scenarioLabels) as ScenarioId[];

export function formatAverage(value: number | null, misses: number) {
  const average = value === null ? "never" : `${value.toFixed(1)} ms`;
  return misses === 0 ? average : `${average}, ${misses} missed`;
}

const stateTone: Record<SpatialChunkState["state"], Tone> = {
  ready: "primary",
  generating: "warning",
  queued: "muted",
};

function ChunkWindow({ step }: { step: SpatialTraversalStepResult }) {
  const chunks = step.chunks.toSorted((left, right) => left.z - right.z || left.x - right.x);
  const count = (state: SpatialChunkState["state"]) =>
    chunks.filter((chunk) => chunk.state === state).length;
  return (
    <figure className="grid content-start gap-2">
      <div
        role="img"
        aria-label={`Chunks around the player at move ${step.index}: ${count("ready")} ready, ${count("generating")} generating, ${count("queued")} queued`}
        className="grid max-w-72 grid-cols-7 gap-1"
      >
        {chunks.map((chunk) => (
          <span
            key={`${chunk.x}:${chunk.z}`}
            title={`Chunk ${chunk.x}, ${chunk.z}: ${chunk.state}${chunk.viewFacing ? ", in view" : ""}`}
            className={`relative grid aspect-square place-items-center rounded-sm text-xs tabular-nums ${chunk.viewFacing ? "ring-2 ring-foreground/60" : ""}`}
          >
            {chunk.x === step.center[0] && chunk.z === step.center[1] ? (
              <span className="absolute inset-1 z-10 rounded-full border-2 border-foreground" />
            ) : null}
            <span
              className={`absolute inset-0 rounded-sm ${toneClass[stateTone[chunk.state]]} ${chunk.state === "ready" ? "opacity-35" : "opacity-60"}`}
            />
            <span className="relative">{chunk.resolution}</span>
          </span>
        ))}
      </div>
      <Legend
        items={[
          ["primary", "ready"],
          ["warning", "generating"],
          ["muted", "queued"],
        ]}
      />
      <figcaption className="text-xs text-muted-foreground">
        A chunk is one square of the world. The circle is the player, outlined chunks are in view.
        Numbers are the detail of a chunk: 32 is the finest, 8 the coarsest.
      </figcaption>
    </figure>
  );
}

export function SpatialWorldStreamingExperiment() {
  const [movementIntervalMs, setMovementIntervalMs] = useState(70);
  const [cacheLimit, setCacheLimit] = useState(WORLDGEN_CACHE_LIMIT);
  const [selected, setSelected] = useState<ScenarioId>("view-retain");
  const playback = usePlayback({ last: 12, start: 6, stepMs: 600 });
  const { at: move, show: setMove } = playback;

  const comparisons = useMemo(
    () =>
      scenarioIds.map((id) => {
        const [strategy, boundaryPolicy] = id.split("-") as [
          SpatialPriorityStrategy,
          SpatialBoundaryPolicy,
        ];
        return {
          id,
          result: simulateSpatialWorldStreaming({
            strategy,
            boundaryPolicy,
            movementIntervalMs,
            cacheLimit,
          }),
        };
      }),
    [movementIntervalMs, cacheLimit],
  );
  const queueScale = Math.max(...comparisons.map(({ result }) => result.maxQueueDepth), 1);
  const resultOf = (scenario: ScenarioId) => comparisons[scenarioIds.indexOf(scenario)].result;
  const shown = resultOf(selected);
  const other: ScenarioId =
    selected === "distance-restart" ? "distance-retain" : "distance-restart";
  const step = shown.steps[move - 1];

  return (
    <Experiment
      id="spatial-world-streaming"
      finding={
        <>
          “{scenarioLabels[selected]}” has a first useful chunk ready after{" "}
          <Key>
            {shown.averageFirstUsefulMs === null
              ? "no move"
              : `${shown.averageFirstUsefulMs.toFixed(1)} ms`}
          </Key>
          {shown.averageFirstUsefulMs === null ? "" : " on average"}
          {shown.missedFirstUsefulWindows > 0
            ? `, but is too late in ${shown.missedFirstUsefulWindows} of 12 moves`
            : ""}
          . It requests {shown.requestedChunks} chunks, “{scenarioLabels[other]}” requests{" "}
          {resultOf(other).requestedChunks}.
        </>
      }
      controls={
        <>
          <SelectControl
            label="Order shown"
            value={selected}
            options={scenarioLabels}
            hint={scenarioHints[selected]}
            onChange={setSelected}
          />
          <NumericControl
            label="Time per chunk crossed"
            value={movementIntervalMs}
            min={20}
            max={500}
            step={5}
            unit="ms"
            hint="How long the player takes to cross one chunk. Less time means a faster player."
            onCommit={setMovementIntervalMs}
            slider
          />
          <NumericControl
            label="Cache"
            value={cacheLimit}
            min={49}
            max={256}
            unit="chunks"
            hint="How many finished chunks stay in memory for a return."
            integer
            onCommit={setCacheLimit}
            slider
          />
          <NumericControl
            label="Move"
            value={move}
            min={1}
            max={12}
            unit="of 12"
            integer
            onCommit={setMove}
            slider
          />
        </>
      }
      note="The route starts with all 49 chunks ready. Generation cost is a fixed function of chunk position and resolution. A window is missed when the player crosses the next boundary before the needed chunk arrives. “Restart” throws away all waiting work at each boundary."
    >
      <PlaybackControls playback={playback} position={`Move ${move} of 12`} scrubber={false} />
      <div className="grid gap-6 md:grid-cols-[18rem_minmax(0,1fr)]">
        <ChunkWindow step={step} />
        <div className="grid content-start gap-3">
          <p className="text-sm">Chunks waiting at each move</p>
          {comparisons.map(({ id, result }) => (
            <div key={id} className="grid grid-cols-[9rem_minmax(0,1fr)] items-end gap-3">
              <span
                className={`text-xs ${id === selected ? "font-medium" : "text-muted-foreground"}`}
              >
                {scenarioLabels[id]}
              </span>
              <div className="flex h-12 items-end gap-0.5">
                {result.steps.map((item) => (
                  <Button
                    key={item.index}
                    variant="ghost"
                    aria-label={`${scenarioLabels[id]}, move ${item.index}: ${item.queueDepth} waiting`}
                    aria-pressed={id === selected && item.index === move}
                    title={`Move ${item.index}: ${item.queueDepth} waiting, ${item.requestedChunks} requested, ${item.retainedTasks} kept`}
                    className="h-full min-w-0 flex-1 items-end rounded-xs p-0"
                    onClick={() => {
                      setSelected(id);
                      setMove(item.index);
                    }}
                  >
                    <span
                      className={`w-full rounded-t-xs ${id === selected && item.index === move ? "bg-foreground" : "bg-primary"}`}
                      style={{ height: `${Math.max(3, (item.queueDepth / queueScale) * 100)}%` }}
                    />
                  </Button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <CompareTable
        headers={[
          "Order",
          "First useful chunk",
          "Near field ready",
          "Requested",
          "From cache",
          "Kept",
          "Most waiting",
          "Wasted work",
        ]}
        rows={comparisons.map(({ id, result }) => ({
          id,
          name: scenarioLabels[id],
          selected: id === selected,
          cells: [
            formatAverage(result.averageFirstUsefulMs, result.missedFirstUsefulWindows),
            formatAverage(result.averageNearFieldCompleteMs, result.missedNearFieldWindows),
            result.requestedChunks,
            result.cacheHits,
            result.retainedTasks,
            result.maxQueueDepth,
            `${result.wastedGenerationMs.toFixed(0)} ms`,
          ],
        }))}
      />
    </Experiment>
  );
}
