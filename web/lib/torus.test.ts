import { expect, test } from "bun:test";

import { objectLods } from "./object-streaming";
import { torusGeometry } from "./torus";

test("draws every modeled level of detail with its exact triangle count", () => {
  for (const lod of objectLods) {
    const { positions, indices } = torusGeometry(lod.triangles);
    expect(indices.length / 3).toBe(lod.triangles);
    expect(Math.max(...indices)).toBeLessThan(positions.length);
  }
  expect(() => torusGeometry(100)).toThrow(/24 times a square/);
});
