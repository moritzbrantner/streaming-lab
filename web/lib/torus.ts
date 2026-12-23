import type { MeshGeometry } from "./object-asset";

/** Closed torus with exactly `triangles` triangles in a 4:3 grid, so 24 k² are possible. */
export function torusGeometry(triangles: number): MeshGeometry {
  const scale = Math.sqrt(triangles / 24);
  if (!Number.isInteger(scale) || scale < 1) {
    throw new Error("torus triangle count must be 24 times a square number");
  }
  const around = 4 * scale;
  const across = 3 * scale;
  const positions: MeshGeometry["positions"] = [];
  const indices: number[] = [];
  for (let i = 0; i < around; i += 1) {
    for (let j = 0; j < across; j += 1) {
      const u = (i / around) * 2 * Math.PI;
      const v = (j / across) * 2 * Math.PI;
      const radius = 0.8 + 0.34 * Math.cos(v);
      positions.push([radius * Math.cos(u), radius * Math.sin(u), 0.34 * Math.sin(v)]);
      const next = ((i + 1) % around) * across;
      const a = i * across + j;
      const b = next + j;
      const c = next + ((j + 1) % across);
      const d = i * across + ((j + 1) % across);
      indices.push(a, b, c, a, c, d);
    }
  }
  return { positions, indices };
}
