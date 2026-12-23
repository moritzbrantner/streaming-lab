import { type Page, expect, test } from "@playwright/test";

import { type Event, type State, addressOf, addresses, experiments } from "../journeys/model";
import { after, nameOf, planJourneys, start } from "../journeys/plan";

const { journeys } = planJourneys();

async function act(page: Page, event: Event, state: State) {
  switch (event.type) {
    case "TOPIC":
      return page.getByRole("banner").getByRole("link", { name: event.link, exact: true }).click();
    case "PAGE":
      return page
        .getByRole("navigation", { name: addresses[addressOf(state)]!.topic, exact: true })
        .getByRole("link", { name: event.link, exact: true })
        .click();
    case "WORKLOAD":
      return page.getByRole("button", { name: event.button, exact: true }).click();
    case "CHANGE": {
      const { field, value } = experiments[addressOf(state)]!;
      const input = page.getByRole("spinbutton", { name: field });
      await input.fill(value);
      return input.press("Enter");
    }
    case "COUNT AGAIN":
      return page.getByRole("button", { name: "Count again here" }).click();
    case "BACK":
      return page.goBack();
    case "FORWARD":
      return page.goForward();
    case "RELOAD":
      return page.reload();
  }
}

async function expectState(page: Page, state: State) {
  const address = addressOf(state);
  const shown = addresses[address]!;
  const { changed } = state.context;
  await expect(page).toHaveURL((url) => url.pathname + url.search === `/streaming-lab${address}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(shown.heading);
  await expect(page.getByRole("banner").locator('[aria-current="page"]')).toHaveText(shown.topic);
  if (shown.link) {
    const siblings = page.getByRole("navigation", { name: shown.topic, exact: true });
    await expect(siblings.locator('[aria-current="page"]')).toHaveText(shown.link);
  }
  if (shown.workload) {
    await expect(page.getByRole("main").locator('[aria-pressed="true"]')).toHaveText(
      shown.workload,
    );
    await expect(page.getByRole("status")).toHaveText(changed ? /^All \d+ counts match\./ : "");
  }
  const experiment = experiments[address];
  if (experiment) {
    const [name, values] = experiment.reading.split(": ") as [string, string];
    const [before, afterwards] = values.split(" to ") as [string, string];
    const reading = page
      .locator("dl > div")
      .filter({ has: page.getByText(name, { exact: true }) })
      .locator("dd");
    if (changed) await expect(reading).toHaveText(afterwards);
    else if (before === "more") await expect(reading).not.toHaveText(afterwards);
    else await expect(reading).toHaveText(before);
  }
}

test.describe.configure({ mode: "parallel" });

for (const [index, journey] of journeys.entries()) {
  test(`journey ${index + 1} of ${journeys.length}`, async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.goto("./");
    await page.waitForFunction(() =>
      Object.keys(document.querySelector("main") ?? {}).some((key) => key.startsWith("__react")),
    );
    let state = start;
    await expectState(page, state);
    for (const event of journey) {
      await test.step(nameOf(event), async () => {
        await act(page, event, state);
        state = after(state, event);
        await expectState(page, state);
      });
    }
    expect(problems).toEqual([]);
  });
}

test("a broken link to the benchmarks shows the first workload", async ({ page }) => {
  await page.goto("benchmarks/?workload=nope");
  await expect(page.locator('main [aria-pressed="true"]')).toHaveText("Mesh formats");
});
