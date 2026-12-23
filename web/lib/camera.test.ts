import { describe, expect, test } from "bun:test";

import { type Matrix4, type Vector3, lookAtOrigin, orbit, perspective } from "./camera";

function transform(matrix: Matrix4, [x, y, z]: Vector3) {
  const row = (index: number) =>
    matrix[index] * x + matrix[index + 4] * y + matrix[index + 8] * z + matrix[index + 12];
  return [row(0), row(1), row(2), row(3)] as const;
}

describe("camera", () => {
  test("puts the origin straight ahead from every side", () => {
    for (const eye of [
      [0, 0, 4],
      [4, 0, 0],
      [0, 4, 0],
      [0, -4, 0],
      orbit(0.7, 0.4, 4),
    ] as Vector3[]) {
      const [x, y, z] = transform(lookAtOrigin(eye), [0, 0, 0]);
      expect(x).toBeCloseTo(0);
      expect(y).toBeCloseTo(0);
      expect(z).toBeCloseTo(-4);
    }
  });

  test("keeps world up on screen and does not mirror the scene", () => {
    const view = lookAtOrigin([0, 0, 4]);
    expect(transform(view, [0, 1, 0])[1]).toBeCloseTo(1);
    expect(transform(view, [1, 0, 0])[0]).toBeCloseTo(1);
  });

  test("maps the near and far planes to depth 0 and 1", () => {
    const projection = perspective(Math.PI / 4, 1.5, 0.1, 20);
    for (const [distance, depth] of [
      [0.1, 0],
      [20, 1],
    ]) {
      const [, , z, w] = transform(projection, [0, 0, -distance]);
      expect(z / w).toBeCloseTo(depth);
    }
  });
});
