import type { Metadata } from "next";
import type { ComponentType } from "react";

import { ChunkLodPromotionExperiment } from "../../components/chunk-lod-promotion-experiment";
import {
  AdaptiveBitrateExperiment,
  BackpressureExperiment,
  ChunkingExperiment,
  NetworkExperiment,
} from "../../components/experiments";
import { MeshCompressionExperiment } from "../../components/mesh-compression-experiment";
import { MeshRefinementExperiment } from "../../components/mesh-refinement-experiment";
import { MeshRegionPrioritizationExperiment } from "../../components/mesh-region-prioritization-experiment";
import { ObjectStreamingExperiment } from "../../components/object-streaming-experiment";
import { QueuePressureExperiment } from "../../components/queue-pressure-experiment";
import { Resettable } from "../../components/resettable";
import { SpatialWorkerLanesExperiment } from "../../components/spatial-worker-lanes-experiment";
import { SpatialWorldStreamingExperiment } from "../../components/spatial-world-streaming-experiment";
import { VerifiedObjectStreamExperiment } from "../../components/verified-object-stream-experiment";
import { type ExperimentId, experiments, findExperiment, homeExperiment } from "../../lib/catalog";

const components: Record<ExperimentId, ComponentType> = {
  chunking: ChunkingExperiment,
  backpressure: BackpressureExperiment,
  watermarks: QueuePressureExperiment,
  network: NetworkExperiment,
  media: AdaptiveBitrateExperiment,
  "objects-3d": ObjectStreamingExperiment,
  "verified-objects-3d": VerifiedObjectStreamExperiment,
  "mesh-refinements-3d": MeshRefinementExperiment,
  "mesh-compression-3d": MeshCompressionExperiment,
  "mesh-regions-3d": MeshRegionPrioritizationExperiment,
  "spatial-world-streaming": SpatialWorldStreamingExperiment,
  "chunk-lod-promotion": ChunkLodPromotionExperiment,
  "spatial-worker-lanes": SpatialWorkerLanesExperiment,
};

type Params = { experiment: string };
type Props = { params: Promise<Params> };

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return experiments
    .filter((experiment) => experiment !== homeExperiment)
    .map(({ id }) => ({ experiment: id }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const info = findExperiment((await params).experiment);
  return { title: info?.title, description: info?.summary };
}

export default async function ExperimentPage({ params }: Props) {
  const Current = components[(await params).experiment as ExperimentId];
  return (
    <Resettable>
      <Current />
    </Resettable>
  );
}
