"use client";

import { useMemo, useState } from "react";

import {
  type QueuePressurePolicy,
  type QueuePressureSample,
  simulateQueuePressure,
} from "../lib/queue-pressure";
import {
  ColumnChart,
  Experiment,
  Key,
  Legend,
  Readings,
  SelectControl,
  type Tone,
} from "./experiment";
import { NumericControl } from "./numeric-control";
import { EventList, Pipe, PlaybackControls, type PlaybackEvent, usePlayback } from "./playback";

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

const policyHints: Record<QueuePressurePolicy, string> = {
  pause: "The sender waits until the queue has drained to the low watermark.",
  "drop-newest": "A chunk that arrives is thrown away while there is no room below the mark.",
  "drop-oldest": "The chunk that waited longest is thrown away to make room.",
};

const eventTexts: Record<QueuePressurePolicy, { start: string; end: string }> = {
  pause: {
    start: "High watermark: the sender pauses",
    end: "Low watermark: the sender goes on",
  },
  "drop-newest": {
    start: "High watermark: new chunks are dropped",
    end: "Room again: new chunks are kept",
  },
  "drop-oldest": {
    start: "High watermark: old chunks are evicted",
    end: "Room again: nothing is evicted",
  },
};

const toneOf = (sample: QueuePressureSample): Tone =>
  sample.producerPaused ? "muted" : sample.pressured ? "warning" : "primary";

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

  const { samples, highWatermark, lowWatermark } = result;
  const playback = usePlayback({ last: samples.length, stepMs: 100 });
  const sample = samples[playback.at - 1];
  const reacts = (item: QueuePressureSample) =>
    policy === "pause" ? item.producerPaused : item.pressured;
  const events = samples.flatMap((item, index): PlaybackEvent[] => {
    const reacting = reacts(item);
    if (reacting === (index > 0 && reacts(samples[index - 1]))) return [];
    return [
      {
        step: index + 1,
        time: `${item.timeSeconds.toFixed(1)} s`,
        text: reacting ? eventTexts[policy].start : eventTexts[policy].end,
      },
    ];
  });
  const pauses = samples.filter(
    (item, index) => item.producerPaused && !samples[index - 1]?.producerPaused,
  ).length;
  const limits = [
    { value: highWatermark, label: "high" },
    ...(policy === "pause" ? [{ value: lowWatermark, label: "low" }] : []),
  ];
  const discarded = result.totalDroppedIncoming + result.totalEvictedQueued;
  const seconds = samples.length / 10;

  return (
    <Experiment
      id="watermarks"
      finding={
        policy === "pause" ? (
          pauses > 0 ? (
            <>
              The sender pauses{" "}
              <Key>
                {pauses} {pauses === 1 ? "time" : "times"}
              </Key>{" "}
              in {seconds} seconds and nothing is lost.{" "}
              {pauses > 5
                ? "Move the watermarks further apart to make it switch less often."
                : "Move the watermarks closer together to make it switch more often."}
            </>
          ) : (
            <>
              The queue peaks at <Key>{result.peakOccupancy.toFixed(1)}</Key> chunks and never
              reaches the high watermark of {highWatermark.toFixed(1)}, so the sender never pauses.
            </>
          )
        ) : discarded > 0 ? (
          <>
            <Key>{((discarded / result.totalOffered) * 100).toFixed(0)}%</Key> of the chunks are
            discarded.{" "}
            {policy === "drop-newest"
              ? "The sender never waits, and the receiver gets the older chunks."
              : "The sender never waits, and the receiver gets the newer chunks."}
          </>
        ) : (
          <>
            <Key>Nothing</Key> is discarded, because the queue never grows past the high watermark
            of {highWatermark.toFixed(1)} chunks.
          </>
        )
      }
      controls={
        <>
          <SelectControl
            label="Above the high watermark"
            value={policy}
            options={policyLabels}
            hint={policyHints[policy]}
            onChange={setPolicy}
          />
          <NumericControl
            label="Producer"
            value={producerRate}
            min={0}
            max={100}
            unit="chunks/s"
            hint="How fast the sender could send."
            onCommit={setProducerRate}
            slider
          />
          <NumericControl
            label="Consumer"
            value={consumerRate}
            min={0}
            max={100}
            unit="chunks/s"
            hint="How fast the receiver can use chunks."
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
            hint="Share of the capacity at which the queue reacts."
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
            disabled={policy !== "pause"}
            hint={
              policy === "pause"
                ? "The sender goes on when the queue has drained to this level."
                : "Only used by “Pause and resume”."
            }
            onCommit={setLowWatermarkPercent}
            slider
          />
        </>
      }
      note={policyExplanations[policy]}
    >
      <Pipe
        sender={{
          state:
            producerRate === 0
              ? "sends nothing"
              : sample.producerPaused
                ? "paused"
                : `${producerRate}/s`,
          stopped: producerRate === 0 || sample.producerPaused,
        }}
        receiver={{
          state: consumerRate === 0 ? "reads nothing" : `up to ${consumerRate}/s`,
          stopped: consumerRate === 0,
        }}
        fill={sample.occupancy}
        capacity={capacity}
        tone={toneOf(sample)}
        marks={limits}
      />
      <PlaybackControls playback={playback} position={`${sample.timeSeconds.toFixed(1)} s`} />
      <ColumnChart
        current={playback.at}
        label="Chunks in the queue"
        max={capacity}
        maxLabel={`Capacity ${capacity}`}
        start="0 s"
        end={`${seconds} s`}
        limits={limits}
        columns={samples.map((item) => {
          const lost = item.droppedIncomingInStep + item.evictedQueuedInStep;
          return {
            value: item.occupancy,
            tone: toneOf(item),
            title: `${item.timeSeconds.toFixed(1)} s: ${item.occupancy.toFixed(1)} queued, ${item.blockedInStep.toFixed(1)} held back, ${lost.toFixed(1)} discarded`,
          };
        })}
      />
      <Legend
        items={
          policy === "pause"
            ? [
                ["primary", "sender runs"],
                ["muted", "sender paused"],
              ]
            : [
                ["primary", "nothing discarded"],
                ["warning", "chunks discarded"],
              ]
        }
      />
      <EventList
        playback={playback}
        events={events}
        empty="The queue never reaches the high watermark."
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
