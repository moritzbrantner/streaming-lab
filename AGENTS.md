# Streaming Lab Agent Instructions

Streaming Lab is a browser-first collection of deterministic, inspectable streaming experiments. Experiment semantics and measurements remain independent from React and presentation code.

## Interactive experiment UX

- Interactive experiment pages apply the current shared `ui` conventions from `moritzbrantner/coding-agent-conventions`, especially `PRINCIPLE-009`, `UI-008`, `UI-012`, and `UI-013`.
- Treat the experiment visualization and current workload state as the primary surface. Keep controls compact and adjacent to the behavior they change; do not bury the experiment below explanatory or dashboard-style chrome.
- Keep workload parameters precision-first with exact numeric entry. Sliders, spatial dragging, timeline scrubbing, or other direct manipulation may supplement exact inputs when they make a trade-off easier to inspect, but all controls must update the same authoritative experiment state.
- Give each pan/zoom/drag/scrub/selection interaction one owner. Presentation adapters must not duplicate scheduler or simulation state to drive a second interaction model.
- Show measurements where they explain the currently visible trade-off. Do not promote incidental counts into standalone KPI cards.
- Protect browser-dependent hit geometry, viewport placement, clipping, and direct-manipulation behavior with focused browser evidence when the experiment relies on them.

## Authority boundaries

- Deterministic experiment models under `web/lib` remain independent from React, Next.js, and presentation components. `bun run check` enforces this.
- UI code may project experiment state but must not redefine scheduling, buffering, delivery, provenance, or measurement semantics.

## Verification

Run `bun run check` as the repository-owned completion gate after narrower affected tests, and `bun run --filter streaming-lab-web test:browser` for changes that a visitor can see.

Property tests in `web/test/properties/` use a fixed seed. `web/test/journeys/` holds a state machine of the site, from which Playwright journeys are planned. Write its expectations by hand; it must not import from the site.

`web/lib/workloads.ts` defines the deterministic cost workloads and `.performance/results.json` holds their committed counts, which `bun run check` compares exactly. The benchmarks page charts that file. After an intended change, run `bun run --filter streaming-lab-web performance update` and explain the difference in the pull request. Never add a wall-clock time to the results.

## Website

`web/` uses the stack shared by all labs: Next.js static export, React, TypeScript, Tailwind 4 and `@moritzbrantner/ui`, with Bun for installs, scripts and unit tests and Playwright for browser tests. `web/lib/catalog.ts` lists every experiment with its topic, title and page address. The ids are also the anchors of the former single page, so keep them stable. Meshes are drawn by `@moritzbrantner/three-d-renderer` from 3D Lab; do not draw them by hand.
