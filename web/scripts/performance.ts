/**
 * Runs the deterministic cost workloads.
 *
 * check          compare with the committed results, exit 1 on any difference
 * update         rewrite the committed results after an intended change
 * evidence DIR   write one Performance Evidence document per result row
 */
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";

import { type Quantity, runWorkloads, workloads } from "../lib/workloads";

const repository = "streaming-lab";
const resultsFile = join(import.meta.dir, "../../.performance/results.json");
const sha256 = (...parts: string[]) => {
  const hash = createHash("sha256");
  for (const part of parts) hash.update(part);
  return `sha256:${hash.digest("hex")}`;
};

async function writeEvidence(directory: string) {
  await mkdir(directory, { recursive: true });
  const workloadSource = await Bun.file(join(import.meta.dir, "../lib/workloads.ts")).text();
  const source = {
    repository: `https://github.com/moritzbrantner/${repository}`,
    revision: (await $`git rev-parse HEAD`.text()).trim(),
    dirty: (await $`git status --porcelain`.text()).trim() !== "",
  };
  const environment = {
    fingerprint: sha256(`${process.platform} ${process.arch} bun ${Bun.version}`),
    toolchain: { bun: Bun.version },
    collector: { name: `${repository}-performance`, version: "1.0.0" },
  };
  for (const [index, { id, seed, results }] of runWorkloads().entries()) {
    const definition = workloads[index];
    for (const { variant, size, counts } of results) {
      const scenario = `${id}/${variant}/${size}`;
      const counter = (quantity: Quantity) => ({
        name: `streaming.${quantity.id}`,
        value: counts[quantity.id],
        unit: quantity.unit === "bytes" ? "byte" : quantity.unit === "ms" ? "ms" : "count",
        // Milliseconds here are simulated, so they count as exactly as chunks do.
        measurement_type: quantity.unit === "bytes" ? "size" : "counter",
      });
      const document = {
        schema_version: "1.0.0",
        scenario: {
          id: `${repository}/${scenario}`,
          workload: { id: scenario, hash: sha256(scenario, workloadSource), seed },
        },
        source,
        environment,
        measurements: {
          useful_work: [counter(definition.useful)],
          induced_work: definition.induced.map(counter),
          outcomes: [],
        },
      };
      const file = join(directory, `${scenario.replaceAll("/", "-")}.json`);
      await writeFile(file, `${JSON.stringify(document, null, 2)}\n`);
    }
  }
}

const [mode, directory] = process.argv.slice(2);
if (mode === "evidence" && directory) {
  await writeEvidence(directory);
} else if (mode === "check" || mode === "update") {
  const output = `${JSON.stringify(runWorkloads(), null, 2)}\n`;
  if (mode === "update") await writeFile(resultsFile, output);
  else if (output !== (await Bun.file(resultsFile).text())) {
    await $`git diff --no-index -- ${resultsFile} ${new Response(output)}`.nothrow();
    console.error(
      "The costs changed. If intended, run `bun run performance update` and explain it in the pull request.",
    );
    process.exit(1);
  }
} else {
  console.error("usage: performance.ts check | update | evidence DIR");
  process.exit(2);
}
