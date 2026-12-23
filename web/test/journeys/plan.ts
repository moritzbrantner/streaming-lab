import { initialTransition, transition } from "xstate";

import { type Event, type State, addressOf, events, machine } from "./model";

export const nameOf = (event: Event) => Object.values(event).join(" ").toLowerCase();
const pair = (state: State, event: Event) => `${addressOf(state)} | ${nameOf(event)}`;
export const start: State = initialTransition(machine)[0];
export const after = (state: State, event: Event): State => transition(machine, state, event)[0];
const key = (state: State) => JSON.stringify(state.context);

const known = new Map<string, { event: Event; next: State }[]>();
function moves(state: State) {
  let found = known.get(key(state));
  if (!found) {
    found = events
      .filter((event) => state.can(event))
      .map((event) => ({ event, next: after(state, event) }));
    known.set(key(state), found);
  }
  return found;
}

function routeToNew(from: State, covered: Set<string>): Event[] | undefined {
  const queue: { state: State; route: Event[] }[] = [{ state: from, route: [] }];
  const visited = new Set([key(from)]);
  for (const { state, route } of queue) {
    for (const { event, next } of moves(state)) {
      if (!covered.has(pair(state, event))) return [...route, event];
      if (visited.has(key(next))) continue;
      visited.add(key(next));
      queue.push({ state: next, route: [...route, event] });
    }
  }
  return undefined;
}

/** Journeys that together do everything possible at every address at least once. */
export function planJourneys(length = 30): { journeys: Event[][]; pairs: Set<string> } {
  const pairs = new Set<string>();
  const journeys: Event[][] = [];
  for (;;) {
    let state = start;
    const journey: Event[] = [];
    while (journey.length < length) {
      const route = routeToNew(state, pairs);
      if (!route) break;
      for (const event of route) {
        pairs.add(pair(state, event));
        state = after(state, event);
        journey.push(event);
      }
    }
    if (journey.length === 0) return { journeys, pairs };
    journeys.push(journey);
  }
}
