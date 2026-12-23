import { expect, test } from "bun:test";

import contract from "../../../.performance/contract.json";
import { committedRows, countDifferences, findWorkload, spreadLabels } from "../../lib/costs";
import { runWorkload, workloads } from "../../lib/workloads";

test("the contract names every workload, variant, size and count", () => {
  expect(
    contract.scenarios.map(({ id, dimensions, metrics }) => ({
      id,
      seed: dimensions.seed,
      variants: dimensions.variants,
      sizes: Object.values(dimensions)[0],
      counts: metrics.map(({ name }) => name),
    })),
  ).toEqual(
    workloads.map(({ id, seed, variants, size, useful, induced }) => ({
      id,
      seed,
      variants: variants.map((variant) => variant.id).join("+"),
      sizes: size.values.join("+"),
      counts: [useful, ...induced].map((quantity) => quantity.id),
    })),
  );
});

test("a different count is noticed", () => {
  const workload = findWorkload("walk");
  const rows = runWorkload(workload);
  expect(countDifferences(workload, rows)).toEqual({ counts: 45, different: 0 });
  rows[0].counts.wasted_ms += 1;
  expect(countDifferences(workload, rows).different).toBe(1);
});

test("every row has every count of its workload", () => {
  for (const workload of workloads) {
    const rows = committedRows(workload);
    expect(rows).toHaveLength(workload.variants.length * workload.size.values.length);
    for (const row of rows) {
      expect(Object.keys(row.counts)).toEqual(
        [workload.useful, ...workload.induced].map(({ id }) => id),
      );
    }
  }
});

test("labels keep their order and their distance", () => {
  expect(spreadLabels([50, 10, 12], 15)).toEqual([50, 10, 25]);
});
