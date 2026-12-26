"use client";

import { Button } from "@moritzbrantner/ui/components/stable/button";
import { useEffect, useMemo, useState } from "react";

import {
  type RefinementManifest,
  applyMeshRefinement,
  parseMeshRefinementPackage,
  parseRefinementManifest,
} from "../lib/mesh-refinement";
import { type MeshGeometry, decodeEmbeddedGltf } from "../lib/object-asset";
import { fetchText, fetchVerifiedText, geometrySha256 } from "../lib/verified-fetch";
import { Experiment, Key, Readings, SelectControl, assetUrl } from "./experiment";
import { MeshView } from "./mesh-view";
import { LevelPicker, PackageList, type PackageStatus } from "./package-list";

type PackagingStrategy = "checkpoints" | "refinements";
type LostLevel = "none" | "1" | "2";
type StageState = {
  level: number;
  label: string;
  file: string;
  byteLength: number;
  status: PackageStatus;
  message: string;
};

const strategyLabels: Record<PackagingStrategy, string> = {
  refinements: "Dependent refinements",
  checkpoints: "Independent checkpoints",
};
const lossLabels: Record<LostLevel, string> = { none: "None", "1": "Level 1", "2": "Level 2" };

const file = (name: string) => assetUrl(`object-refinement/${name}`);

export function MeshRefinementExperiment() {
  const [strategy, setStrategy] = useState<PackagingStrategy>("refinements");
  const [lostLevel, setLostLevel] = useState<LostLevel>("none");
  const [run, setRun] = useState(0);
  const [manifest, setManifest] = useState<RefinementManifest | null>(null);
  const [stages, setStages] = useState<StageState[]>([]);
  const [arrived, setArrived] = useState<
    { level: number; geometry: MeshGeometry; sha256: string }[]
  >([]);
  /** A level the visitor went back to. Otherwise the best one is shown. */
  const [chosen, setChosen] = useState<number | null>(null);
  const best = arrived.at(-1);
  const active = arrived.find(({ level }) => level === chosen) ?? best ?? null;
  const [wireBytes, setWireBytes] = useState(0);
  const [streamError, setStreamError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const update = (level: number, status: PackageStatus, message: string) => {
      if (signal.aborted) return;
      setStages((current) =>
        current.map((stage) => (stage.level === level ? { ...stage, status, message } : stage)),
      );
    };

    const load = async () => {
      setStages([]);
      setArrived([]);
      setChosen(null);
      setWireBytes(0);
      setStreamError(null);

      const nextManifest = parseRefinementManifest(await fetchText(file("manifest.json"), signal));
      if (signal.aborted) return;
      setManifest(nextManifest);
      setStages(
        nextManifest.checkpoints.map((checkpoint, level) => {
          const refinement = level === 0 ? null : nextManifest.refinements[level - 1];
          const entry = strategy === "checkpoints" || refinement === null ? checkpoint : refinement;
          return {
            level,
            label: checkpoint.label,
            file: entry.file,
            byteLength: entry.byteLength,
            status: "queued",
            message: level === 0 ? "Both strategies need this checkpoint" : "Waiting",
          };
        }),
      );

      const baseEntry = nextManifest.checkpoints[0];
      update(0, "fetching", "Checking the base checkpoint");
      const baseText = await fetchVerifiedText(file(baseEntry.file), baseEntry, signal);
      let totalWireBytes = baseEntry.byteLength;
      let currentGeometry = decodeEmbeddedGltf(baseText);
      let currentSha256 = await geometrySha256(currentGeometry);
      let currentLevel = 0;
      if (currentSha256 !== baseEntry.geometrySha256) {
        throw new Error("base checkpoint geometry fingerprint mismatch");
      }
      if (signal.aborted) return;
      setArrived([{ level: 0, geometry: currentGeometry, sha256: currentSha256 }]);
      setWireBytes(totalWireBytes);
      update(
        0,
        "verified",
        `${currentGeometry.positions.length} vertices, ${currentGeometry.indices.length / 3} triangles`,
      );

      for (let level = 1; level < nextManifest.checkpoints.length; level += 1) {
        const checkpoint = nextManifest.checkpoints[level];
        const refinementEntry = nextManifest.refinements[level - 1];
        const entry = strategy === "checkpoints" ? checkpoint : refinementEntry;

        totalWireBytes += entry.byteLength;
        if (signal.aborted) return;
        setWireBytes(totalWireBytes);
        if (lostLevel === String(level)) {
          update(level, "lost", "Sent, but did not arrive");
          continue;
        }

        update(level, "fetching", "Received bytes are not usable yet");
        try {
          const text = await fetchVerifiedText(file(entry.file), entry, signal);

          if (strategy === "checkpoints") {
            const geometry = decodeEmbeddedGltf(text);
            const fingerprint = await geometrySha256(geometry);
            if (fingerprint !== checkpoint.geometrySha256) {
              throw new Error("checkpoint geometry fingerprint mismatch");
            }
            if (signal.aborted) return;
            currentGeometry = geometry;
            currentSha256 = fingerprint;
            currentLevel = level;
            update(level, "verified", "Complete mesh, independent of other levels");
            setArrived((current) => [...current, { level, geometry, sha256: fingerprint }]);
            continue;
          }

          const refinement = parseMeshRefinementPackage(text);
          if (
            refinement.fromLevel !== refinementEntry.fromLevel ||
            refinement.toLevel !== refinementEntry.toLevel ||
            refinement.baseGeometrySha256 !== refinementEntry.baseGeometrySha256 ||
            refinement.resultGeometrySha256 !== refinementEntry.resultGeometrySha256
          ) {
            throw new Error("refinement metadata does not match the manifest");
          }
          if (currentLevel !== refinement.fromLevel) {
            update(
              level,
              "blocked",
              `Needs level ${refinement.fromLevel}, but only level ${currentLevel} is complete`,
            );
            continue;
          }

          const candidate = applyMeshRefinement(currentGeometry, refinement, currentSha256);
          const candidateSha256 = await geometrySha256(candidate);
          if (candidateSha256 !== refinement.resultGeometrySha256) {
            throw new Error("refinement result fingerprint mismatch");
          }
          if (signal.aborted) return;
          currentGeometry = candidate;
          currentSha256 = candidateSha256;
          currentLevel = level;
          update(level, "verified", `Applied to level ${refinement.fromLevel}`);
          setArrived((current) => [
            ...current,
            { level, geometry: candidate, sha256: candidateSha256 },
          ]);
        } catch (error) {
          if (signal.aborted) return;
          update(level, "rejected", error instanceof Error ? error.message : String(error));
        }
      }
    };

    load().catch((error: unknown) => {
      if (!signal.aborted) setStreamError(error instanceof Error ? error.message : String(error));
    });
    return () => controller.abort();
  }, [strategy, lostLevel, run]);

  const parts = useMemo(
    () => (active ? [{ id: active.sha256, geometry: active.geometry }] : []),
    [active],
  );
  const checkpointBytes =
    manifest?.checkpoints.reduce((sum, entry) => sum + entry.byteLength, 0) ?? 0;
  const refinementBytes = manifest
    ? manifest.checkpoints[0].byteLength +
      manifest.refinements.reduce((sum, entry) => sum + entry.byteLength, 0)
    : 0;

  const savedPercent = `${(((checkpointBytes - refinementBytes) / checkpointBytes) * 100).toFixed(1)}%`;

  return (
    <Experiment
      id="mesh-refinements-3d"
      finding={
        !manifest || !best ? null : lostLevel === "none" ? (
          <>
            Refinements send <Key>{savedPercent}</Key> fewer bytes than complete checkpoints and end
            with the same mesh. Lose a package to see what that saving costs.
          </>
        ) : (
          <>
            Level {lostLevel} got lost. The best complete mesh is{" "}
            <Key>
              level {best.level} of {manifest.checkpoints.length - 1}
            </Key>
            .{" "}
            {lostLevel === "2"
              ? "No later package could make up for it."
              : strategy === "refinements"
                ? "Level 2 arrived, but it only describes changes to level 1."
                : "Level 2 is a complete mesh, so it does not need level 1."}
          </>
        )
      }
      controls={
        <>
          <SelectControl
            label="Packages"
            value={strategy}
            options={strategyLabels}
            hint={
              strategy === "refinements"
                ? "Each package holds only what changes from the level before."
                : "Each package holds a complete mesh."
            }
            onChange={setStrategy}
          />
          <SelectControl
            label="Lose a package"
            value={lostLevel}
            options={lossLabels}
            onChange={setLostLevel}
          />
          <Button variant="outline" onClick={() => setRun((value) => value + 1)}>
            Load again
          </Button>
        </>
      }
      note="Lose level 1 to see the difference. An independent level 2 still restores full detail. The refinement for level 2 arrives too, but its declared base geometry is missing, so the last complete mesh stays."
    >
      <LevelPicker
        levels={arrived.map(({ level }) => level)}
        shown={active?.level ?? 0}
        onShow={setChosen}
      />
      <div className="grid gap-5 md:grid-cols-2">
        <MeshView
          label={active ? `Verified mesh at level ${active.level}` : "No verified mesh yet"}
          parts={parts}
          empty="Waiting for the base mesh"
        >
          {active
            ? `Level ${active.level}, ${active.geometry.positions.length} vertices, ${active.geometry.indices.length / 3} triangles`
            : "Nothing verified yet"}
        </MeshView>
        <PackageList
          label="Packages by level of detail"
          error={streamError}
          empty="Loading the manifest"
          items={stages.map((stage) => ({
            id: stage.level,
            title: `Level ${stage.level}, ${stage.label.toLowerCase()}`,
            detail: `${stage.file}, ${stage.byteLength} B`,
            status: stage.status,
            message: stage.message,
          }))}
        />
      </div>
      {manifest ? (
        <Readings
          items={[
            ["Sent in this run", `${wireBytes} B`],
            ["All checkpoints", `${checkpointBytes} B`],
            ["Base and refinements", `${refinementBytes} B`],
            ["Saved by refinements", savedPercent],
          ]}
        />
      ) : null}
    </Experiment>
  );
}
