"use client";

import { Button } from "@moritzbrantner/ui/components/stable/button";
import { type ReactNode, useEffect, useState } from "react";

import { type Tone, toneClass } from "./experiment";

export type Playback = {
  /** The step shown, from `first` to `last`. */
  at: number;
  first: number;
  last: number;
  playing: boolean;
  show(step: number): void;
  toggle(): void;
};

/**
 * Walks through the steps of a finished simulation. It opens on `start`, by default the last step,
 * so nothing moves until the visitor asks for it. With reduced motion it changes the picture at
 * most twice a second and covers the same time.
 */
export function usePlayback(props: {
  first?: number;
  last: number;
  start?: number;
  stepMs: number;
}): Playback {
  const { first = 1, last, stepMs } = props;
  const [at, setAt] = useState(props.start ?? last);
  const [playing, setPlaying] = useState(false);
  const running = playing && at < last;

  useEffect(() => {
    if (!running) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const steps = calm ? Math.max(1, Math.round(500 / stepMs)) : 1;
    const timer = window.setTimeout(
      () => setAt((step) => Math.min(last, step + steps)),
      steps * stepMs,
    );
    return () => window.clearTimeout(timer);
  }, [running, at, last, stepMs]);

  return {
    at,
    first,
    last,
    playing: running,
    show(step) {
      setPlaying(false);
      setAt(Math.min(last, Math.max(first, step)));
    },
    toggle() {
      if (!running && at >= last) setAt(first);
      setPlaying(!running);
    },
  };
}

/** Play, single steps and, unless another control owns the position, a scrubber. */
export function PlaybackControls(props: {
  playback: Playback;
  /** The position in words, for example "1.2 s". */
  position: string;
  scrubber?: boolean;
}) {
  const { playback, position, scrubber = true } = props;
  const { at, first, last, playing } = playback;
  return (
    <div role="group" aria-label="Playback" className="flex flex-wrap items-center gap-2 text-sm">
      <Button variant="outline" className="min-h-10 w-20" onClick={playback.toggle}>
        {playing ? "Pause" : at >= last ? "Replay" : "Play"}
      </Button>
      <Button
        variant="outline"
        className="min-h-10 min-w-10"
        aria-label="One step back"
        disabled={at <= first}
        onClick={() => playback.show(at - 1)}
      >
        <span aria-hidden="true">−1</span>
      </Button>
      <Button
        variant="outline"
        className="min-h-10 min-w-10"
        aria-label="One step forward"
        disabled={at >= last}
        onClick={() => playback.show(at + 1)}
      >
        <span aria-hidden="true">+1</span>
      </Button>
      {scrubber ? (
        <input
          type="range"
          aria-label="Time shown"
          aria-valuetext={position}
          className="h-10 min-w-24 flex-1 accent-primary max-sm:order-last max-sm:basis-full"
          min={first}
          max={last}
          value={at}
          onChange={(event) => playback.show(Number(event.currentTarget.value))}
        />
      ) : null}
      <span className="min-w-14 text-right font-medium tabular-nums max-sm:ml-auto">
        {position}
      </span>
    </div>
  );
}

/** Sender, buffer and receiver at the step shown. */
export function Pipe(props: {
  sender: { state: string; stopped: boolean };
  receiver: { state: string; stopped: boolean };
  fill: number;
  capacity: number;
  tone: Tone;
  marks?: readonly { value: number; label: string }[];
}) {
  const percent = (value: number) => `${Math.min(100, (value / props.capacity) * 100)}%`;
  const end = (name: string, { state, stopped }: { state: string; stopped: boolean }) => (
    <div
      className={`grid content-center rounded-md border px-2 py-1.5 text-center ${stopped ? "border-dashed text-muted-foreground" : "border-primary"}`}
    >
      <span className="font-medium">{name}</span>
      <span className="text-xs">{state}</span>
    </div>
  );
  return (
    <div className="grid grid-cols-[6rem_minmax(0,1fr)_6rem] gap-2 text-sm">
      {end("Sender", props.sender)}
      <div className="relative h-14 overflow-hidden rounded-md bg-muted">
        <span
          aria-hidden="true"
          className={`absolute inset-y-0 left-0 motion-safe:transition-[width] motion-safe:duration-100 ${toneClass[props.tone]} opacity-60`}
          style={{ width: percent(props.fill) }}
        />
        {props.marks?.map((mark) => (
          <span
            key={mark.label}
            aria-hidden="true"
            className="absolute inset-y-0 border-l border-dashed border-foreground/60"
            style={{ left: percent(mark.value) }}
          />
        ))}
        <span className="absolute inset-0 grid place-items-center text-center font-medium tabular-nums">
          {props.fill.toFixed(1)} of {props.capacity}
        </span>
      </div>
      {end("Receiver", props.receiver)}
    </div>
  );
}

export type PlaybackEvent = { step: number; time: string; text: ReactNode };

/** What changed and when. Each entry moves the picture to its moment. */
export function EventList(props: {
  playback: Playback;
  events: readonly PlaybackEvent[];
  empty: string;
}) {
  const { playback, events } = props;
  if (events.length === 0) return <p className="text-sm text-muted-foreground">{props.empty}</p>;
  const current = events.findLast(({ step }) => step <= playback.at);
  return (
    <section aria-label="Events" className="grid gap-1 text-sm">
      <h2 className="font-medium">What happened when</h2>
      <ol className="grid max-h-[17rem] overflow-y-auto sm:grid-cols-2 sm:gap-x-8">
        {events.map((event) => (
          <li key={event.step} className="border-b">
            <button
              type="button"
              aria-current={event === current ? "step" : undefined}
              className={`flex min-h-10 w-full items-center gap-3 px-1 py-1.5 text-left hover:bg-muted aria-[current=step]:bg-muted ${event.step > playback.at ? "text-muted-foreground" : ""}`}
              onClick={() => playback.show(event.step)}
            >
              <span className="w-10 shrink-0 tabular-nums">{event.time}</span>
              <span>{event.text}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
