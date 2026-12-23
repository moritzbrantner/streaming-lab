import { type ChunkLodPromotionStrategy, simulateChunkLodPromotion } from "./chunk-lod-promotion";
import {
  type PlainMeshRefinementPackage,
  compressMeshRefinementPackage,
  serializeMeshRefinementPackage,
} from "./mesh-refinement";
import {
  encodeMeshRegionPackage,
  materializeMeshRegionPackages,
  monolithicEncodedPackageBytes,
} from "./mesh-region-prioritization";
import type { MeshGeometry } from "./object-asset";
import { type SpatialChunkCoord, simulateSpatialWorldStreaming } from "./spatial-world-streaming";

/**
 * Seeded workloads that count exact work. `scripts/performance.ts` compares them with
 * `.performance/results.json`, and the benchmarks page charts that file and can run them again.
 * They use whole numbers only, so every browser counts the same.
 */
export type Unit = "bytes" | "ms" | "chunks" | "moves" | "triangles";
export type Quantity = { id: string; label: string; unit: Unit; description?: string };
export type Workload = {
  id: string;
  label: string;
  description: string;
  seed: number;
  size: { label: string; values: readonly number[] };
  variants: readonly { id: string; label: string }[];
  useful: Quantity;
  induced: readonly Quantity[];
  count(variant: string, size: number): Record<string, number>;
};
export type Row = { variant: string; size: number; counts: Record<string, number> };

function seededWhole(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * below);
  };
}

const noHash = "0".repeat(64);

/** Square terrain. Coordinates are multiples of 1/16, which float32 holds exactly. */
function terrain(triangles: number, seed: number): MeshGeometry {
  const cells = Math.sqrt(triangles / 2);
  const random = seededWhole(seed);
  const positions: MeshGeometry["positions"] = [];
  const indices: number[] = [];
  for (let z = 0; z <= cells; z += 1) {
    for (let x = 0; x <= cells; x += 1) positions.push([x, random(48) / 16, z]);
  }
  for (let z = 0; z < cells; z += 1) {
    for (let x = 0; x < cells; x += 1) {
      const a = z * (cells + 1) + x;
      const c = a + cells + 1;
      indices.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }
  return { positions, indices };
}

function base64(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** The terrain as a refinement that appends every vertex after the first. */
function plainPackage({ positions, indices }: MeshGeometry): PlainMeshRefinementPackage {
  const appended = positions.slice(1);
  const vertexBytes = new DataView(new ArrayBuffer(appended.length * 12));
  appended.flat().forEach((value, index) => vertexBytes.setFloat32(index * 4, value, true));
  const indexBytes = new DataView(new ArrayBuffer(indices.length * 2));
  indices.forEach((value, index) => indexBytes.setUint16(index * 2, value, true));
  return {
    schemaVersion: 1,
    fromLevel: 0,
    toLevel: 1,
    baseGeometrySha256: noHash,
    resultGeometrySha256: noHash,
    appendedVertices: appended.length,
    resultVertices: positions.length,
    triangles: indices.length / 3,
    positionEncoding: "float32-le-base64",
    indexEncoding: "uint16-le-base64",
    positions: base64(new Uint8Array(vertexBytes.buffer)),
    indices: base64(new Uint8Array(indexBytes.buffer)),
  };
}

function meshBytes(variant: string, mesh: MeshGeometry) {
  switch (variant) {
    case "plain-json":
      return serializeMeshRefinementPackage(plainPackage(mesh)).length;
    case "compressed-json":
      return serializeMeshRefinementPackage(compressMeshRefinementPackage(plainPackage(mesh)))
        .length;
    case "one-binary-file":
      return monolithicEncodedPackageBytes(mesh);
    default:
      return materializeMeshRegionPackages(mesh, noHash).reduce(
        (sum, region) => sum + encodeMeshRegionPackage(region).length,
        0,
      );
  }
}

/** A walk that mostly goes on and sometimes turns. Every eighth move can be a longer jump. */
function walk(moves: number, seed: number, jump = 1): SpatialChunkCoord[] {
  const random = seededWhole(seed);
  const directions = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ] as const;
  let heading = 0;
  const route: SpatialChunkCoord[] = [[0, 0]];
  for (let index = 0; index < moves; index += 1) {
    if (random(4) === 0) heading = (heading + (random(2) === 0 ? 1 : 3)) % 4;
    const [x, z] = route[index];
    const length = index % 8 === 7 ? jump : 1;
    route.push([x + directions[heading][0] * length, z + directions[heading][1] * length]);
  }
  return route;
}

const walkLengths = [16, 32, 64, 128, 256];

export const workloads: readonly Workload[] = [
  {
    id: "mesh",
    label: "Mesh formats",
    description: "The same terrain in the four file formats of the 3D object pages.",
    seed: 24_301,
    size: { label: "Triangles", values: [128, 512, 1152, 2048, 4608] },
    variants: [
      { id: "plain-json", label: "Plain JSON" },
      { id: "compressed-json", label: "Compressed JSON" },
      { id: "one-binary-file", label: "One binary file" },
      { id: "binary-regions", label: "Binary file per region" },
    ],
    useful: { id: "triangles", label: "Triangles", unit: "triangles" },
    induced: [{ id: "bytes_sent", label: "Bytes sent", unit: "bytes" }],
    count(variant, size) {
      const mesh = terrain(size, this.seed);
      return { triangles: mesh.indices.length / 3, bytes_sent: meshBytes(variant, mesh) };
    },
  },
  {
    id: "walk",
    label: "Long walk",
    description:
      "A player crosses a chunk border every 35 ms and sometimes turns. One worker generates the missing chunks.",
    seed: 24_302,
    size: { label: "Moves", values: walkLengths },
    variants: [
      { id: "distance-restart", label: "Nearest first, restart" },
      { id: "distance-retain", label: "Nearest first, keep" },
      { id: "view-retain", label: "View first, keep" },
    ],
    useful: { id: "chunks_finished", label: "Chunks finished", unit: "chunks" },
    induced: [
      {
        id: "chunks_requested",
        label: "Chunks requested",
        unit: "chunks",
        description: "A chunk counts again each time it has to be requested again.",
      },
      {
        id: "wasted_ms",
        label: "Wasted generation",
        unit: "ms",
        description: "Simulated time for chunks that were no longer wanted when they were ready.",
      },
    ],
    count(variant, size) {
      const [strategy, boundaryPolicy] = variant.split("-") as [
        "distance" | "view",
        "restart" | "retain",
      ];
      const result = simulateSpatialWorldStreaming({
        strategy,
        boundaryPolicy,
        movementIntervalMs: 35,
        route: walk(size, this.seed),
      });
      return {
        chunks_finished: result.completedChunks,
        chunks_requested: result.requestedChunks,
        wasted_ms: result.wastedGenerationMs,
      };
    },
  },
  {
    id: "coarse-first",
    label: "Coarse first",
    description:
      "A walk with 70 ms per move, where every eighth move jumps ten chunks ahead. Without jumps, full detail at once and separate versions cost the same.",
    seed: 24_303,
    size: { label: "Moves", values: walkLengths },
    variants: [
      { id: "direct", label: "Full detail at once" },
      { id: "dependent-refinements", label: "Refine step by step" },
      { id: "independent-checkpoints", label: "Separate versions" },
    ],
    useful: { id: "near_field_moves", label: "Moves with a complete near field", unit: "moves" },
    induced: [
      {
        id: "generated_ms",
        label: "Generation",
        unit: "ms",
        description: "Simulated time that the worker spent on chunks.",
      },
      {
        id: "peak_retained_bytes",
        label: "Memory for chunks",
        unit: "bytes",
        description: "Largest size of all kept versions. Nothing is evicted here.",
      },
    ],
    count(variant, size) {
      const result = simulateChunkLodPromotion({
        strategy: variant as ChunkLodPromotionStrategy,
        movementIntervalMs: 70,
        route: walk(size, this.seed, 10),
      });
      return {
        near_field_moves: result.steps.length - result.missedNearFieldWindows,
        generated_ms: result.generatedWorkMs,
        peak_retained_bytes: result.peakRetainedBytes,
      };
    },
  },
];

export function runWorkload(workload: Workload): Row[] {
  return workload.variants.flatMap(({ id }) =>
    workload.size.values.map((size) => ({
      variant: id,
      size,
      counts: workload.count(id, size),
    })),
  );
}

export function runWorkloads() {
  return workloads.map((workload) => ({
    id: workload.id,
    seed: workload.seed,
    results: runWorkload(workload),
  }));
}
