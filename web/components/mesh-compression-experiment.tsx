"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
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
import { Experiment, assetUrl } from "./experiment";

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
        }),
        { plainBytes: 0, compressedBytes: 0 },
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
      note="Positions are stored as XOR varints of their float32 bits, triangle indices as signed delta varints. Decode times are averages of 250 runs in this browser, after a warmup. Both packages must rebuild byte-identical geometry before a row appears."
    >
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Decoding and comparing the packages</p>
      ) : (
        <Table className="tabular-nums">
          <TableHeader>
            <TableRow>
              <TableHead>Package</TableHead>
              <TableHead>Plain</TableHead>
              <TableHead>Compressed</TableHead>
              <TableHead>Saved</TableHead>
              <TableHead>Plain decode</TableHead>
              <TableHead>Compressed decode</TableHead>
              <TableHead>Geometry</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.level}>
                <TableHead scope="row">To level {row.level}</TableHead>
                <TableCell>{row.plainBytes} B</TableCell>
                <TableCell>{row.compressedBytes} B</TableCell>
                <TableCell>
                  {(((row.plainBytes - row.compressedBytes) / row.plainBytes) * 100).toFixed(1)}%
                </TableCell>
                <TableCell>{row.plainDecodeMicros.toFixed(1)} µs</TableCell>
                <TableCell>{row.compressedDecodeMicros.toFixed(1)} µs</TableCell>
                <TableCell>identical</TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableHead scope="row">Together</TableHead>
              <TableCell>{totals.plainBytes} B</TableCell>
              <TableCell>{totals.compressedBytes} B</TableCell>
              <TableCell>{totalSaving.toFixed(1)}%</TableCell>
              <TableCell colSpan={3}>The base checkpoint is the same for both.</TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      )}
    </Experiment>
  );
}
