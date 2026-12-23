import { expect, test } from "bun:test";

import { addresses, events } from "../journeys/model";
import { nameOf, planJourneys } from "../journeys/plan";

test("the journeys reach every address and use every action", () => {
  const { journeys, pairs } = planJourneys();
  const covered = [...pairs].map((pair) => pair.split(" | "));
  console.log(`${journeys.length} journeys, ${journeys.flat().length} steps, ${pairs.size} pairs`);
  expect(new Set(covered.map(([address]) => address))).toEqual(new Set(Object.keys(addresses)));
  expect(new Set(covered.map(([, action]) => action))).toEqual(new Set(events.map(nameOf)));
  expect(journeys.length).toBeLessThanOrEqual(14);
});
