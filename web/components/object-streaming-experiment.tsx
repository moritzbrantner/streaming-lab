"use client";

import { useMemo, useState } from "react";

import {
  type ObjectStreamingStrategy,
  objectLods,
  simulateObjectStreaming,
} from "../lib/object-streaming";
import { torusGeometry } from "../lib/torus";
import { Experiment, Key, Readings, SelectControl, SwitchControl } from "./experiment";
import { MeshView } from "./mesh-view";
import { NumericControl } from "./numeric-control";
import { PackageList } from "./package-list";
import { PlaybackControls, usePlayback } from "./playback";

const strategyLabels: Record<ObjectStreamingStrategy, string> = {
  "dependent-refinements": "Dependent refinements",
  "independent-lods": "Independent checkpoints",
};

const strategyExplanations: Record<ObjectStreamingStrategy, string> = {
  "dependent-refinements":
    "Each package adds only the difference from the previous level. That sends the fewest bytes, but one lost package blocks every later one.",
  "independent-lods":
    "Each package is a complete mesh. That sends more bytes, but a later level still works when an earlier one was lost.",
};

const playbackSteps = 40;
const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(2)} MB`;

export function ObjectStreamingExperiment() {
  const [bandwidthMbps, setBandwidthMbps] = useState(6);
  const [latencyMs, setLatencyMs] = useState(60);
  const [lossPercent, setLossPercent] = useState(18);
  const [retry, setRetry] = useState(false);
  const [strategy, setStrategy] = useState<ObjectStreamingStrategy>("dependent-refinements");

  const result = useMemo(
    () => simulateObjectStreaming({ bandwidthMbps, latencyMs, lossPercent, retry, strategy }),
    [bandwidthMbps, latencyMs, lossPercent, retry, strategy],
  );
  const totalMs = result.lods.at(-1)?.completedAtMs ?? 0;
  // At most four seconds, however slow the connection is.
  const playback = usePlayback({
    first: 0,
    last: playbackSteps,
    stepMs: Math.min(100, totalMs / playbackSteps),
  });
  const shownMs = playback.at === playbackSteps ? totalMs : (totalMs * playback.at) / playbackSteps;
  const level =
    result.lods.findLast((lod) => lod.availableAtMs !== null && lod.availableAtMs <= shownMs)
      ?.level ?? null;
  const best = result.bestAvailableLevel;
  const parts = useMemo(
    () =>
      level === null
        ? []
        : [{ id: `torus-${level}`, geometry: torusGeometry(objectLods[level].triangles) }],
    [level],
  );

  return (
    <Experiment
      id="objects-3d"
      finding={
        result.firstRenderableMs === null || best === null ? (
          <>
            <Key>No level</Key> arrives completely, so there is nothing to draw. Lower the loss or
            switch on the retry.
          </>
        ) : (
          <>
            The first mesh appears after <Key>{result.firstRenderableMs.toFixed(0)} ms</Key>. The
            last package ends at {totalMs.toFixed(0)} ms.{" "}
            {best === objectLods.length - 1
              ? "Full detail arrives too."
              : `It never gets better than level ${best} of ${objectLods.length - 1}, because packets are missing.`}
          </>
        )
      }
      controls={
        <>
          <SelectControl
            label="Packages"
            value={strategy}
            options={strategyLabels}
            hint={strategyExplanations[strategy]}
            onChange={setStrategy}
          />
          <NumericControl
            label="Packet loss"
            value={lossPercent}
            min={0}
            max={35}
            unit="%"
            hint="Chance that a packet never arrives."
            onCommit={setLossPercent}
            slider
          />
          <SwitchControl label="Retry missing packets once" checked={retry} onChange={setRetry} />
          <NumericControl
            label="Bandwidth"
            value={bandwidthMbps}
            min={0.5}
            max={20}
            step={0.5}
            unit="Mbps"
            onCommit={setBandwidthMbps}
            slider
          />
          <NumericControl
            label="Path latency"
            value={latencyMs}
            min={0}
            max={300}
            step={10}
            unit="ms"
            hint="Travel time added to every package."
            onCommit={setLatencyMs}
            slider
          />
        </>
      }
      note="Delivery is simulated. The torus is generated with the triangle count of the best complete level. Play shows the delivery from the start and takes at most four seconds, even when the simulated time is longer."
    >
      <PlaybackControls playback={playback} position={`${shownMs.toFixed(0)} ms`} />
      <div className="grid gap-5 md:grid-cols-2">
        <MeshView
          label={level === null ? "No complete mesh yet" : `Torus at level ${level}`}
          parts={parts}
          empty={shownMs < totalMs ? "Nothing to draw yet" : "No level arrived completely"}
        >
          {level === null
            ? "0 triangles"
            : `Level ${level}, ${objectLods[level].label.toLowerCase()}, ${objectLods[level].triangles.toLocaleString("en")} triangles`}
        </MeshView>
        <PackageList
          label="Packages by level of detail"
          empty=""
          items={result.lods.map((lod) => ({
            id: lod.level,
            title: `Level ${lod.level}, ${lod.label.toLowerCase()}`,
            detail: `${lod.triangles.toLocaleString("en")} triangles, ${Math.round(lod.payloadBytes / 1000).toLocaleString("en")} kB, ${lod.packetCount} packets`,
            status: lod.completedAtMs > shownMs ? "queued" : lod.status,
            message:
              lod.completedAtMs > shownMs
                ? "On its way"
                : `${
                    lod.status === "available"
                      ? `Usable after ${lod.availableAtMs?.toFixed(0)} ms`
                      : lod.status === "lost"
                        ? `${lod.remainingLostPackets} ${lod.remainingLostPackets === 1 ? "packet" : "packets"} missing`
                        : "Arrived, but an earlier level is missing"
                  }${lod.firstAttemptLostPackets > 0 && retry ? `, ${lod.firstAttemptLostPackets} retried` : ""}`,
          }))}
        />
      </div>
      <Readings
        items={[
          [
            "First usable mesh",
            result.firstRenderableMs === null
              ? "none"
              : `${result.firstRenderableMs.toFixed(0)} ms`,
          ],
          ["Best complete level", best ?? "none"],
          ["Payload", megabytes(result.payloadBytes)],
          ["Sent, with retries", megabytes(result.wireBytes)],
        ]}
      />
    </Experiment>
  );
}
