import type { Metadata } from "next";

import { ChunkingExperiment } from "../components/experiments";
import { OldAnchorRedirect } from "../components/old-anchor-redirect";
import { homeExperiment } from "../lib/catalog";

export const metadata: Metadata = {
  // Next.js does not apply the layout's title template to the home page.
  title: { absolute: `${homeExperiment.title} · Streaming Lab` },
  description: homeExperiment.summary,
};

export default function HomePage() {
  return (
    <>
      <OldAnchorRedirect />
      <ChunkingExperiment />
    </>
  );
}
