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
