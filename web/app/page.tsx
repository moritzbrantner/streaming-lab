import type { Metadata } from "next";

import { ChunkingExperiment } from "../components/experiments";
import { OldAnchorRedirect } from "../components/old-anchor-redirect";
import { homeExperiment } from "../lib/catalog";

export const metadata: Metadata = {
  title: homeExperiment.title,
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
