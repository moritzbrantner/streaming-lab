/** Every experiment page. The ids are also the anchors of the former single page. */
export const topics = [
  {
    name: "Buffering",
    experiments: [
      {
        id: "chunking",
        label: "Chunk size",
        title: "Chunk size",
        summary:
          "Small chunks arrive sooner. Each one also carries framing: extra bytes such as its length and number.",
      },
      {
        id: "backpressure",
        label: "Backpressure",
        title: "Buffers and backpressure",
        summary:
          "A buffer holds chunks until the receiver can use them. When it is full, the sender has to wait. That is backpressure.",
      },
      {
        id: "watermarks",
        label: "Watermarks",
        title: "Watermarks",
        summary:
          "Two marks on a queue react before it is full. At the high watermark the sender pauses, at the low one it goes on. Or the queue discards chunks.",
      },
    ],
  },
  {
    name: "Network",
    experiments: [
      {
        id: "network",
        label: "Loss and retry",
        title: "Loss, jitter and retry",
        summary:
          "Networks lose packets and deliver others late. A retry recovers lost data, but the packet arrives later.",
      },
      {
        id: "media",
        label: "Adaptive bitrate",
        title: "Adaptive bitrate",
        summary:
          "A video is sent in short segments. For each one the player picks a quality that fits the current throughput.",
      },
    ],
  },
  {
    name: "3D objects",
    experiments: [
      {
        id: "objects-3d",
        label: "Progressive model",
        title: "Progressive 3D model",
        summary: "Send a rough mesh first and spend later bandwidth on detail.",
      },
      {
        id: "verified-objects-3d",
        label: "Verified files",
        title: "Verified 3D files",
        summary: "Load real glTF files and show each one only after it passed every check.",
      },
      {
        id: "mesh-refinements-3d",
        label: "Refinements",
        title: "Checkpoints or refinements",
        summary: "Send complete meshes, or only what changed since the previous level.",
      },
      {
        id: "mesh-compression-3d",
        label: "Compression",
        title: "Geometry compression",
        summary:
          "Shrink the refinement packages without changing a single vertex, and see what decoding costs.",
      },
      {
        id: "mesh-regions-3d",
        label: "Regions",
        title: "Mesh regions by view",
        summary: "Split one mesh into six files and load the side that faces the camera first.",
      },
    ],
  },
  {
    name: "Game worlds",
    experiments: [
      {
        id: "spatial-world-streaming",
        label: "Moving player",
        title: "Chunks around a moving player",
        summary:
          "A player walks a square route. Which missing world chunk should be generated next?",
      },
      {
        id: "chunk-lod-promotion",
        label: "Coarse first",
        title: "Coarse chunks first",
        summary:
          "Generate a chunk at full detail at once, or show a coarse version and improve it.",
      },
      {
        id: "spatial-worker-lanes",
        label: "Workers",
        title: "One, two or four workers",
        summary: "With one worker, an urgent chunk waits behind the one that already started.",
      },
    ],
  },
] as const;

type Topic = (typeof topics)[number];
export type ExperimentInfo = Topic["experiments"][number];
export type ExperimentId = ExperimentInfo["id"];

export const experiments: readonly ExperimentInfo[] = topics.flatMap((topic) => [
  ...topic.experiments,
]);
/** The home page shows this experiment. */
export const homeExperiment = experiments[0];

export function findExperiment(id: string): ExperimentInfo | undefined {
  return experiments.find((experiment) => experiment.id === id);
}

/** Path below the site root. */
export function experimentPath(id: ExperimentId): string {
  return id === homeExperiment.id ? "/" : `/${id}/`;
}

export const benchmarksPage = {
  label: "Benchmarks",
  path: "/benchmarks/",
  summary: "Bytes, repeated requests and wasted work, counted for the same tasks at five sizes.",
};

/** Every page in reading order. */
export const pages: readonly { label: string; path: string }[] = [
  ...experiments.map(({ id, label }) => ({ label, path: experimentPath(id) })),
  benchmarksPage,
];
