import { type SnapshotFrom, setup } from "xstate";

/**
 * What a visitor can do and what they must then see, written by hand. It imports nothing from the
 * site, so a wrong page cannot make its own expectation wrong.
 */

/** Links of the page frame and, where a topic has several pages, the links between them. */
const topics: Record<string, Record<string, [link: string, heading: string]>> = {
  Buffering: {
    "/": ["Chunk size", "Chunk size"],
    "/backpressure/": ["Backpressure", "Buffers and backpressure"],
    "/watermarks/": ["Watermarks", "Watermarks"],
  },
  Network: {
    "/network/": ["Loss and retry", "Loss, jitter and retry"],
    "/media/": ["Adaptive bitrate", "Adaptive bitrate"],
  },
  "3D objects": {
    "/objects-3d/": ["Progressive model", "Progressive 3D model"],
    "/verified-objects-3d/": ["Verified files", "Verified 3D files"],
    "/mesh-refinements-3d/": ["Refinements", "Checkpoints or refinements"],
    "/mesh-compression-3d/": ["Compression", "Geometry compression"],
    "/mesh-regions-3d/": ["Regions", "Mesh regions by view"],
  },
  "Game worlds": {
    "/spatial-world-streaming/": ["Moving player", "Chunks around a moving player"],
    "/chunk-lod-promotion/": ["Coarse first", "Coarse chunks first"],
    "/spatial-worker-lanes/": ["Workers", "One, two or four workers"],
  },
};

type Shown = {
  heading: string;
  topic: string;
  /** Links to the other pages of the topic, by their text. */
  siblings: Record<string, string>;
  link?: string;
  workload?: string;
};

const benchmarks = { heading: "What streaming costs", topic: "Benchmarks", siblings: {} };
export const workloads = {
  "Mesh formats": "/benchmarks/",
  "Long walk": "/benchmarks/?workload=walk",
  "Coarse first": "/benchmarks/?workload=coarse-first",
};

/** Every address of the site. */
export const addresses: Record<string, Shown> = {
  ...Object.fromEntries(
    Object.entries(topics).flatMap(([topic, pages]) =>
      Object.entries(pages).map(([address, [link, heading]]) => [
        address,
        {
          heading,
          topic,
          link,
          siblings: Object.fromEntries(Object.entries(pages).map(([to, [text]]) => [text, to])),
        },
      ]),
    ),
  ),
  ...Object.fromEntries(
    Object.entries(workloads).map(([workload, address]) => [address, { ...benchmarks, workload }]),
  ),
};

/** One change on each page and a reading that depends on it. */
export const experiments: Record<string, { value: string; field: string; reading: string }> = {
  "/": { field: "Chunk size", value: "4096", reading: "Chunks for 1 MB: 62 to 245" },
  "/backpressure/": {
    field: "Consumer",
    value: "100",
    reading: "Held back at producer: more to 0.0",
  },
  "/network/": { field: "Packet loss", value: "0", reading: "Recovered by a retry: more to 0" },
};

export type Event =
  | { type: "TOPIC"; link: string }
  | { type: "PAGE"; link: string }
  | { type: "WORKLOAD"; button: string }
  | { type: "CHANGE" | "COUNT AGAIN" | "BACK" | "FORWARD" | "RELOAD" };

export const events: Event[] = [
  ...[...Object.keys(topics), "Benchmarks"].map((link) => ({ type: "TOPIC" as const, link })),
  ...[...new Set(Object.values(addresses).flatMap(({ siblings }) => Object.keys(siblings)))].map(
    (link) => ({ type: "PAGE" as const, link }),
  ),
  ...Object.keys(workloads).map((button) => ({ type: "WORKLOAD" as const, button })),
  { type: "CHANGE" },
  { type: "COUNT AGAIN" },
  { type: "BACK" },
  { type: "FORWARD" },
  { type: "RELOAD" },
];

type Context = {
  history: string[];
  at: number;
  /** The visitor changed the experiment, or counted again on the benchmarks page. */
  changed: boolean;
};
export type State = SnapshotFrom<typeof machine>;

const depth = 3;
const addressIn = ({ history, at }: Context) => history[at]!;
export const addressOf = (state: Pick<State, "context">) => addressIn(state.context);

function visit(context: Context, address: string): Context {
  if (address === addressIn(context)) return context;
  const history = [...context.history.slice(0, context.at + 1), address];
  return { history, at: history.length - 1, changed: false };
}

function step(context: Context, event: Event): Context | undefined {
  const address = addressIn(context);
  const shown = addresses[address]!;
  const go = (at: number) =>
    context.history[at] === undefined ? undefined : { ...context, at, changed: false };
  switch (event.type) {
    case "TOPIC":
      return visit(
        context,
        event.link === "Benchmarks" ? "/benchmarks/" : Object.keys(topics[event.link]!)[0]!,
      );
    case "PAGE": {
      const target = shown.siblings[event.link];
      return target === undefined ? undefined : visit(context, target);
    }
    case "WORKLOAD":
      return shown.workload ? visit(context, workloads[event.button as never]) : undefined;
    case "CHANGE":
      return experiments[address] ? { ...context, changed: true } : undefined;
    case "COUNT AGAIN":
      return shown.workload ? { ...context, changed: true } : undefined;
    case "BACK":
      return go(context.at - 1);
    case "FORWARD":
      return go(context.at + 1);
    case "RELOAD":
      return { ...context, changed: false };
  }
}

const site = setup({ types: { context: {} as Context, events: {} as Event } });
const act = {
  guard: ({ context, event }: { context: Context; event: Event }) => {
    const next = step(context, event);
    return next !== undefined && next.history.length <= depth;
  },
  actions: site.assign(({ context, event }) => step(context, event) ?? context),
};

export const machine = site.createMachine({
  context: { history: ["/"], at: 0, changed: false },
  on: Object.fromEntries(events.map(({ type }) => [type, act])),
});
