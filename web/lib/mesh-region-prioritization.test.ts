import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { describe, expect, test } from "bun:test";
import { decodeEmbeddedGltf } from "./object-asset";
import { canonicalMeshBytes } from "./mesh-refinement";
import {
  decodeMeshRegionPackage,
  materializeMeshRegionPackages,
  parseMeshRegionManifest,
  parseMeshRegionPackage,
  partitionMeshRegionManifest,
  partitionMeshRegions,
  encodeMeshRegionPackage,
  monolithicEncodedPackageBytes,
  serializeMeshRegionProvenance,
  simulateMeshRegionStreaming,
} from "./mesh-region-prioritization";

const detailAsset = new URL("../public/assets/object-refinement/detail.gltf", import.meta.url);
const regionAssetDirectory = new URL("../public/assets/object-regions/", import.meta.url);

function geometrySha256(geometry: ReturnType<typeof decodeEmbeddedGltf>) {
  return createHash("sha256").update(canonicalMeshBytes(geometry)).digest("hex");
}

async function committedPackageBytes(file: string) {
  return new Uint8Array(await readFile(new URL(file, regionAssetDirectory)));
}

async function detailGeometry() {
  return decodeEmbeddedGltf(await readFile(detailAsset, "utf8"));
}

describe("mesh region prioritization", () => {
  test("partitions every triangle of the verified detail asset deterministically", async () => {
    const partition = partitionMeshRegions(await detailGeometry());

    expect(partition.triangleCount).toBe(128);
    expect(partition.vertexCount).toBe(66);
    expect(partition.monolithicGeometryBytes).toBe(1560);
    expect(partition.regionGeometryBytes).toBe(1992);
    expect(partition.monolithicPackageBytes).toBe(1560);
    expect(partition.monolithicSourceBytes).toBe(1560);
    expect(partition.regionPackageBytes).toBe(1992);
    expect(
      partition.regions.map((region) => ({
        id: region.id,
        triangles: region.triangleCount,
        vertices: region.vertexCount,
        geometryBytes: region.geometryBytes,
        packageBytes: region.packageBytes,
        firstTriangle: region.firstTriangle,
      })),
    ).toEqual([
      {
        id: "right",
        triangles: 28,
        vertices: 21,
        geometryBytes: 420,
        packageBytes: 420,
        firstTriangle: 0,
      },
      {
        id: "top",
        triangles: 20,
        vertices: 17,
        geometryBytes: 324,
        packageBytes: 324,
        firstTriangle: 4,
      },
      {
        id: "front",
        triangles: 16,
        vertices: 13,
        geometryBytes: 252,
        packageBytes: 252,
        firstTriangle: 8,
      },
      {
        id: "left",
        triangles: 28,
        vertices: 21,
        geometryBytes: 420,
        packageBytes: 420,
        firstTriangle: 20,
      },
      {
        id: "bottom",
        triangles: 20,
        vertices: 17,
        geometryBytes: 324,
        packageBytes: 324,
        firstTriangle: 36,
      },
      {
        id: "back",
        triangles: 16,
        vertices: 13,
        geometryBytes: 252,
        packageBytes: 252,
        firstTriangle: 72,
      },
    ]);
  });

  test("committed region packages are exact deterministic projections of the source mesh", async () => {
    const source = await detailGeometry();
    const sourceSha256 = geometrySha256(source);
    const generated = materializeMeshRegionPackages(source, sourceSha256);
    const manifest = parseMeshRegionManifest(
      await readFile(new URL("manifest.json", regionAssetDirectory), "utf8"),
    );

    expect(manifest.sourceGeometrySha256).toBe(sourceSha256);
    expect(manifest.sourceVertices).toBe(source.positions.length);
    expect(manifest.sourceTriangles).toBe(source.indices.length / 3);

    const coveredTriangles: number[] = [];
    for (const expectedPackage of generated) {
      const entry = manifest.regions.find((region) => region.id === expectedPackage.region);
      expect(entry).toBeDefined();
      const bytes = await committedPackageBytes(entry!.file);
      expect(bytes.byteLength).toBe(entry!.byteLength);
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(entry!.sha256);

      const parsed = parseMeshRegionPackage(bytes);
      expect(Buffer.compare(bytes, encodeMeshRegionPackage(expectedPackage))).toBe(0);
      expect(parsed).toEqual(expectedPackage);
      expect(parsed.sourceGeometrySha256).toBe(sourceSha256);
      expect(createHash("sha256").update(serializeMeshRegionProvenance(parsed)).digest("hex")).toBe(
        entry!.provenanceSha256,
      );
      expect(geometrySha256(decodeMeshRegionPackage(parsed))).toBe(entry!.geometrySha256);
      coveredTriangles.push(...parsed.sourceTriangleIndexes);
    }

    expect(coveredTriangles.toSorted((left, right) => left - right)).toEqual(
      Array.from({ length: source.indices.length / 3 }, (_, index) => index),
    );
  });

  test("decoded region packages reconstruct the exact canonical source mesh through provenance", async () => {
    const source = await detailGeometry();
    const manifest = parseMeshRegionManifest(
      await readFile(new URL("manifest.json", regionAssetDirectory), "utf8"),
    );
    const positions: Array<[number, number, number] | undefined> = Array.from({
      length: manifest.sourceVertices,
    });
    const indices: Array<number | undefined> = Array.from({ length: manifest.sourceTriangles * 3 });

    for (const entry of manifest.regions) {
      const regionPackage = parseMeshRegionPackage(await committedPackageBytes(entry.file));
      const geometry = decodeMeshRegionPackage(regionPackage);
      geometry.positions.forEach((position, localIndex) => {
        const sourceIndex = regionPackage.sourceVertexIndexes[localIndex];
        const existing = positions[sourceIndex];
        if (existing !== undefined) {
          // Boundary vertices are duplicated across regions and must agree bit-for-bit.
          expect(position).toEqual(existing);
        }
        positions[sourceIndex] = position;
      });
      regionPackage.sourceTriangleIndexes.forEach((sourceTriangle, localTriangle) => {
        for (let corner = 0; corner < 3; corner += 1) {
          indices[sourceTriangle * 3 + corner] =
            regionPackage.sourceVertexIndexes[geometry.indices[localTriangle * 3 + corner]];
        }
      });
    }

    expect(positions.every((position) => position !== undefined)).toBe(true);
    expect(indices.every((index) => index !== undefined)).toBe(true);
    const reconstructed = {
      positions: positions as Array<[number, number, number]>,
      indices: indices as number[],
    };
    expect(Buffer.compare(canonicalMeshBytes(reconstructed), canonicalMeshBytes(source))).toBe(0);
  });

  test("committed package bytes stay within the deterministic size ratchet", async () => {
    const manifest = parseMeshRegionManifest(
      await readFile(new URL("manifest.json", regionAssetDirectory), "utf8"),
    );
    const partition = partitionMeshRegionManifest(manifest);
    const sizes: Record<string, number> = {};
    for (const entry of manifest.regions) {
      sizes[entry.id] = (await committedPackageBytes(entry.file)).byteLength;
    }

    // Lower these when the encoding improves; never raise them without an explicit trade-off.
    expect(sizes).toEqual({ right: 397, top: 325, front: 258, left: 397, bottom: 325, back: 260 });
    expect(partition.regionPackageBytes).toBe(1962);
    expect(partition.regionPackageBytes).toBeLessThan(8053 / 4);
    expect(partition.monolithicPackageBytes).toBe(1362);
    expect(partition.monolithicPackageBytes).toBe(
      monolithicEncodedPackageBytes(await detailGeometry()),
    );
    expect(partition.monolithicSourceBytes).toBe(2726);
  });

  test("real package bytes preserve priority gains while exposing packaging overhead", async () => {
    const manifest = parseMeshRegionManifest(
      await readFile(new URL("manifest.json", regionAssetDirectory), "utf8"),
    );
    const partition = partitionMeshRegionManifest(manifest);
    const common = {
      partition,
      cameraPosition: [0, 0, 4] as [number, number, number],
      bandwidthMbps: 8,
      latencyMs: 40,
      budgetMs: 100,
    };
    const sourceOrder = simulateMeshRegionStreaming({ ...common, strategy: "source-order" });
    const viewPriority = simulateMeshRegionStreaming({ ...common, strategy: "view-priority" });

    expect(sourceOrder.deliveries.map((delivery) => delivery.id)).toEqual([
      "right",
      "top",
      "front",
      "left",
      "bottom",
      "back",
    ]);
    expect(viewPriority.deliveries.map((delivery) => delivery.id)).toEqual([
      "front",
      "right",
      "left",
      "top",
      "bottom",
      "back",
    ]);
    expect(sourceOrder.firstVisibleMs).toBeCloseTo(120.98);
    expect(viewPriority.firstVisibleMs).toBeCloseTo(40.258);
    expect(sourceOrder.visibleTrianglesWithinBudget).toBe(0);
    expect(viewPriority.visibleTrianglesWithinBudget).toBe(16);
    expect(sourceOrder.payloadBytes).toBe(1962);
    expect(viewPriority.payloadBytes).toBe(1962);
    expect(sourceOrder.duplicatedBytes).toBe(432);
    expect(sourceOrder.packageOverheadBytes).toBe(600);
    expect(sourceOrder.completeMs).toBeCloseTo(241.962);
    expect(sourceOrder.completeMs).toBe(viewPriority.completeMs);
  });

  test("camera position changes which real mesh region is prioritized", async () => {
    const manifest = parseMeshRegionManifest(
      await readFile(new URL("manifest.json", regionAssetDirectory), "utf8"),
    );
    const result = simulateMeshRegionStreaming({
      partition: partitionMeshRegionManifest(manifest),
      cameraPosition: [-4, 0, 0],
      bandwidthMbps: 8,
      latencyMs: 40,
      budgetMs: 100,
      strategy: "view-priority",
    });

    expect(result.deliveries[0]?.id).toBe("left");
    expect(result.deliveries[0]?.viewFacing).toBe(true);
    expect(result.visibleTrianglesWithinBudget).toBe(28);
  });

  test("rejects invalid timing inputs before scheduling", async () => {
    const partition = partitionMeshRegions(await detailGeometry());
    expect(() =>
      simulateMeshRegionStreaming({
        partition,
        cameraPosition: [0, 0, 4],
        bandwidthMbps: 0,
        latencyMs: 40,
        budgetMs: 100,
        strategy: "view-priority",
      }),
    ).toThrow("invalid mesh region streaming input");
  });

  test("rejects malformed binary packages before geometry promotion", async () => {
    const bytes = await committedPackageBytes("region-front.bin");
    const parsed = parseMeshRegionPackage(bytes);

    const wrongFormat = Uint8Array.from(bytes);
    wrongFormat[0] = 1;
    expect(() => parseMeshRegionPackage(wrongFormat)).toThrow("invalid mesh region package");

    const unknownRegion = Uint8Array.from(bytes);
    unknownRegion[1] = 6;
    expect(() => parseMeshRegionPackage(unknownRegion)).toThrow("invalid mesh region package");

    const trailing = new Uint8Array(bytes.length + 1);
    trailing.set(bytes);
    expect(() => parseMeshRegionPackage(trailing)).toThrow(
      "mesh region package has trailing bytes",
    );
    expect(() => parseMeshRegionPackage(bytes.subarray(0, bytes.length - 1))).toThrow(
      "varint payload ended early",
    );

    const outOfRange = encodeMeshRegionPackage({
      ...parsed,
      indices: parsed.indices.map((index, offset) =>
        offset === 0 ? parsed.positions.length : index,
      ),
    });
    expect(() => parseMeshRegionPackage(outOfRange)).toThrow(
      "mesh region index is outside its valid range",
    );

    expect(() =>
      encodeMeshRegionPackage({ ...parsed, firstTriangle: parsed.firstTriangle + 1 }),
    ).toThrow("mesh region package shape does not match its provenance");
  });
});
