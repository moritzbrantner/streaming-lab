"use client";

import { ChartLines } from "@moritzbrantner/charts/plain";
import { Table, type TableColumnDef } from "@moritzbrantner/tables/table";
import { Button } from "@moritzbrantner/ui/components/stable/button";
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

import { committedRows, countDifferences, findWorkload } from "../lib/benchmarks";
import { type Quantity, type Row, type Workload, runWorkload, workloads } from "../lib/workloads";
import { Finding, Key } from "./experiment";

const number = new Intl.NumberFormat("en");

const count = (
  id: string,
  header: string,
  accessor: (row: Row) => number,
): TableColumnDef<Row> => ({
  id,
  header,
  accessor,
  align: "end",
  cell: ({ value }) => number.format(Number(value)),
});

export function Benchmarks(props: { title: string; summary: string; source: string }) {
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

/** The result at the largest size, in words. The numbers come from the committed counts. */
function Conclusion({ workload }: { workload: Workload }) {
  const size = workload.size.values.at(-1) ?? 0;
  const at = (variant: string, quantity: string) =>
    committedRows(workload).find((row) => row.variant === variant && row.size === size)?.counts[
      quantity
    ] ?? 0;
  const text = (variant: string, quantity: string) => number.format(at(variant, quantity));
  switch (workload.id) {
    case "mesh": {
      const saved = 1 - at("one-binary-file", "bytes_sent") / at("plain-json", "bytes_sent");
      return (
        <>
          One binary file is the smallest at {number.format(size)} triangles, with{" "}
          <Key>{(saved * 100).toFixed(0)}% fewer bytes</Key> than plain JSON. A file for each region
          costs the most: {text("binary-regions", "bytes_sent")} B, against{" "}
          {text("one-binary-file", "bytes_sent")} B in one file.
        </>
      );
    }
    case "walk":
      return (
        <>
          Generating what the player looks at first, and keeping the queue, wastes{" "}
          <Key>{text("view-retain", "wasted_ms")} ms</Key> of work in {size} moves. Starting over at
          every move wastes {text("distance-restart", "wasted_ms")} ms and finishes fewer than half
          as many chunks.
        </>
      );
    default:
      return (
        <>
          Refining step by step completes the near field, the chunks next to the player, in{" "}
          <Key>
            {text("dependent-refinements", "near_field_moves")} of {size}
          </Key>{" "}
          moves. Full detail at once manages {text("direct", "near_field_moves")} with about the
          same work, but keeps less in memory.
        </>
      );
  }
}

function Results({ workload }: { workload: Workload }) {
  const quantities = [workload.useful, ...workload.induced];
  // In some workloads the useful work is the size itself, which needs no chart or second column.
  const sizeIsUseful = workload.useful.label === workload.size.label;
  const columns: TableColumnDef<Row>[] = [
    {
      id: "variant",
      header: "Variant",
      accessor: (row) => workload.variants.find(({ id }) => id === row.variant)?.label,
      cellClassName: "whitespace-nowrap",
    },
    ...(sizeIsUseful ? [] : [count("size", workload.size.label, (row) => row.size)]),
    ...quantities.map(({ id, label, unit }) =>
      count(id, unit === "ms" ? `${label}, ms` : label, (row) => row.counts[id]),
    ),
  ];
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
      <Finding>
        <Conclusion workload={workload} />
      </Finding>
      <p className="max-w-3xl text-sm text-muted-foreground">{workload.description}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        {(sizeIsUseful ? workload.induced : quantities).map((quantity) => (
          <Surface
            key={`${workload.id}-${quantity.id}`}
            aria-label={quantity.label}
            className="grid content-start gap-4"
          >
            <SurfaceHeader>
              <SurfaceTitle>{quantity.label}</SurfaceTitle>
              {quantity.description ? (
                <SurfaceDescription>{quantity.description}</SurfaceDescription>
              ) : null}
            </SurfaceHeader>
            <SurfaceContent>
              <CountChart workload={workload} quantity={quantity} />
            </SurfaceContent>
          </Surface>
        ))}
      </div>
      <LiveRun key={workload.id} workload={workload} />
      <Table
        ariaLabel="All counts"
        columns={columns}
        density="compact"
        rowKey={(row) => `${row.variant}-${row.size}`}
        rows={committedRows(workload)}
      />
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
      {run ? null : (
        <p className="text-muted-foreground">
          Repeats the counting in your browser and compares it with the numbers below.
        </p>
      )}
    </div>
  );
}

function CountChart({ workload, quantity }: { workload: Workload; quantity: Quantity }) {
  const unit = quantity.unit === "ms" ? " ms" : "";
  return (
    <ChartLines
      ariaLabel={`${quantity.label} by ${workload.size.label.toLowerCase()}. The table below has every value.`}
      formatValue={(value) => number.format(value) + unit}
      series={workload.variants.map(({ id, label }) => ({
        id,
        label,
        points: committedRows(workload)
          .filter((row) => row.variant === id)
          .map((row) => ({ x: row.size, y: row.counts[quantity.id] })),
      }))}
      xLabel={workload.size.label}
    />
  );
}
