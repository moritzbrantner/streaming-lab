import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";

import {
  type PlainMeshRefinementPackage,
  applyMeshRefinement,
  compressMeshRefinementPackage,
} from "../../lib/mesh-refinement";
import {
  encodeMeshRegionPackage,
  materializeMeshRegionPackages,
  parseMeshRegionPackage,
} from "../../lib/mesh-region-prioritization";
import { encodeUnsignedVarints, readUnsignedVarints } from "../../lib/mesh-varint-codec";
import type { MeshGeometry } from "../../lib/object-asset";
import { settings } from "./settings";

const uint32 = fc.integer({ min: 0, max: 0xffffffff });
const coordinate = fc.float({ noNaN: true, noDefaultInfinity: true });
const hash = "a".repeat(64);

/** A base mesh and a refinement that appends vertices and replaces all triangles. */
const refinement = fc
  .tuple(
    fc.array(fc.tuple(coordinate, coordinate, coordinate), { minLength: 1, maxLength: 20 }),
    fc.array(fc.tuple(coordinate, coordinate, coordinate), { minLength: 1, maxLength: 20 }),
  )
  .chain(([base, appended]) =>
    fc.tuple(
      fc.constant(base),
      fc.constant(appended),
      fc.array(fc.nat({ max: base.length + appended.length - 1 }), { minLength: 3, maxLength: 90 }),
    ),
  )
  .map(([base, appended, corners]) => {
    const indices = corners.slice(0, corners.length - (corners.length % 3));
    const plain: PlainMeshRefinementPackage = {
      schemaVersion: 1,
      fromLevel: 0,
      toLevel: 1,
      baseGeometrySha256: hash,
      resultGeometrySha256: hash,
      appendedVertices: appended.length,
      resultVertices: base.length + appended.length,
      triangles: indices.length / 3,
      positionEncoding: "float32-le-base64",
      indexEncoding: "uint16-le-base64",
      positions: Buffer.from(new Float32Array(appended.flat()).buffer).toString("base64"),
      indices: Buffer.from(new Uint16Array(indices).buffer).toString("base64"),
    };
    const geometry: MeshGeometry = { positions: base, indices: [0, 0, 0] };
    return { geometry, plain, positions: [...base, ...appended], indices };
  });

/** Triangles between points of a grid, without those that have no area. */
const gridPoint = fc.tuple(fc.nat({ max: 6 }), fc.nat({ max: 6 }), fc.nat({ max: 6 }));
const gridMesh = fc
  .array(fc.tuple(gridPoint, gridPoint, gridPoint), { minLength: 1, maxLength: 60 })
  .map((triangles) =>
    triangles.filter(([a, b, c]) => {
      const [u, v] = [b, c].map((point) => point.map((value, axis) => value - a[axis]!));
      return [0, 1, 2].some((axis) => {
        const [i, j] = [(axis + 1) % 3, (axis + 2) % 3];
        return u![i]! * v![j]! !== u![j]! * v![i]!;
      });
    }),
  )
  .filter((triangles) => triangles.length > 0)
  .map((triangles): MeshGeometry => {
    const names = [...new Set(triangles.flat().map((point) => point.join()))];
    return {
      positions: names.map((name) => name.split(",").map(Number) as [number, number, number]),
      indices: triangles.flat().map((point) => names.indexOf(point.join())),
    };
  });

describe("number encoding", () => {
  test("bytes match the definition of unsigned LEB128", () => {
    fc.assert(
      fc.property(fc.array(uint32), (values) => {
        const expected = values.flatMap((value) => {
          const groups = value.toString(2).padStart(35, "0").match(/.{7}/g)!.reverse();
          const last = Math.max(
            0,
            groups.findLastIndex((bits) => bits !== "0000000"),
          );
          return groups
            .slice(0, last + 1)
            .map((bits, index) => Number.parseInt((index < last ? "1" : "0") + bits, 2));
        });
        const bytes = encodeUnsignedVarints(values);
        expect([...bytes]).toEqual(expected);
        expect(readUnsignedVarints(bytes, 0, values.length, "test")).toEqual({
          values,
          offset: bytes.length,
        });
      }),
      settings,
    );
  });

  test("a shortened file is rejected", () => {
    fc.assert(
      fc.property(fc.array(uint32, { minLength: 1 }), fc.nat(), (values, cut) => {
        const bytes = encodeUnsignedVarints(values);
        const short = bytes.subarray(0, cut % bytes.length);
        expect(() => readUnsignedVarints(short, 0, values.length, "test")).toThrow("ended early");
      }),
      settings,
    );
  });
});

describe("meshes", () => {
  test("plain and compressed refinements rebuild every bit", () => {
    fc.assert(
      fc.property(refinement, ({ geometry, plain, positions, indices }) => {
        for (const sent of [plain, compressMeshRefinementPackage(plain)]) {
          const rebuilt = applyMeshRefinement(geometry, sent, hash);
          expect(rebuilt.indices).toEqual(indices);
          rebuilt.positions.flat().forEach((value, index) => {
            if (!Object.is(value, positions.flat()[index])) {
              throw new Error(`coordinate ${index} changed to ${value}`);
            }
          });
        }
      }),
      settings,
    );
  });

  test("the six regions together hold every triangle once", () => {
    fc.assert(
      fc.property(gridMesh, (mesh) => {
        const { positions, indices } = mesh;
        const packages = materializeMeshRegionPackages(mesh, hash).map((region) =>
          parseMeshRegionPackage(encodeMeshRegionPackage(region)),
        );
        const rebuilt: string[] = [];
        for (const region of packages) {
          region.sourceTriangleIndexes.forEach((triangle, index) => {
            expect(rebuilt[triangle]).toBeUndefined();
            rebuilt[triangle] = region.indices
              .slice(index * 3, index * 3 + 3)
              .map((local) => region.positions[local]!.join())
              .join(" ");
          });
        }
        const source = Array.from({ length: indices.length / 3 }, (_, triangle) =>
          indices
            .slice(triangle * 3, triangle * 3 + 3)
            .map((index) => positions[index]!.join())
            .join(" "),
        );
        expect(rebuilt).toEqual(source);
      }),
      settings,
    );
  });
});
