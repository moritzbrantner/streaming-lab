import { type Page, expect, test } from "@playwright/test";

import { experimentPath, experiments } from "../../lib/catalog";

const problems = new WeakMap<Page, string[]>();

test.beforeEach(({ page }) => {
  const found: string[] = [];
  problems.set(page, found);
  page.on("pageerror", (error) => found.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") found.push(message.text());
  });
});

test.afterEach(async ({ page }) => {
  expect(problems.get(page)).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

/** Opens a page and waits until React handles its controls. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForFunction(() => {
    const main = document.querySelector("main");
    return main !== null && Object.keys(main).some((key) => key.startsWith("__react"));
  });
}

const reading = (page: Page, name: string) =>
  page
    .locator("dl > div")
    .filter({ has: page.getByText(name, { exact: true }) })
    .locator("dd");
const edit = async (page: Page, name: string, value: string) => {
  const input = page.getByRole("spinbutton", { name });
  await input.fill(value);
  await input.press("Enter");
};
const drawn = (page: Page, count: number) =>
  expect(page.locator("canvas")).toHaveAttribute("data-drawn", String(count));

for (const experiment of experiments) {
  test(`${experiment.id} opens and is reachable from its old anchor`, async ({ page }) => {
    await open(page, `./#${experiment.id}`);
    await expect(page).toHaveURL(new RegExp(`/streaming-lab${experimentPath(experiment.id)}(#|$)`));
    await expect(page.getByRole("heading", { level: 1, name: experiment.title })).toBeVisible();
    await expect(page.getByRole("link", { name: experiment.label, exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
}

test("smaller chunks arrive sooner and cost more framing", async ({ page }) => {
  await open(page, "./");
  await expect(reading(page, "Chunks for 1 MB")).toHaveText("62");
  await edit(page, "Chunk size", "4096");
  await expect(reading(page, "Chunks for 1 MB")).toHaveText("245");
  await expect(reading(page, "First chunk at 1 MB/s")).toHaveText("4.1 ms");
});

test("the slider and the number field share one value", async ({ page }) => {
  await open(page, "backpressure/");
  await page.getByRole("slider", { name: /^Consumer/ }).fill("70");
  await expect(page.getByRole("spinbutton", { name: "Consumer" })).toHaveValue("70");
  await expect(reading(page, "Held back at producer")).toHaveText("0.0");
  await edit(page, "Consumer", "500");
  await expect(page.getByRole("spinbutton", { name: "Consumer" })).toHaveValue("70");
});

test("the watermark policy decides between waiting and dropping", async ({ page }) => {
  await open(page, "watermarks/");
  await expect(reading(page, "Dropped on arrival")).toHaveText("0.0");
  await page.getByLabel("Above the high watermark").selectOption("drop-newest");
  await expect(reading(page, "Dropped on arrival")).not.toHaveText("0.0");
  await expect(reading(page, "Held back at producer")).toHaveText("0.0");
});

test("a retry recovers lost packets", async ({ page }) => {
  await open(page, "network/");
  await expect(page.locator('[data-status="retried"]')).not.toHaveCount(0);
  await page.getByRole("switch", { name: "Retry a lost packet once" }).click();
  await expect(page.locator('[data-status="retried"]')).toHaveCount(0);
  await expect(reading(page, "Recovered by a retry")).toHaveText("0");
});

test("less throughput lowers the video quality", async ({ page }) => {
  await open(page, "media/");
  const segments = page.getByRole("list", { name: "Quality of eight segments" });
  await expect(segments).toContainText("720p");
  await edit(page, "Typical throughput", "0.5");
  await expect(segments).not.toContainText("720p");
});

test("the full mesh is drawn once every package arrives", async ({ page }) => {
  await open(page, "objects-3d/");
  await edit(page, "Packet loss", "0");
  await expect(page.getByText("Level 3, full, 38,400 triangles", { exact: true })).toBeVisible();
  await drawn(page, 1);
});

test("real files are verified before they are drawn", async ({ page }) => {
  await open(page, "verified-objects-3d/");
  await expect(page.locator('[data-status="verified"]')).toHaveCount(3);
  await drawn(page, 1);
  await expect(page.getByText("Level 2, detail, 20 triangles")).toBeVisible();
});

test("a file that fails its check is never drawn", async ({ page }) => {
  await page.route("**/object-streaming/detail.gltf", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace("2.0", "2.1") });
  });
  await open(page, "verified-objects-3d/");
  await expect(page.locator('[data-status="rejected"]')).toContainText("SHA-256 mismatch");
  await expect(page.getByText("Level 1, medium, 8 triangles")).toBeVisible();
});

test("losing level 1 blocks the refinement but not the checkpoint", async ({ page }) => {
  await open(page, "mesh-refinements-3d/");
  await page.getByLabel("Lose a package").selectOption("1");
  await expect(page.locator('[data-status="blocked"]')).toContainText("Needs level 1");
  await page.getByLabel("Packages").first().selectOption("checkpoints");
  await expect(page.locator('[data-status="lost"]')).toHaveCount(1);
  await expect(page.getByRole("img", { name: "Verified mesh at level 2" })).toBeVisible();
});

test("compressed packages rebuild identical geometry", async ({ page }) => {
  await open(page, "mesh-compression-3d/");
  await expect(page.getByRole("cell", { name: "identical" })).toHaveCount(2);
});

test("all mesh regions are verified and drawn in view order", async ({ page }) => {
  await open(page, "mesh-regions-3d/");
  await page.getByLabel("Camera").selectOption("top");
  await expect(page.locator("[data-region]").first()).toHaveAttribute("data-region", "top");
  await expect(page.locator("[data-region]").getByText("verified")).toHaveCount(6);
  await expect(page.getByText("128 of 128 triangles verified")).toBeVisible();
  await drawn(page, 6);
});

test("a move shows the state of the chunk window", async ({ page }) => {
  await open(page, "spatial-world-streaming/");
  await page.getByRole("button", { name: /^Nearest first, restart, move 3:/ }).click();
  await expect(page.getByRole("spinbutton", { name: "Move" })).toHaveValue("3");
  await expect(page.getByLabel("Order shown")).toHaveValue("distance-restart");
  await expect(
    page.getByRole("img", { name: /^Chunks around the player at move 3/ }),
  ).toBeVisible();
});

test("standing still needs no movement interval", async ({ page }) => {
  await open(page, "chunk-lod-promotion/");
  await page.getByLabel("Movement").selectOption("stationary");
  await expect(page.getByRole("spinbutton", { name: "Time per chunk crossed" })).toBeDisabled();
  await expect(page.getByRole("row", { name: /^Refine step by step/ })).toBeVisible();
});

test("four workers finish the near field that one worker misses", async ({ page }) => {
  await open(page, "spatial-worker-lanes/");
  const nearField = (workers: number) =>
    page
      .getByRole("row", { name: new RegExp(`^${workers} `) })
      .getByRole("cell")
      .nth(1);
  await expect(nearField(1)).toContainText("missed");
  await expect(nearField(4)).not.toContainText("missed");
});

test("the page links to the other labs", async ({ page }) => {
  await open(page, "./");
  await page.getByRole("button", { name: "Labs" }).click();
  await expect(
    page.getByRole("dialog", { name: "Labs" }).getByRole("link", { name: /3D Lab/ }),
  ).toHaveAttribute("href", "https://moritzbrantner.github.io/3d-lab/");
});

test("a benchmark chart reads out the numbers of the table", async ({ page }) => {
  await open(page, "./benchmarks/");
  const surface = page.getByRole("region", { name: "Bytes sent" });
  const legend = surface.locator("figcaption");

  for (const line of await surface.locator("polyline").all()) {
    await expect(line).not.toHaveCSS("stroke", "none");
  }
  await surface.getByRole("slider").press("Home");
  await expect(legend).toContainText("Triangles 128");
  await surface.getByRole("slider").press("End");
  await expect(legend).toContainText("Triangles 4,608");
  const largest = page.getByRole("row").filter({ has: page.locator('td:text-is("4,608")') });
  await expect(largest).toHaveCount(4);
  for (const bytes of await largest.locator("td:last-child").allInnerTexts()) {
    await expect(legend).toContainText(bytes);
  }
});
