"use client";

import { Button } from "@moritzbrantner/ui/components/stable/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
import {
  PageDescription,
  PageTitle,
  Surface,
  SurfaceContent,
  SurfaceDescription,
  SurfaceHeader,
  SurfaceTitle,
} from "@moritzbrantner/ui/shell";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import {
  committedRows,
  countDifferences,
  findWorkload,
  niceMaximum,
  spreadLabels,
} from "../lib/costs";
import { type Quantity, type Workload, runWorkload, workloads } from "../lib/workloads";

const number = new Intl.NumberFormat("en");
/** For the chart. The table has the exact values. */
const short = new Intl.NumberFormat("en", { notation: "compact", maximumSignificantDigits: 3 });

export function Costs(props: { title: string; summary: string; source: string }) {
  return (
    <article className="grid gap-4">
      <header className="grid gap-1">
        <PageTitle>{props.title}</PageTitle>
        <PageDescription>{props.summary}</PageDescription>
      </header>
      <Suspense fallback={<Results workload={workloads[0]} />}>
        <LinkedResults />
      </Suspense>
      <p className="max-w-3xl text-sm text-muted-foreground">
        These are exact counts, not timings, and every change to the code must reproduce them.{" "}
        <a className="underline underline-offset-4" href={props.source}>
          Read the workloads
        </a>
      </p>
    </article>
  );
}

/** The address holds the chosen workload. */
function LinkedResults() {
  return <Results workload={findWorkload(useSearchParams().get("workload"))} />;
}

function show(workload: Workload) {
  const query = workload === workloads[0] ? "" : `?workload=${workload.id}`;
  if (query === window.location.search) return;
  window.history.pushState(null, "", window.location.pathname + query);
}

function Results({ workload }: { workload: Workload }) {
  const rows = committedRows(workload);
  const quantities = [workload.useful, ...workload.induced];
  // In some workloads the useful work is the size itself, which needs no chart or second column.
  const sizeIsUseful = workload.useful.label === workload.size.label;
  return (
    <>
      <div role="group" aria-label="Workload" className="flex flex-wrap gap-2">
        {workloads.map((entry) => (
          <Button
            key={entry.id}
            size="sm"
            variant={entry === workload ? "default" : "outline"}
            aria-pressed={entry === workload}
            onClick={() => show(entry)}
          >
            {entry.label}
          </Button>
        ))}
      </div>
      <p className="max-w-3xl">{workload.description}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        {(sizeIsUseful ? workload.induced : quantities).map((quantity) => (
          <Surface key={`${workload.id}-${quantity.id}`} aria-label={quantity.label}>
            <SurfaceHeader>
              <SurfaceTitle>{quantity.label}</SurfaceTitle>
              {quantity.description ? (
                <SurfaceDescription>{quantity.description}</SurfaceDescription>
              ) : null}
            </SurfaceHeader>
            <SurfaceContent>
              <CostChart workload={workload} quantity={quantity} />
            </SurfaceContent>
          </Surface>
        ))}
      </div>
      <LiveRun key={workload.id} workload={workload} />
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Variant</TableHead>
              {sizeIsUseful ? null : (
                <TableHead className="text-right">{workload.size.label}</TableHead>
              )}
              {quantities.map(({ id, label, unit }) => (
                <TableHead key={id} className="text-right">
                  {label}
                  {unit === "ms" ? ", ms" : ""}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={`${row.variant}-${row.size}`} className="tabular-nums">
                <TableCell>
                  {workload.variants.find(({ id }) => id === row.variant)?.label}
                </TableCell>
                {sizeIsUseful ? null : (
                  <TableCell className="text-right">{number.format(row.size)}</TableCell>
                )}
                {quantities.map(({ id }) => (
                  <TableCell key={id} className="text-right">
                    {number.format(row.counts[id])}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

type Run = { counts: number; different: number; milliseconds: number; device: string };

function describeDevice() {
  const agent = navigator.userAgent;
  const browser = /(Firefox|Edg|OPR|Chrome|Version)\/(\d+)/;
  const names: Record<string, string> = { Edg: "Edge", OPR: "Opera", Version: "Safari" };
  const [, name = "this browser", version = ""] =
    agent.match(/(Edg|OPR)\/(\d+)/) ?? agent.match(browser) ?? [];
  const system = agent.match(/Android|iPhone|iPad|Windows|Mac OS X|Linux/)?.[0];
  return `${names[name] ?? name} ${version}${system ? ` on ${system}` : ""}, ${navigator.hardwareConcurrency} processor threads`;
}

/** Counts the workload again on the visitor's device. The time is information, never a result. */
function LiveRun({ workload }: { workload: Workload }) {
  const [run, setRun] = useState<Run>();
  const start = () => {
    const before = performance.now();
    const rows = runWorkload(workload);
    const milliseconds = performance.now() - before;
    setRun({ ...countDifferences(workload, rows), milliseconds, device: describeDevice() });
  };
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <Button size="sm" variant="outline" onClick={start}>
        Count again here
      </Button>
      <p role="status" className="tabular-nums">
        {run
          ? `${
              run.different === 0
                ? `All ${run.counts} counts match.`
                : `${run.different} of ${run.counts} counts differ.`
            } Measured time ${run.milliseconds.toFixed(0)} ms in ${run.device}.`
          : null}
      </p>
    </div>
  );
}

const plot = { width: 560, height: 260, left: 64, right: 76, top: 12, bottom: 34 };

function CostChart({ workload, quantity }: { workload: Workload; quantity: Quantity }) {
  const [active, setActive] = useState<number>();
  const rows = committedRows(workload);
  const sizes = workload.size.values;
  const largest = sizes.at(-1)!;
  const maximum = niceMaximum(Math.max(...rows.map((row) => row.counts[quantity.id])));
  const x = (size: number) => plot.left + (size / largest) * (plot.width - plot.left - plot.right);
  const y = (value: number) =>
    plot.height - plot.bottom - (value / maximum) * (plot.height - plot.top - plot.bottom);
  const series = workload.variants.map((variant, index) => ({
    ...variant,
    color: `var(--series-${index + 1})`,
    points: rows
      .filter((row) => row.variant === variant.id)
      .map((row) => ({ size: row.size, value: row.counts[quantity.id] })),
  }));
  const labels = spreadLabels(
    series.map(({ points }) => y(points.at(-1)!.value)),
    18,
  );
  const nearest = (clientX: number, box: DOMRect) => {
    const position = ((clientX - box.left) / box.width) * plot.width;
    return sizes.reduce((best, size) =>
      Math.abs(x(size) - position) < Math.abs(x(best) - position) ? size : best,
    );
  };
  const unit = quantity.unit === "ms" ? " ms" : "";

  return (
    <figure className="grid gap-2">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-hidden="true">
        {series.map(({ id, label, color }) => (
          <li key={id} className="flex items-center gap-2">
            <span className="size-2.5 rounded-full" style={{ background: color }} />
            {label}
          </li>
        ))}
      </ul>
      <svg
        role="img"
        aria-label={`${quantity.label} by ${workload.size.label.toLowerCase()}. The table below has every value.`}
        viewBox={`0 0 ${plot.width} ${plot.height}`}
        className="w-full"
        onPointerMove={(event) =>
          setActive(nearest(event.clientX, event.currentTarget.getBoundingClientRect()))
        }
        onPointerLeave={() => setActive(undefined)}
      >
        {[0, 0.5, 1].map((share) => (
          <g key={share}>
            <line
              x1={plot.left}
              x2={plot.width - plot.right}
              y1={y(share * maximum)}
              y2={y(share * maximum)}
              className="stroke-border"
            />
            <text
              x={plot.left - 8}
              y={y(share * maximum) + 4}
              textAnchor="end"
              className="fill-muted-foreground text-xs max-sm:text-lg"
            >
              {short.format(share * maximum)}
            </text>
          </g>
        ))}
        {sizes.slice(-3).map((size) => (
          <text
            key={size}
            x={x(size)}
            y={plot.height - 14}
            textAnchor="middle"
            className="fill-muted-foreground text-xs max-sm:text-lg"
          >
            {number.format(size)}
          </text>
        ))}
        {active === undefined ? null : (
          <line
            x1={x(active)}
            x2={x(active)}
            y1={plot.top}
            y2={plot.height - plot.bottom}
            className="stroke-muted-foreground"
          />
        )}
        {series.map(({ id, color, points }, index) => (
          <g key={id}>
            <polyline
              points={points.map(({ size, value }) => `${x(size)},${y(value)}`).join(" ")}
              fill="none"
              stroke={color}
              strokeWidth={2}
              strokeLinejoin="round"
            />
            {points.map(({ size, value }) => (
              <circle
                key={size}
                cx={x(size)}
                cy={y(value)}
                r={4}
                fill={color}
                className="stroke-card"
                strokeWidth={2}
              />
            ))}
            <text
              x={x(largest) + 10}
              y={labels[index] + 4}
              className="fill-foreground text-xs max-sm:text-lg"
            >
              {short.format(points.at(-1)!.value)}
            </text>
          </g>
        ))}
      </svg>
      <figcaption className="min-h-5 text-sm text-muted-foreground tabular-nums">
        {active === undefined
          ? workload.size.label
          : `${number.format(active)} ${workload.size.label.toLowerCase()}: ${series
              .map(
                ({ label, points }) =>
                  `${label} ${number.format(points.find(({ size }) => size === active)!.value)}${unit}`,
              )
              .join(", ")}`}
      </figcaption>
    </figure>
  );
}
