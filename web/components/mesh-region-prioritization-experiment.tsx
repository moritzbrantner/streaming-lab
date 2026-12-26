"use client";

import { Button } from "@moritzbrantner/ui/components/stable/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
import { useEffect, useMemo, useState } from "react";

import { canonicalMeshBytes } from "../lib/mesh-refinement";
import {
  type MeshRegionId,
  type MeshRegionManifest,
  type MeshRegionStreamingResult,
  type Vector3,
  decodeMeshRegionPackage,
  parseMeshRegionManifest,
  parseMeshRegionPackage,
  partitionMeshRegionManifest,
  serializeMeshRegionProvenance,
  simulateMeshRegionStreaming,
} from "../lib/mesh-region-prioritization";
import type { MeshGeometry } from "../lib/object-asset";
import { fetchText, fetchVerifiedBytes, sha256Hex, textSha256 } from "../lib/verified-fetch";
import { CompareTable } from "./compare-table";
import { Experiment, Key, Readings, SelectControl, assetUrl } from "./experiment";
import { MeshView } from "./mesh-view";
import { NumericControl } from "./numeric-control";
import { LoadError, type PackageStatus, StatusBadge } from "./package-list";

type CameraId = "front" | "right" | "back" | "left" | "top" | "bottom";
type PackageState = {
  status: PackageStatus;
  message?: string;
  geometry?: MeshGeometry;
  /** Time this browser needed to parse the package and expand its geometry. */
  decodeMs?: number;
};

const cameraLabels: Record<CameraId, string> = {
  front: "Front (+Z)",
  right: "Right (+X)",
  back: "Back (-Z)",
  left: "Left (-X)",
  top: "Top (+Y)",
  bottom: "Bottom (-Y)",
};
const cameraPositions: Record<CameraId, Vector3> = {
  front: [0, 0, 4],
  right: [4, 0, 0],
  back: [0, 0, -4],
  left: [-4, 0, 0],
  top: [0, 4, 0],
  bottom: [0, -4, 0],
};

const formatTime = (value: number | null) => (value === null ? "none" : `${value.toFixed(1)} ms`);
const formatBytes = (value: number) => `${value.toLocaleString("en")} B`;
function formatDifference(value: number, baseline: number) {
  const percent = ((value - baseline) / baseline) * 100;
  return `${percent >= 0 ? "+" : ""}${percent.toFixed(1)}%`;
}

export function MeshRegionPrioritizationExperiment() {
  const [manifest, setManifest] = useState<MeshRegionManifest | null>(null);
  const [assetError, setAssetError] = useState<string | null>(null);
  const [states, setStates] = useState<Partial<Record<MeshRegionId, PackageState>>>({});
  const [run, setRun] = useState(0);
  const [camera, setCamera] = useState<CameraId>("front");
  const [bandwidthMbps, setBandwidthMbps] = useState(8);
  const [latencyMs, setLatencyMs] = useState(40);
  const [budgetMs, setBudgetMs] = useState(100);

  useEffect(() => {
    if (manifest !== null) return;
    const controller = new AbortController();
    setAssetError(null);
    fetchText(assetUrl("object-regions/manifest.json"), controller.signal)
      .then((text) => setManifest(parseMeshRegionManifest(text)))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setAssetError(error instanceof Error ? error.message : String(error));
        }
      });
    return () => controller.abort();
  }, [manifest, run]);

  const cameraPosition = cameraPositions[camera];
  const partition = useMemo(
    () => (manifest === null ? null : partitionMeshRegionManifest(manifest)),
    [manifest],
  );
  const comparison = useMemo(() => {
    if (partition === null) return null;
    const common = { partition, cameraPosition, bandwidthMbps, latencyMs, budgetMs };
    return {
      sourceOrder: simulateMeshRegionStreaming({ ...common, strategy: "source-order" }),
      viewPriority: simulateMeshRegionStreaming({ ...common, strategy: "view-priority" }),
    };
  }, [partition, cameraPosition, bandwidthMbps, latencyMs, budgetMs]);

  // The real files load in priority order, which depends only on the camera.
  const loadOrder = useMemo(
    () =>
      partition === null
        ? []
        : simulateMeshRegionStreaming({
            partition,
            cameraPosition,
            bandwidthMbps: 1,
            latencyMs: 0,
            budgetMs: 0,
            strategy: "view-priority",
          }).deliveries.map((delivery) => delivery.id),
    [partition, cameraPosition],
  );

  useEffect(() => {
    if (manifest === null) return;
    const controller = new AbortController();
    const { signal } = controller;
    setStates({});

    const load = async (id: MeshRegionId): Promise<PackageState> => {
      const entry = manifest.regions.find((region) => region.id === id);
      if (entry === undefined) throw new Error("region is missing from the manifest");
      const bytes = await fetchVerifiedBytes(
        assetUrl(`object-regions/${entry.file}`),
        entry,
        signal,
      );
      const decodeStart = performance.now();
      const regionPackage = parseMeshRegionPackage(bytes);
      const geometry = decodeMeshRegionPackage(regionPackage);
      const decodeMs = performance.now() - decodeStart;
      if (
        regionPackage.region !== entry.id ||
        regionPackage.sourceGeometrySha256 !== manifest.sourceGeometrySha256 ||
        regionPackage.firstTriangle !== entry.firstTriangle ||
        regionPackage.sourceTriangleIndexes.length !== entry.triangleCount ||
        regionPackage.sourceVertexIndexes.length !== entry.vertexCount
      ) {
        throw new Error("package provenance does not match the manifest");
      }
      if (
        (await textSha256(serializeMeshRegionProvenance(regionPackage))) !== entry.provenanceSha256
      ) {
        throw new Error("package source provenance fingerprint mismatch");
      }
      if ((await sha256Hex(canonicalMeshBytes(geometry))) !== entry.geometrySha256) {
        throw new Error("region geometry fingerprint mismatch");
      }
      return { status: "verified", geometry, decodeMs };
    };

    void (async () => {
      for (const id of loadOrder) {
        if (signal.aborted) return;
        setStates((current) => ({ ...current, [id]: { status: "fetching" } }));
        const state = await load(id).catch((error: unknown): PackageState => ({
          status: "rejected",
          message: error instanceof Error ? error.message : String(error),
        }));
        if (signal.aborted) return;
        setStates((current) => ({ ...current, [id]: state }));
      }
    })();
    return () => controller.abort();
  }, [manifest, loadOrder, run]);

  const viewFacing = useMemo(
    () =>
      new Set(
        comparison?.viewPriority.deliveries.flatMap((item) => (item.viewFacing ? [item.id] : [])),
      ),
    [comparison],
  );
  const parts = useMemo(
    () =>
      manifest?.regions.flatMap(({ id, geometrySha256 }) => {
        const geometry = states[id]?.geometry;
        return geometry
          ? [
              {
                id: geometrySha256,
                geometry,
                tone: viewFacing.has(id) ? ("primary" as const) : ("muted" as const),
              },
            ]
          : [];
      }) ?? [],
    [manifest, states, viewFacing],
  );
  const verifiedTriangles =
    manifest?.regions.reduce(
      (total, entry) => total + (states[entry.id]?.status === "verified" ? entry.triangleCount : 0),
      0,
    ) ?? 0;
  const decodeTimes = Object.values(states).flatMap((state) => state.decodeMs ?? []);

  return (
    <Experiment
      id="mesh-regions-3d"
      finding={
        comparison ? (
          <>
            With the visible side first, something appears after{" "}
            <Key>{formatTime(comparison.viewPriority.firstVisibleMs)}</Key>. In file order it takes{" "}
            {formatTime(comparison.sourceOrder.firstVisibleMs)}. The whole mesh needs{" "}
            {formatTime(comparison.viewPriority.completeMs)} with the visible side first and{" "}
            {formatTime(comparison.sourceOrder.completeMs)} in file order.
          </>
        ) : null
      }
      controls={
        <>
          <SelectControl
            label="Camera"
            value={camera}
            options={cameraLabels}
            onChange={setCamera}
          />
          <NumericControl
            label="Bandwidth"
            value={bandwidthMbps}
            min={0.1}
            max={100}
            step={0.1}
            unit="Mbps"
            onCommit={setBandwidthMbps}
            slider
          />
          <NumericControl
            label="Latency per region"
            value={latencyMs}
            min={0}
            max={500}
            unit="ms"
            hint="Travel time added to each of the six files."
            onCommit={setLatencyMs}
            slider
          />
          <NumericControl
            label="Time budget"
            value={budgetMs}
            min={0}
            max={5000}
            unit="ms"
            hint="The table counts the visible triangles that arrive within this time."
            onCommit={setBudgetMs}
          />
          <Button
            variant="outline"
            disabled={manifest === null && assetError === null}
            onClick={() => setRun((value) => value + 1)}
          >
            Load again
          </Button>
        </>
      }
      note="Arrival times come from a deterministic network model that uses the real file sizes. Loading, checking and decoding the files is real work in this browser. No region depends on another, so one rejected file does not stop the rest."
    >
      {assetError ? <LoadError cause={assetError} retry="Choose “Load again” to retry." /> : null}
      {comparison && manifest && partition ? (
        <>
          <div className="grid gap-5 md:grid-cols-2">
            <MeshView
              label={`Mesh seen from ${cameraLabels[camera]}`}
              parts={parts}
              from={cameraPosition}
              empty="Waiting for the first region"
            >
              {verifiedTriangles} of {manifest.sourceTriangles} triangles verified
            </MeshView>
            <Table className="tabular-nums">
              <TableHeader>
                <TableRow>
                  <TableHead>Modeled arrival</TableHead>
                  <TableHead>File order</TableHead>
                  <TableHead>View first</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(
                  [
                    ["First visible region", (item) => formatTime(item.firstVisibleMs)],
                    [
                      `Visible triangles after ${budgetMs} ms`,
                      (item) => `${item.visibleTrianglesWithinBudget} of ${item.visibleTriangles}`,
                    ],
                    ["All regions", (item) => formatTime(item.completeMs)],
                    ["Bytes", (item) => formatBytes(item.payloadBytes)],
                  ] satisfies [string, (item: MeshRegionStreamingResult) => string][]
                ).map(([label, format]) => (
                  <TableRow key={label}>
                    <TableHead scope="row" className="whitespace-normal">
                      {label}
                    </TableHead>
                    <TableCell>{format(comparison.sourceOrder)}</TableCell>
                    <TableCell>{format(comparison.viewPriority)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <CompareTable
            headers={[
              "Region",
              "State",
              "Faces camera",
              "File order",
              "View first",
              "File",
              "Raw geometry",
              "Decode here",
            ]}
            rows={comparison.viewPriority.deliveries.map((item) => {
              const source = comparison.sourceOrder.deliveries.find(({ id }) => id === item.id);
              const state = states[item.id];
              return {
                id: item.id,
                region: item.id,
                name: item.id,
                cells: [
                  <>
                    <StatusBadge status={state?.status ?? "queued"} />
                    {state?.message ? (
                      <span role="alert" className="block text-xs text-destructive">
                        {state.message}
                      </span>
                    ) : null}
                  </>,
                  item.viewFacing ? "yes" : "no",
                  `${source?.order}. ${formatTime(source?.completedAtMs ?? null)}`,
                  `${item.order}. ${formatTime(item.completedAtMs)}`,
                  formatBytes(item.packageBytes),
                  formatBytes(item.geometryBytes),
                  state?.decodeMs === undefined ? "none yet" : `${state.decodeMs.toFixed(3)} ms`,
                ],
              };
            })}
          />
          <Readings
            items={[
              [
                "Raw geometry, split and whole",
                `${formatBytes(partition.regionGeometryBytes)}, ${formatBytes(partition.monolithicGeometryBytes)} (${formatDifference(partition.regionGeometryBytes, partition.monolithicGeometryBytes)})`,
              ],
              [
                "Files, split and whole",
                `${formatBytes(partition.regionPackageBytes)}, ${formatBytes(partition.monolithicPackageBytes)} (${formatDifference(partition.regionPackageBytes, partition.monolithicPackageBytes)})`,
              ],
              [
                "Split files against the glTF",
                `${formatBytes(partition.monolithicSourceBytes)} (${formatDifference(partition.regionPackageBytes, partition.monolithicSourceBytes)})`,
              ],
              [
                "Decoding all files here",
                decodeTimes.length === 0
                  ? "not measured yet"
                  : `${decodeTimes.reduce((sum, value) => sum + value, 0).toFixed(3)} ms for ${decodeTimes.length} files`,
              ],
            ]}
          />
        </>
      ) : assetError ? null : (
        <p className="text-sm text-muted-foreground">Loading the manifest</p>
      )}
    </Experiment>
  );
}
