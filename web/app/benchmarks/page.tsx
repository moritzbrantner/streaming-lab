import type { Metadata } from "next";

import { Benchmarks } from "../../components/benchmarks";
import { benchmarksPage } from "../../lib/catalog";

const title = "What streaming costs";
const { summary } = benchmarksPage;

export const metadata: Metadata = { title, description: summary };

export default function BenchmarksPage() {
  return (
    <Benchmarks
      title={title}
      summary={summary}
      source="https://github.com/moritzbrantner/streaming-lab/blob/main/web/lib/workloads.ts"
    />
  );
}
