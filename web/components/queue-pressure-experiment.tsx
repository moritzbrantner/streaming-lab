"use client";

import { useMemo, useState } from "react";

import { type QueuePressurePolicy, simulateQueuePressure } from "../lib/queue-pressure";
import { ColumnChart, Experiment, Legend, Readings, SelectControl } from "./experiment";
import { NumericControl } from "./numeric-control";

const policyLabels: Record<QueuePressurePolicy, string> = {
  pause: "Pause and resume",
  "drop-newest": "Drop newest",
  "drop-oldest": "Drop oldest",
};

const policyExplanations: Record<QueuePressurePolicy, string> = {
  pause:
    "The high watermark pauses the producer and the low one releases it. The gap between them prevents rapid switching around a single threshold.",
  "drop-newest":
    "New arrivals are discarded above the high watermark. Queued work survives, which favors completeness over freshness.",
  "drop-oldest":
    "Queued work is evicted above the high watermark so that new arrivals can enter. The stream stays close to the present and loses its backlog.",
};

export function QueuePressureExperiment() {
  const [producerRate, setProducerRate] = useState(70);
  const [consumerRate, setConsumerRate] = useState(30);
  const [capacity, setCapacity] = useState(40);
  const [lowWatermarkPercent, setLowWatermarkPercent] = useState(35);
  const [highWatermarkPercent, setHighWatermarkPercent] = useState(75);
  const [policy, setPolicy] = useState<QueuePressurePolicy>("pause");

  const result = useMemo(
    () =>
      simulateQueuePressure({
        producerRate,
        consumerRate,
        capacity,
        lowWatermarkPercent,
        highWatermarkPercent,
        policy,
      }),
    [producerRate, consumerRate, capacity, lowWatermarkPercent, highWatermarkPercent, policy],
  );

  return (
    <Experiment
      id="watermarks"
      controls={
        <>
          <SelectControl
            label="Above the high watermark"
            value={policy}
            options={policyLabels}
            onChange={setPolicy}
          />
          <NumericControl
            label="Producer"
            value={producerRate}
            min={0}
            max={100}
            unit="chunks/s"
            onCommit={setProducerRate}
            slider
          />
          <NumericControl
            label="Consumer"
            value={consumerRate}
            min={0}
            max={100}
            unit="chunks/s"
            onCommit={setConsumerRate}
            slider
          />
          <NumericControl
            label="Queue capacity"
            value={capacity}
            min={20}
            max={100}
            step={5}
            unit="chunks"
            onCommit={setCapacity}
            slider
          />
          <NumericControl
            label="High watermark"
            value={highWatermarkPercent}
            min={lowWatermarkPercent + 5}
            max={95}
            step={5}
            unit="%"
            onCommit={setHighWatermarkPercent}
            slider
          />
          <NumericControl
            label="Low watermark"
            value={lowWatermarkPercent}
            min={5}
            max={highWatermarkPercent - 5}
            step={5}
            unit="%"
            onCommit={setLowWatermarkPercent}
            slider
          />
        </>
      }
      note={policyExplanations[policy]}
    >
      <ColumnChart
        label="Chunks in the queue"
        max={capacity}
        maxLabel={`Capacity ${capacity}`}
        start="0 s"
        end={`${result.samples.at(-1)?.timeSeconds.toFixed(0)} s`}
        limits={[
          { value: (capacity * highWatermarkPercent) / 100, label: "high" },
          { value: (capacity * lowWatermarkPercent) / 100, label: "low" },
        ]}
        columns={result.samples.map((sample) => {
          const discarded = sample.droppedIncomingInStep + sample.evictedQueuedInStep;
          return {
            value: sample.occupancy,
            tone: sample.producerPaused ? "muted" : sample.pressured ? "warning" : "primary",
            title: `${sample.timeSeconds.toFixed(1)} s: ${sample.occupancy.toFixed(1)} queued, ${sample.blockedInStep.toFixed(1)} held back, ${discarded.toFixed(1)} discarded`,
          };
        })}
      />
      <Legend
        items={[
          ["primary", "normal"],
          ["warning", "under pressure"],
          ["muted", "producer paused"],
        ]}
      />
      <Readings
        items={[
          ["Held back at producer", result.totalBlocked.toFixed(1)],
          ["Dropped on arrival", result.totalDroppedIncoming.toFixed(1)],
          ["Evicted from the queue", result.totalEvictedQueued.toFixed(1)],
          ["Pressure transitions", result.pressureTransitions],
        ]}
      />
    </Experiment>
  );
}
