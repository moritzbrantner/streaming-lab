"use client";

import { PageDescription, PageTitle, Surface, SurfaceContent } from "@moritzbrantner/ui/shell";
import {
  NativeSelect,
  NativeSelectOption,
} from "@moritzbrantner/ui/components/stable/native-select";
import { Switch } from "@moritzbrantner/ui/components/stable/switch";
import { type ReactNode, useId } from "react";

import { type ExperimentId, findExperiment } from "../lib/catalog";
import { basePath } from "../lib/site";
import { ResetButton } from "./resettable";

/** Published files under `public/assets`. */
export const assetUrl = (path: string) => `${basePath}/assets/${path}`;

export function Experiment(props: {
  id: ExperimentId;
  controls?: ReactNode;
  /** Whether the controls are settings that can be put back. */
  resettable?: boolean;
  /** What the current settings lead to, in one or two sentences. Put the main number in `Key`. */
  finding?: ReactNode;
  children: ReactNode;
  note: ReactNode;
}) {
  const { resettable = props.controls !== undefined } = props;
  const info = findExperiment(props.id);
  return (
    <article className="grid gap-4">
      <header className="grid gap-1">
        <PageTitle>{info?.title}</PageTitle>
        <PageDescription>{info?.summary}</PageDescription>
      </header>
      <div
        className={
          props.controls ? "grid items-start gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]" : "grid"
        }
      >
        {props.controls ? (
          <Surface aria-label="Controls">
            <SurfaceContent className="grid gap-4">
              {props.controls}
              {resettable ? <ResetButton /> : null}
            </SurfaceContent>
          </Surface>
        ) : null}
        <Surface aria-label="Result" className="order-first min-w-0 lg:order-none">
          <SurfaceContent className="grid grid-cols-[minmax(0,1fr)] gap-5">
            {props.finding ? <Finding>{props.finding}</Finding> : null}
            {props.children}
          </SurfaceContent>
        </Surface>
      </div>
      <p className="max-w-3xl text-sm leading-6 text-muted-foreground">{props.note}</p>
    </article>
  );
}

export function Finding({ children }: { children: ReactNode }) {
  return (
    <p data-finding="" className="max-w-3xl leading-7">
      {children}
    </p>
  );
}

/** The one number in a finding that matters most. */
export function Key({ children }: { children: ReactNode }) {
  return (
    <strong className="text-xl font-semibold whitespace-nowrap text-primary tabular-nums">
      {children}
    </strong>
  );
}

export function Readings({ items }: { items: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-3 border-b py-1">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-right font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SelectControl<Value extends string>(props: {
  label: string;
  value: Value;
  options: Record<Value, string>;
  /** What the chosen option means. */
  hint?: ReactNode;
  onChange(value: Value): void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label className="grid gap-1 text-sm">
        {props.label}
        <NativeSelect
          className="w-full"
          value={props.value}
          aria-describedby={props.hint ? id : undefined}
          onChange={(event) => props.onChange(event.currentTarget.value as Value)}
        >
          {(Object.entries(props.options) as [Value, string][]).map(([value, label]) => (
            <NativeSelectOption key={value} value={value}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </label>
      {props.hint ? (
        <p id={id} className="text-xs text-muted-foreground">
          {props.hint}
        </p>
      ) : null}
    </div>
  );
}

export function SwitchControl(props: {
  label: string;
  checked: boolean;
  onChange(checked: boolean): void;
}) {
  const id = useId();
  return (
    <div className="flex min-h-10 items-center justify-between gap-3 text-sm">
      <label htmlFor={id} className="flex flex-1 items-center self-stretch">
        {props.label}
      </label>
      <Switch id={id} checked={props.checked} onCheckedChange={props.onChange} />
    </div>
  );
}

export type Tone = "primary" | "warning" | "destructive" | "success" | "muted";
export const toneClass: Record<Tone, string> = {
  primary: "bg-primary",
  warning: "bg-warning",
  destructive: "bg-destructive",
  success: "bg-success",
  muted: "bg-muted-foreground/40",
};

export function Legend({ items }: { items: readonly (readonly [Tone, string])[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map(([tone, label]) => (
        <li key={label} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={`size-2.5 rounded-sm ${toneClass[tone]}`} />
          {label}
        </li>
      ))}
    </ul>
  );
}

/** Values over time as columns, with optional limits drawn across them. */
export function ColumnChart(props: {
  label: string;
  max: number;
  maxLabel: string;
  start: string;
  end: string;
  columns: readonly { value: number; title: string; tone?: Tone }[];
  limits?: readonly { value: number; label: string }[];
  /** Number of the column that belongs to the moment shown elsewhere. Later ones are dimmed. */
  current?: number;
}) {
  const { current = props.columns.length } = props;
  const height = (value: number) => `${Math.min(100, (value / props.max) * 100)}%`;
  return (
    <figure className="grid gap-1 text-xs text-muted-foreground">
      <figcaption className="flex justify-between gap-3">
        <span>{props.label}</span>
        <span className="tabular-nums">{props.maxLabel}</span>
      </figcaption>
      <div
        role="img"
        aria-label={props.label}
        className="relative flex h-52 items-end gap-0.5 border-y border-border"
      >
        {props.columns.map((column, index) => (
          <div key={index} title={column.title} className="flex h-full flex-1 items-end">
            <span
              className={`w-full rounded-t-xs ${toneClass[column.tone ?? "primary"]} ${index < current ? "" : "opacity-25"} ${index === current - 1 && current < props.columns.length ? "outline-2 outline-foreground" : ""}`}
              style={{ height: height(column.value) }}
            />
          </div>
        ))}
        {props.limits?.map((limit) => (
          <span
            key={limit.label}
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-foreground/60"
            style={{ bottom: height(limit.value) }}
          >
            <span className="absolute right-0 bottom-0 bg-card px-1 text-foreground">
              {limit.label}
            </span>
          </span>
        ))}
      </div>
      <div className="flex justify-between tabular-nums">
        <span>{props.start}</span>
        <span>{props.end}</span>
      </div>
    </figure>
  );
}

/** One horizontal bar whose length is comparable with its siblings. */
export function Bar({ value, max, tone = "primary" }: { value: number; max: number; tone?: Tone }) {
  return (
    <span aria-hidden="true" className="block h-2 overflow-hidden rounded-full bg-muted">
      <span
        className={`block h-full rounded-full ${toneClass[tone]}`}
        style={{ width: `${Math.min(100, (value / max) * 100)}%` }}
      />
    </span>
  );
}
