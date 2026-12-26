"use client";

import { useEffect, useMemo, useState } from "react";

import {
  type MeshRefinementPackage,
  applyMeshRefinement,
  canonicalMeshBytes,
  parseMeshRefinementPackage,
  parseRefinementManifest,
} from "../lib/mesh-refinement";
import { type MeshGeometry, decodeEmbeddedGltf } from "../lib/object-asset";
import { fetchText, fetchVerifiedText, geometrySha256 } from "../lib/verified-fetch";
import { CompareTable } from "./compare-table";
import { Experiment, Key, assetUrl } from "./experiment";
import { LoadError } from "./package-list";

type CompressionRow = {
  level: number;
  plainBytes: number;
  compressedBytes: number;
  plainDecodeMicros: number;
  compressedDecodeMicros: number;
};

const file = (name: string) => assetUrl(`object-refinement/${name}`);

function bytesEqual(left: Uint8Array, right: Uint8Array) {
  if (left.byteLength !== right.byteLength) return false;
  return left.every((value, index) => value === right[index]);
}

function benchmarkDecodeMicros(
  base: MeshGeometry,
  refinement: MeshRefinementPackage,
  baseGeometrySha256: string,
) {
  const warmups = 20;
  const iterations = 250;
  for (let index = 0; index < warmups; index += 1)
    applyMeshRefinement(base, refinement, baseGeometrySha256);
  const started = performance.now();
  for (let index = 0; index < iterations; index += 1)
    applyMeshRefinement(base, refinement, baseGeometrySha256);
  return ((performance.now() - started) * 1000) / iterations;
}

export function MeshCompressionExperiment() {
  const [rows, setRows] = useState<CompressionRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    const load = async () => {
      setRows([]);
      setError(null);
      try {
        const manifest = parseRefinementManifest(
          await fetchText(file("manifest.json"), controller.signal),
        );
        const baseEntry = manifest.checkpoints[0];
        const baseText = await fetchVerifiedText(
          file(baseEntry.file),
          baseEntry,
          controller.signal,
        );
        const base = decodeEmbeddedGltf(baseText);
        const baseSha256 = await geometrySha256(base);
        if (baseSha256 !== baseEntry.geometrySha256)
          throw new Error("base checkpoint geometry fingerprint mismatch");

        let plainGeometry = base;
        let compressedGeometry = base;
        let plainSha256 = baseSha256;
        let compressedSha256 = baseSha256;
        const nextRows: CompressionRow[] = [];

        for (let index = 0; index < manifest.refinements.length; index += 1) {
          const plainEntry = manifest.refinements[index];
          const compressedEntry = manifest.compressedRefinements[index];
          const [plainText, compressedText] = await Promise.all([
            fetchVerifiedText(file(plainEntry.file), plainEntry, controller.signal),
            fetchVerifiedText(file(compressedEntry.file), compressedEntry, controller.signal),
          ]);
          const plainRefinement = parseMeshRefinementPackage(plainText);
          const compressedRefinement = parseMeshRefinementPackage(compressedText);
          if (plainRefinement.schemaVersion !== 1 || compressedRefinement.schemaVersion !== 2) {
            throw new Error("compression experiment received the wrong package encoding");
          }

          const plainDecodeMicros = benchmarkDecodeMicros(
            plainGeometry,
            plainRefinement,
            plainSha256,
          );
          const compressedDecodeMicros = benchmarkDecodeMicros(
            compressedGeometry,
            compressedRefinement,
            compressedSha256,
          );
          const nextPlainGeometry = applyMeshRefinement(
            plainGeometry,
            plainRefinement,
            plainSha256,
          );
          const nextCompressedGeometry = applyMeshRefinement(
            compressedGeometry,
            compressedRefinement,
            compressedSha256,
          );
          const nextPlainSha256 = await geometrySha256(nextPlainGeometry);
          const nextCompressedSha256 = await geometrySha256(nextCompressedGeometry);
          if (
            nextPlainSha256 !== plainEntry.resultGeometrySha256 ||
            nextCompressedSha256 !== compressedEntry.resultGeometrySha256 ||
            !bytesEqual(
              canonicalMeshBytes(nextPlainGeometry),
              canonicalMeshBytes(nextCompressedGeometry),
            )
          ) {
            throw new Error(`LOD ${plainEntry.toLevel} compression changed canonical geometry`);
          }

          plainGeometry = nextPlainGeometry;
          compressedGeometry = nextCompressedGeometry;
          plainSha256 = nextPlainSha256;
          compressedSha256 = nextCompressedSha256;
          nextRows.push({
            level: plainEntry.toLevel,
            plainBytes: plainEntry.byteLength,
            compressedBytes: compressedEntry.byteLength,
            plainDecodeMicros,
            compressedDecodeMicros,
          });
        }

        if (
          plainSha256 !== manifest.sourceGeometrySha256 ||
          compressedSha256 !== manifest.sourceGeometrySha256
        ) {
          throw new Error("compressed chain did not reconstruct the source checkpoint");
        }
        if (!cancelled) setRows(nextRows);
      } catch (caught) {
        if (!controller.signal.aborted && !cancelled) {
          setError(caught instanceof Error ? caught.message : "compression experiment failed");
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  const totals = useMemo(
    () =>
      rows.reduce(
        (total, row) => ({
          plainBytes: total.plainBytes + row.plainBytes,
          compressedBytes: total.compressedBytes + row.compressedBytes,
          plainDecodeMicros: total.plainDecodeMicros + row.plainDecodeMicros,
          compressedDecodeMicros: total.compressedDecodeMicros + row.compressedDecodeMicros,
        }),
        { plainBytes: 0, compressedBytes: 0, plainDecodeMicros: 0, compressedDecodeMicros: 0 },
      ),
    [rows],
  );
  const totalSaving =
    totals.plainBytes === 0
      ? 0
      : ((totals.plainBytes - totals.compressedBytes) / totals.plainBytes) * 100;

  return (
    <Experiment
      id="mesh-compression-3d"
      finding={
        rows.length > 0 ? (
          <>
            Compression saves <Key>{totalSaving.toFixed(1)}%</Key> of the bytes and rebuilds exactly
            the same geometry. In your browser both packages together take{" "}
            {totals.compressedDecodeMicros.toFixed(1)} µs to decode, against{" "}
            {totals.plainDecodeMicros.toFixed(1)} µs without compression.
          </>
        ) : null
      }
      note="Neighbouring values in a mesh are similar, so the compressed package stores only the difference to the value before, in as few bytes as it needs. The base checkpoint is the same for both and not counted. Decode times are averages of 250 runs in this browser, after a warmup. Both packages must rebuild byte-identical geometry before a row appears."
    >
      {error ? (
        <LoadError cause={error} retry="Reload the page to retry." />
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Decoding and comparing the packages</p>
      ) : (
        <CompareTable
          headers={[
            "Package",
            "Plain",
            "Compressed",
            "Saved",
            "Plain decode",
            "Compressed decode",
            "Geometry",
          ]}
          rows={rows.map((row) => ({
            id: String(row.level),
            name: `To level ${row.level}`,
            cells: [
              `${row.plainBytes} B`,
              `${row.compressedBytes} B`,
              `${(((row.plainBytes - row.compressedBytes) / row.plainBytes) * 100).toFixed(1)}%`,
              `${row.plainDecodeMicros.toFixed(1)} µs`,
              `${row.compressedDecodeMicros.toFixed(1)} µs`,
              "identical",
            ],
          }))}
          footer={{
            id: "together",
            name: "Together",
            cells: [
              `${totals.plainBytes} B`,
              `${totals.compressedBytes} B`,
              `${totalSaving.toFixed(1)}%`,
              `${totals.plainDecodeMicros.toFixed(1)} µs`,
              `${totals.compressedDecodeMicros.toFixed(1)} µs`,
            ],
          }}
        />
      )}
    </Experiment>
  );
}
