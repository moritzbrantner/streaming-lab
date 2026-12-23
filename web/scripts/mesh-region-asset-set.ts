import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { decodeEmbeddedGltf } from "../lib/object-asset";
import { canonicalMeshBytes, parseRefinementManifest } from "../lib/mesh-refinement";
import {
  decodeMeshRegionPackage,
  materializeMeshRegionPackages,
  monolithicEncodedPackageBytes,
  partitionMeshRegions,
  serializeMeshRegionManifest,
  encodeMeshRegionPackage,
  parseMeshRegionPackage,
  serializeMeshRegionProvenance,
  type MeshRegionManifest,
} from "../lib/mesh-region-prioritization";

const refinementDirectory = new URL("../public/assets/object-refinement/", import.meta.url);

function sha256Bytes(bytes: string | Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

function sha256Geometry(geometry: ReturnType<typeof decodeEmbeddedGltf>) {
  return createHash("sha256").update(canonicalMeshBytes(geometry)).digest("hex");
}

export async function buildMeshRegionAssetSet() {
  const refinementManifest = parseRefinementManifest(
    await readFile(new URL("manifest.json", refinementDirectory), "utf8"),
  );
  const sourceEntry = refinementManifest.checkpoints.at(-1);
  if (sourceEntry === undefined) {
    throw new Error("refinement manifest has no source checkpoint");
  }

  const sourceText = await readFile(new URL(sourceEntry.file, refinementDirectory), "utf8");
  if (Buffer.byteLength(sourceText) !== sourceEntry.byteLength) {
    throw new Error("source checkpoint byte length does not match refinement manifest");
  }
  if (sha256Bytes(sourceText) !== sourceEntry.sha256) {
    throw new Error("source checkpoint SHA-256 does not match refinement manifest");
  }

  const sourceGeometry = decodeEmbeddedGltf(sourceText);
  const sourceGeometrySha256 = sha256Geometry(sourceGeometry);
  if (
    sourceGeometrySha256 !== sourceEntry.geometrySha256 ||
    sourceGeometrySha256 !== refinementManifest.sourceGeometrySha256
  ) {
    throw new Error("source checkpoint geometry fingerprint does not match refinement manifest");
  }

  const partition = partitionMeshRegions(sourceGeometry);
  const regionPackages = materializeMeshRegionPackages(sourceGeometry, sourceGeometrySha256);
  if (regionPackages.length !== partition.regions.length) {
    throw new Error("region materialization does not match the deterministic partition");
  }

  const files = regionPackages.map((regionPackage, index) => {
    const summary = partition.regions[index];
    if (summary === undefined || summary.id !== regionPackage.region) {
      throw new Error("region package order differs from deterministic partition order");
    }
    const bytes = encodeMeshRegionPackage(regionPackage);
    const geometry = decodeMeshRegionPackage(parseMeshRegionPackage(bytes));
    const geometrySha256 = sha256Geometry(geometry);
    const file = `region-${regionPackage.region}.bin`;

    return {
      file,
      bytes,
      entry: {
        id: regionPackage.region,
        file,
        byteLength: bytes.byteLength,
        sha256: sha256Bytes(bytes),
        geometrySha256,
        firstTriangle: summary.firstTriangle,
        triangleCount: summary.triangleCount,
        vertexCount: summary.vertexCount,
        geometryBytes: summary.geometryBytes,
        center: summary.center,
        normal: summary.normal,
        provenanceSha256: sha256Bytes(serializeMeshRegionProvenance(regionPackage)),
      },
    };
  });

  const manifest: MeshRegionManifest = {
    schemaVersion: 2,
    asset: refinementManifest.asset,
    sourceCheckpoint: sourceEntry.file,
    sourceByteLength: sourceEntry.byteLength,
    sourceSha256: sourceEntry.sha256,
    sourceGeometrySha256,
    sourceVertices: sourceGeometry.positions.length,
    sourceTriangles: sourceGeometry.indices.length / 3,
    sourceGeometryBytes: partition.monolithicGeometryBytes,
    sourceEncodedPackageBytes: monolithicEncodedPackageBytes(sourceGeometry),
    regions: files.map(({ entry }) => entry),
  };

  return {
    manifest,
    manifestText: serializeMeshRegionManifest(manifest),
    files,
  };
}
