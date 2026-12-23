"use client";

import { useMemo, useState } from "react";

import {
  calculateChunkingMetrics,
  qualityLevels,
  simulateAdaptiveBitrate,
  simulateBuffer,
  simulateNetwork,
} from "../lib/models";
import {
  Bar,
  ColumnChart,
  Experiment,
  Legend,
  Readings,
  SwitchControl,
  toneClass,
} from "./experiment";
import { NumericControl } from "./numeric-control";

export function ChunkingExperiment() {
  const [chunkBytes, setChunkBytes] = useState(16_384);
  const [framingBytes, setFramingBytes] = useState(32);
  const metrics = useMemo(
    () => calculateChunkingMetrics(1_000_000, chunkBytes, framingBytes, 1_000_000),
    [chunkBytes, framingBytes],
  );
  const shownChunks = Math.min(metrics.chunks, 64);

  return (
    <Experiment
      id="chunking"
      controls={
        <>
          <NumericControl
            label="Chunk size"
            value={chunkBytes}
            min={1_024}
            max={131_072}
            step={1_024}
            unit="bytes"
            onCommit={setChunkBytes}
            slider
          />
          <NumericControl
            label="Framing per chunk"
            value={framingBytes}
            min={0}
            max={256}
            step={8}
            unit="bytes"
            onCommit={setFramingBytes}
            slider
          />
        </>
      }
      note="Real protocols add headers, indexes, checksums, encryption records and scheduling work around each piece, so the cost per chunk is rarely zero."
    >
      <figure className="grid gap-2 text-xs text-muted-foreground">
        <figcaption>
          {metrics.chunks > shownChunks
            ? `The first ${shownChunks} of ${metrics.chunks.toLocaleString("en")} chunks, framing drawn to scale`
            : "All chunks of 1 MB, framing drawn to scale"}
        </figcaption>
        <div
          role="img"
          aria-label={`1 MB divided into ${metrics.chunks} chunks`}
          className="flex h-24 gap-0.5"
        >
          {Array.from({ length: shownChunks }, (_, index) => (
            <span key={index} className="flex min-w-0 flex-1 overflow-hidden rounded-xs bg-primary">
              <span
                className="h-full bg-warning"
                style={{ width: `${(framingBytes / (chunkBytes + framingBytes)) * 100}%` }}
              />
            </span>
          ))}
        </div>
        <Legend
          items={[
            ["primary", "payload"],
            ["warning", "framing"],
          ]}
        />
      </figure>
      <Readings
        items={[
          ["Chunks for 1 MB", metrics.chunks.toLocaleString("en")],
          ["First chunk at 1 MB/s", `${metrics.firstChunkSerializationMs.toFixed(1)} ms`],
          ["Framing overhead", `${metrics.overheadBytes.toLocaleString("en")} B`],
          ["Payload share", `${metrics.efficiencyPercent.toFixed(2)}%`],
        ]}
      />
    </Experiment>
  );
}

export function BackpressureExperiment() {
  const [producerRate, setProducerRate] = useState(60);
  const [consumerRate, setConsumerRate] = useState(35);
  const [capacity, setCapacity] = useState(30);
  const result = useMemo(
    () => simulateBuffer({ producerRate, consumerRate, capacity }),
    [producerRate, consumerRate, capacity],
  );

  return (
    <Experiment
      id="backpressure"
      controls={
        <>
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
            label="Buffer capacity"
            value={capacity}
            min={5}
            max={100}
            step={5}
            unit="chunks"
            onCommit={setCapacity}
            slider
          />
        </>
      }
      note="If the producer stays faster than the consumer, a larger buffer only delays the moment of pressure. Backpressure keeps memory bounded."
    >
      <ColumnChart
        label="Chunks in the buffer"
        max={capacity}
        maxLabel={`Capacity ${capacity}`}
        start="0 s"
        end="4 s"
        columns={result.samples.map((sample) => ({
          value: sample.occupancy,
          title: `${sample.timeSeconds.toFixed(1)} s: ${sample.occupancy.toFixed(1)} chunks`,
        }))}
      />
      <Readings
        items={[
          ["Accepted from producer", result.totalProduced.toFixed(1)],
          ["Consumed", result.totalConsumed.toFixed(1)],
          ["Held back at producer", result.totalBlocked.toFixed(1)],
          ["Steps with a starved consumer", result.starvationSteps],
        ]}
      />
    </Experiment>
  );
}

const packetTone = { delivered: "primary", retried: "warning", lost: "destructive" } as const;

export function NetworkExperiment() {
  const [lossPercent, setLossPercent] = useState(12);
  const [jitterMs, setJitterMs] = useState(180);
  const [retry, setRetry] = useState(true);
  const result = useMemo(
    () => simulateNetwork({ lossPercent, jitterMs, retry }),
    [lossPercent, jitterMs, retry],
  );
  const slowest = Math.max(1, ...result.packets.map((packet) => packet.latencyMs ?? 0));

  return (
    <Experiment
      id="network"
      controls={
        <>
          <NumericControl
            label="Packet loss"
            value={lossPercent}
            min={0}
            max={40}
            unit="%"
            onCommit={setLossPercent}
            slider
          />
          <NumericControl
            label="Added jitter"
            value={jitterMs}
            min={0}
            max={500}
            step={10}
            unit="ms"
            onCommit={setJitterMs}
            slider
          />
          <SwitchControl label="Retry a lost packet once" checked={retry} onChange={setRetry} />
        </>
      }
      note="A file transfer usually waits for every byte. A live call may prefer a gap over stale audio. The question is what lateness costs for this stream."
    >
      <figure className="grid gap-2">
        <figcaption className="flex justify-between text-xs text-muted-foreground">
          <span>Latency of each packet</span>
          <span className="tabular-nums">{slowest.toFixed(0)} ms</span>
        </figcaption>
        <ol aria-label="Packet outcomes" className="flex h-52 gap-0.5 border-y sm:gap-1">
          {result.packets.map((packet) => (
            <li
              key={packet.index}
              data-status={packet.status}
              title={`Packet ${packet.index + 1}: ${packet.status}${packet.latencyMs === null ? "" : ` in ${packet.latencyMs.toFixed(0)} ms`}`}
              className="flex h-full min-w-0 flex-1 flex-col justify-end text-center text-[0.625rem] text-muted-foreground tabular-nums"
            >
              <span className="flex min-h-0 flex-1 items-end">
                <span
                  className={`w-full rounded-t-xs ${toneClass[packetTone[packet.status]]} ${packet.status === "lost" ? "opacity-30" : ""}`}
                  style={{
                    height: `${packet.latencyMs === null ? 100 : (packet.latencyMs / slowest) * 100}%`,
                  }}
                />
              </span>
              {packet.index + 1}
            </li>
          ))}
        </ol>
        <Legend
          items={[
            ["primary", "delivered"],
            ["warning", "delivered after a retry"],
            ["destructive", "lost"],
          ]}
        />
      </figure>
      <Readings
        items={[
          ["Delivered", `${result.delivered} of ${result.packets.length}`],
          ["Lost", result.lost],
          ["Recovered by a retry", result.retried],
          ["Average latency", `${result.averageLatencyMs.toFixed(0)} ms`],
        ]}
      />
    </Experiment>
  );
}

export function AdaptiveBitrateExperiment() {
  const [throughput, setThroughput] = useState(4);
  const segments = useMemo(() => simulateAdaptiveBitrate(throughput), [throughput]);
  const fastest = Math.max(...segments.map((segment) => segment.throughputMbps));

  return (
    <Experiment
      id="media"
      controls={
        <>
          <NumericControl
            label="Typical throughput"
            value={throughput}
            min={0.5}
            max={8}
            step={0.5}
            unit="Mbps"
            onCommit={setThroughput}
            slider
          />
          <dl className="grid gap-1 text-sm">
            {qualityLevels.map((quality) => (
              <div key={quality.label} className="flex justify-between">
                <dt>{quality.label}</dt>
                <dd className="text-muted-foreground tabular-nums">{quality.bitrateMbps} Mbps</dd>
              </div>
            ))}
          </dl>
        </>
      }
      note="The model keeps 20% headroom and takes the best quality below that. Real players also look at buffer depth, recent variance, segment length and the cost of switching."
    >
      <ol aria-label="Quality of eight segments" className="grid gap-3">
        {segments.map((segment) => (
          <li
            key={segment.index}
            className="grid grid-cols-[1.5rem_minmax(0,1fr)_5rem_3.5rem] items-center gap-3 text-sm tabular-nums"
          >
            <span className="text-muted-foreground">{segment.index + 1}</span>
            <span className="grid gap-1">
              <Bar value={segment.throughputMbps} max={fastest} tone="muted" />
              <Bar
                value={segment.quality.bitrateMbps}
                max={fastest}
                tone={segment.atRisk ? "destructive" : "primary"}
              />
            </span>
            <span className="text-right">{segment.throughputMbps.toFixed(1)} Mbps</span>
            <strong className="text-right font-medium">{segment.quality.label}</strong>
          </li>
        ))}
      </ol>
      <Legend
        items={[
          ["muted", "throughput"],
          ["primary", "bitrate of the chosen quality"],
          ...(segments.some((segment) => segment.atRisk)
            ? [["destructive", "chosen bitrate exceeds throughput"] as const]
            : []),
        ]}
      />
    </Experiment>
  );
}
