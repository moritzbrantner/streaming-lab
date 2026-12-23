import type { Metadata } from "next";

import { Costs } from "../../components/costs";

const title = "What streaming costs";
const summary =
  "Bytes, repeated requests and wasted work, counted for the same tasks at five sizes.";

export const metadata: Metadata = { title, description: summary };

export default function CostsPage() {
  return (
    <Costs
      title={title}
      summary={summary}
      source="https://github.com/moritzbrantner/streaming-lab/blob/main/web/lib/workloads.ts"
    />
  );
}
