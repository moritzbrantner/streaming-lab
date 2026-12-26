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
  Key,
  Legend,
  Readings,
  SwitchControl,
  toneClass,
} from "./experiment";
import { NumericControl } from "./numeric-control";
import { EventList, Pipe, PlaybackControls, type PlaybackEvent, usePlayback } from "./playback";

export function ChunkingExperiment() {
  const [chunkBytes, setChunkBytes] = useState(16_384);
  const [framingBytes, setFramingBytes] = useState(32);
  const metrics = useMemo(
    () => calculateChunkingMetrics(1_000_000, chunkBytes, framingBytes, 1_000_000),
    [chunkBytes, framingBytes],
  );
  const shownChunks = Math.min(metrics.chunks, 64);
  const framingPercent = 100 - metrics.efficiencyPercent;
  const framingWidth = `${(framingBytes / (chunkBytes + framingBytes)) * 100}%`;
  const lastChunkBytes = 1_000_000 - (metrics.chunks - 1) * chunkBytes;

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
            unit="bytes"
            hint="Payload in each chunk: the part of the file that it carries."
            onCommit={setChunkBytes}
            slider
            doubling
          />
          <NumericControl
            label="Framing per chunk"
            value={framingBytes}
            min={0}
            max={256}
            step={8}
            unit="bytes"
            hint="Added to every chunk, whatever its size."
            onCommit={setFramingBytes}
            slider
          />
        </>
      }
      finding={
        <>
          The first chunk of a 1 MB file arrives after{" "}
          <Key>{metrics.firstChunkSerializationMs.toFixed(1)} ms</Key> instead of 1,000 ms for the
          whole file, and {framingPercent.toFixed(framingPercent < 1 ? 2 : 1)}% of all bytes are
          framing.{" "}
          {framingPercent >= 5
            ? "Larger chunks would spend less on framing, but the first one would arrive later."
            : metrics.firstChunkSerializationMs >= 50
              ? "Smaller chunks would arrive sooner, at the price of more framing."
              : "Both costs are small here. Move the chunk size either way to see one of them grow."}
        </>
      }
      note="The time covers the payload at 1 MB/s, without framing and network delay. Real protocols add headers, indexes, checksums, encryption records and scheduling work around each piece, so the cost per chunk is rarely zero."
    >
      <figure className="grid gap-2 text-xs text-muted-foreground">
        <figcaption>One chunk, enlarged. Framing drawn to scale</figcaption>
        <div
          role="img"
          aria-label={`One chunk with ${framingBytes} bytes of framing and ${chunkBytes} bytes of payload`}
          className="flex h-10 overflow-hidden rounded-xs bg-primary"
        >
          <span
            className={`h-full bg-warning ${framingBytes > 0 ? "min-w-0.5" : ""}`}
            style={{ width: framingWidth }}
          />
        </div>
        <Legend
          items={[
            ["warning", `framing, ${framingBytes.toLocaleString("en")} B`],
            ["primary", `payload, ${chunkBytes.toLocaleString("en")} B`],
          ]}
        />
      </figure>
      <figure className="grid gap-2 text-xs text-muted-foreground">
        <figcaption>
          {metrics.chunks > shownChunks
            ? `The first ${shownChunks} of ${metrics.chunks.toLocaleString("en")} chunks`
            : `All ${metrics.chunks} chunks of the file`}
        </figcaption>
        <div
          role="img"
          aria-label={`1 MB divided into ${metrics.chunks} chunks`}
          className="flex h-16 gap-0.5"
        >
          {Array.from({ length: shownChunks }, (_, index) => (
            <span
              key={index}
              className="flex min-w-0 basis-0 overflow-hidden rounded-xs bg-primary"
              style={{ flexGrow: index === metrics.chunks - 1 ? lastChunkBytes / chunkBytes : 1 }}
            >
              <span className="h-full bg-warning" style={{ width: framingWidth }} />
            </span>
          ))}
        </div>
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
  const steps = result.samples.length;
  // The totals after each step, from the same model stopped earlier.
  const moments = useMemo(() => {
    const totals = Array.from({ length: steps }, (_, index) =>
      simulateBuffer({
        producerRate,
        consumerRate,
        capacity,
        durationSeconds: (index + 0.5) / 10,
      }),
    );
    return totals.map((total, index) => {
      const before = totals[index - 1];
      return {
        held: total.totalBlocked - (before?.totalBlocked ?? 0) > 1e-9,
        starved: total.starvationSteps > (before?.starvationSteps ?? 0),
      };
    });
  }, [producerRate, consumerRate, capacity, steps]);
  const playback = usePlayback({ last: steps, stepMs: 100 });
  const sample = result.samples[playback.at - 1];
  const moment = moments[playback.at - 1];
  const events = moments.flatMap(({ held, starved }, index): PlaybackEvent[] => {
    const before = moments[index - 1];
    const texts = [
      held && !before?.held ? "Buffer full: the sender is held back" : "",
      !held && before?.held ? "Room again: the sender goes on" : "",
      starved && !before?.starved ? "Buffer empty: the receiver waits" : "",
      !starved && before?.starved ? "Enough chunks again: the receiver goes on" : "",
    ].filter(Boolean);
    return texts.length === 0
      ? []
      : [
          {
            step: index + 1,
            time: `${result.samples[index].timeSeconds.toFixed(1)} s`,
            text: texts.join(". "),
          },
        ];
  });
  const firstHeld = moments.findIndex(({ held }) => held);

  return (
    <Experiment
      id="backpressure"
      finding={
        firstHeld >= 0 && result.starvationSteps > 0 ? (
          <>
            A buffer of <Key>{capacity} chunks</Key> is too small here: it cannot hold what moves in
            one step of 0.1 seconds. The sender is held back and the receiver still runs out.
          </>
        ) : firstHeld >= 0 ? (
          <>
            The buffer is full after <Key>{result.samples[firstHeld].timeSeconds.toFixed(1)} s</Key>
            . From then on the sender can only send as fast as the receiver reads. A larger buffer
            would only delay that moment.
          </>
        ) : result.starvationSteps > 0 ? (
          <>
            The sender is never held back, but the receiver runs out of chunks in{" "}
            <Key>
              {result.starvationSteps} of {steps}
            </Key>{" "}
            steps. A buffer cannot help a receiver that is faster than its sender.
          </>
        ) : (
          <>
            The buffer holds at most <Key>{result.peakOccupancy.toFixed(1)}</Key> of {capacity}{" "}
            chunks in these {steps / 10} seconds, so neither side has to wait.
          </>
        )
      }
      controls={
        <>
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
      note="Without backpressure the sender would keep going, and the waiting chunks would use more and more memory. The model works in steps of 0.1 seconds. The numbers above cover all 4 seconds."
    >
      <Pipe
        sender={{
          state:
            producerRate === 0 ? "sends nothing" : moment.held ? "held back" : `${producerRate}/s`,
          stopped: producerRate === 0 || moment.held,
        }}
        receiver={{
          state:
            consumerRate === 0 ? "reads nothing" : moment.starved ? "waits" : `${consumerRate}/s`,
          stopped: consumerRate === 0 || moment.starved,
        }}
        fill={sample.occupancy}
        capacity={capacity}
        tone={moment.held ? "warning" : "primary"}
      />
      <PlaybackControls playback={playback} position={`${sample.timeSeconds.toFixed(1)} s`} />
      <ColumnChart
        current={playback.at}
        label="Chunks in the buffer"
        max={capacity}
        maxLabel={`Capacity ${capacity}`}
        start="0 s"
        end="4 s"
        columns={result.samples.map((item, index) => ({
          value: item.occupancy,
          tone: moments[index].held ? "warning" : "primary",
          title: `${item.timeSeconds.toFixed(1)} s: ${item.occupancy.toFixed(1)} chunks`,
        }))}
      />
      <Legend
        items={[
          ["primary", "sender runs freely"],
          ["warning", "sender held back"],
        ]}
      />
      <EventList
        playback={playback}
        events={events}
        empty="Nobody has to wait with these settings."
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
  const average = (status: "delivered" | "retried") => {
    const times = result.packets.flatMap((packet) =>
      packet.status === status && packet.latencyMs !== null ? [packet.latencyMs] : [],
    );
    return `${(times.reduce((sum, time) => sum + time, 0) / times.length).toFixed(0)} ms`;
  };

  return (
    <Experiment
      id="network"
      finding={
        <>
          <Key>
            {result.delivered} of {result.packets.length}
          </Key>{" "}
          packets arrive.{" "}
          {result.retried > 0
            ? `A retry saved ${result.retried}. ${result.retried === 1 ? "It took" : "They took"} ${average("retried")} on average${result.delivered > result.retried ? `, against ${average("delivered")} for a packet that got through at once` : ""}.${result.lost > 0 ? ` ${result.lost} got lost twice.` : ""}`
            : result.lost === 0
              ? "None got lost, so there is nothing to retry."
              : retry
                ? `${result.lost} got lost twice.`
                : `${result.lost} ${result.lost === 1 ? "is" : "are"} missing for good. Switch on the retry to win some of them back, later.`}
        </>
      }
      controls={
        <>
          <NumericControl
            label="Packet loss"
            value={lossPercent}
            min={0}
            max={40}
            unit="%"
            hint="Chance that a packet never arrives."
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
            hint="Jitter is delay that differs from packet to packet. This is the most it can add."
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
          <span>Latency of each packet: time until it arrived</span>
          <span className="shrink-0 tabular-nums">{slowest.toFixed(0)} ms</span>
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
  const fastest = Math.max(
    ...segments.flatMap((segment) => [segment.throughputMbps, segment.quality.bitrateMbps]),
  );
  const switches = segments.filter(
    (segment, index) => index > 0 && segment.quality !== segments[index - 1].quality,
  ).length;
  const atRisk = segments.filter((segment) => segment.atRisk).length;
  const used = qualityLevels.filter((level) =>
    segments.some((segment) => segment.quality === level),
  );

  return (
    <Experiment
      id="media"
      finding={
        <>
          The player changes quality{" "}
          <Key>
            {switches} {switches === 1 ? "time" : "times"}
          </Key>{" "}
          in eight segments
          {used.length > 1
            ? `, between ${used[0].label} and ${used.at(-1)?.label}`
            : ` and stays at ${used[0].label}`}
          .{" "}
          {atRisk > 0
            ? `In ${atRisk} of them even the lowest quality needs more than the connection delivers, so the video could stop.`
            : "Every segment needs less than the connection delivers, so the video can keep playing."}
        </>
      }
      controls={
        <>
          <NumericControl
            label="Typical throughput"
            value={throughput}
            min={0.5}
            max={8}
            step={0.5}
            unit="Mbps"
            hint="What the connection delivers. It rises and falls around this value."
            onCommit={setThroughput}
            slider
          />
          <p className="text-sm">Bitrate each quality needs</p>
          <dl className="-mt-3 grid gap-1 text-sm">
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
      <p className="flex justify-between gap-3 text-xs text-muted-foreground">
        <span>Segments in playing order</span>
        <span>Throughput and chosen quality</span>
      </p>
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
