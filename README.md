# Streaming Lab

Streaming Lab is a browser-first collection of interactive experiments for understanding how data moves over time when bandwidth, memory, latency, and delivery are constrained.

The lab follows the same learning-by-experiment approach as Collision Lab: explain one primitive, make the trade-off visible, and keep the model small enough to inspect.

## Experiments

- **Chunking** — see how chunk size trades first-byte latency against framing overhead.
- **Buffers and backpressure** — vary producer rate, consumer rate, and buffer capacity to see when bounded memory forces the producer to slow down.
- **Loss, jitter, and retry** — inspect packet delivery when the network becomes unreliable.
- **Adaptive media bitrate** — see how a segmented media player can select quality from measured throughput.
- **Watermarks and queue pressure** — compare pause/resume hysteresis with dropping newest or oldest queued work before the queue reaches capacity.
- **Progressive 3D objects** — compare a small renderable proxy followed by dependent refinements with larger independent LOD checkpoints that recover more cleanly from missing packets.
- **View-prioritized mesh regions** — fetch independently addressable binary region packages (float32 XOR + varint, sharing the refinement codec kernel), verify their hashes and source provenance, measure browser-local decode cost, and compare source-order delivery with view-facing and nearby scheduling using the real package sizes.
- **Spatial world streaming** — move a WorldGen-shaped chunk window through a deterministic route and compare restart, retained, movement-aware, and view-aware scheduling.
- **Progressive chunk LOD** — compare direct target generation with dependent coarse-to-fine refinements and independent LOD checkpoints under stationary and moving workloads.
- **Spatial worker lanes** — compare one, two, and four deterministic chunk-generation lanes to expose head-of-line delay, queue pressure, stale work, and utilization.

## Architecture

The experiments run in the browser. The models live in TypeScript, and the site is a statically exported Next.js application on GitHub Pages. It uses the page frame and components of [`ui`](https://github.com/moritzbrantner/ui) and draws streamed meshes with the renderer from [3D Lab](https://github.com/moritzbrantner/3d-lab). Rust/WASM is deferred until an experiment benefits from compute-heavy codecs, parity/FEC, compression, or another reusable kernel.

The repository is a Bun workspace with `web` as the application package. Deterministic simulation code under `web/lib` is kept independent from React, Next.js, and the application/component layers by a checked source boundary.

## Local development

```bash
bun install --frozen-lockfile
bun run check
bun run dev
bun run --filter streaming-lab-web test:browser
```

`bun run check` is the root local and CI validation contract. It delegates to the web workspace and runs formatting, linting, tests, TypeScript checking, deterministic asset verification, model-boundary validation, and the static production build. Mesh region assets can be deliberately regenerated from the verified detail checkpoint with `bun run --filter streaming-lab-web generate:region-assets`; normal checks never mutate them. The browser tests use the main control of every experiment on desktop and phone, and follow journeys planned from a state machine of the site.

The benchmarks page charts deterministic counts from `.performance/results.json`: bytes per mesh format and repeated or wasted work on long walks. `bun run check` reproduces them exactly, and CI also writes them as [Performance Evidence](https://github.com/moritzbrantner/performance-evidence).

## Deployment

Pull requests run the repository validation contract plus the shared coding-tooling fast and findings checks. Pushes to `main` that affect the application or root dependency graph run the same frozen validation contract before deploying `web/out` to GitHub Pages.

See [ROADMAP.md](ROADMAP.md) for the next experiment layers.
