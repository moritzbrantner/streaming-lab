import type { Metadata } from "next";

import { Benchmarks } from "../../components/benchmarks";

const title = "What streaming costs";
const summary =
  "Bytes, repeated requests and wasted work, counted for the same tasks at five sizes.";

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
