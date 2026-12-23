"use client";

import { Button } from "@moritzbrantner/ui/components/stable/button";
import { useEffect, useMemo, useState } from "react";

import {
  type MeshGeometry,
  type ObjectAssetManifestEntry,
  decodeEmbeddedGltf,
  inspectMeshGeometry,
  parseObjectAssetManifest,
} from "../lib/object-asset";
import { fetchText, fetchVerifiedText } from "../lib/verified-fetch";
import { Experiment, assetUrl } from "./experiment";
import { MeshView } from "./mesh-view";
import { PackageList, type PackageStatus } from "./package-list";

type PackageState = {
  entry: ObjectAssetManifestEntry;
  status: PackageStatus;
  message: string;
};

export function VerifiedObjectStreamExperiment() {
  const [run, setRun] = useState(0);
  const [packages, setPackages] = useState<PackageState[]>([]);
  const [active, setActive] = useState<{
    entry: ObjectAssetManifestEntry;
    geometry: MeshGeometry;
  } | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const update = (level: number, status: PackageStatus, message: string) => {
      if (signal.aborted) return;
      setPackages((current) =>
        current.map((item) => (item.entry.level === level ? { ...item, status, message } : item)),
      );
    };

    const load = async () => {
      setPackages([]);
      setActive(null);
      setStreamError(null);
      const manifest = parseObjectAssetManifest(
        await fetchText(assetUrl("object-streaming/manifest.json"), signal),
      );
      if (signal.aborted) return;
      setPackages(manifest.lods.map((entry) => ({ entry, status: "queued", message: "Waiting" })));

      for (const entry of manifest.lods) {
        update(entry.level, "fetching", "Received bytes are not usable yet");
        try {
          const text = await fetchVerifiedText(
            assetUrl(`object-streaming/${entry.file}`),
            entry,
            signal,
          );
          const geometry = decodeEmbeddedGltf(text);
          const summary = inspectMeshGeometry(geometry);
          if (summary.vertices !== entry.vertices || summary.triangles !== entry.triangles) {
            throw new Error("geometry does not match the manifest");
          }
          if (signal.aborted) return;
          update(
            entry.level,
            "verified",
            `${summary.vertices} vertices, ${summary.triangles} triangles`,
          );
          setActive({ entry, geometry });
        } catch (error) {
          if (signal.aborted) return;
          update(entry.level, "rejected", error instanceof Error ? error.message : String(error));
        }
      }
    };

    load().catch((error: unknown) => {
      if (!signal.aborted) setStreamError(error instanceof Error ? error.message : String(error));
    });
    return () => controller.abort();
  }, [run]);

  const parts = useMemo(
    () => (active ? [{ id: active.entry.sha256, geometry: active.geometry }] : []),
    [active],
  );

  return (
    <Experiment
      id="verified-objects-3d"
      controls={
        <>
          <ol className="grid list-decimal gap-1 pl-5 text-sm">
            <li>Fetch the file</li>
            <li>Check its length and SHA-256</li>
            <li>Parse the glTF and check the geometry</li>
            <li>Replace the visible mesh</li>
          </ol>
          <Button variant="outline" onClick={() => setRun((value) => value + 1)}>
            Load again
          </Button>
        </>
      }
      note="Each level is an independent glTF 2.0 file, bound to the manifest by its hash. If a check fails, the last complete level stays visible."
    >
      <div className="grid gap-5 md:grid-cols-2">
        <MeshView
          label={active ? `Verified mesh at level ${active.entry.level}` : "No verified mesh yet"}
          parts={parts}
          empty="Waiting for a verified mesh"
        >
          {active
            ? `Level ${active.entry.level}, ${active.entry.label.toLowerCase()}, ${active.entry.triangles} triangles`
            : "Nothing verified yet"}
        </MeshView>
        <PackageList
          label="Files"
          error={streamError}
          empty="Loading the manifest"
          items={packages.map(({ entry, status, message }) => ({
            id: entry.level,
            title: `Level ${entry.level}, ${entry.label.toLowerCase()}`,
            detail: `${entry.file}, ${entry.byteLength} B, SHA-256 ${entry.sha256.slice(0, 10)}…`,
            status,
            message,
          }))}
        />
      </div>
    </Experiment>
  );
}
