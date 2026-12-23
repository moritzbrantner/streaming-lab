import committed from "../../.performance/results.json";
import { type Row, type Workload, workloads } from "./workloads";

/** The committed results that CI reproduces exactly. */
export function committedRows(workload: Workload): Row[] {
  const found = committed.find((entry) => entry.id === workload.id);
  if (!found) throw new Error(`no committed results for ${workload.id}`);
  return found.results as Row[];
}

export function findWorkload(id: string | null | undefined): Workload {
  return workloads.find((workload) => workload.id === id) ?? workloads[0];
}

/** How many counts of a new run differ from the committed ones. */
export function countDifferences(workload: Workload, rows: Row[]) {
  const expected = committedRows(workload).flatMap((row) => Object.values(row.counts));
  const actual = rows.flatMap((row) => Object.values(row.counts));
  return {
    counts: expected.length,
    different: expected.filter((value, index) => value !== actual[index]).length,
  };
}

/** Smallest 1, 2, 3 or 5 times a power of ten that covers the value. */
export function niceMaximum(value: number): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(1, value)));
  return [1, 2, 3, 5, 10].map((step) => step * power).find((candidate) => candidate >= value)!;
}

/** Moves labels that would overlap apart, keeping their order from top to bottom. */
export function spreadLabels(positions: readonly number[], gap: number): number[] {
  const order = positions.map((_, index) => index).toSorted((a, b) => positions[a] - positions[b]);
  const spread = [...positions];
  order.forEach((index, place) => {
    if (place > 0) spread[index] = Math.max(spread[index], spread[order[place - 1]] + gap);
  });
  return spread;
}
