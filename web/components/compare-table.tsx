"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
import type { ReactNode } from "react";

export type CompareRow = {
  id: string;
  name: ReactNode;
  cells: readonly ReactNode[];
  selected?: boolean;
  /** Marks the row of a mesh region. */
  region?: string;
};

const rowClass =
  "max-md:grid max-md:grid-cols-2 max-md:gap-x-4 max-md:gap-y-2 max-md:border-b max-md:py-3";
const nameClass = "max-md:col-span-2 max-md:h-auto max-md:px-2 max-md:text-base";
const cellClass =
  "max-md:px-2 max-md:py-0 max-md:whitespace-normal max-md:before:block max-md:before:text-xs max-md:before:text-muted-foreground max-md:before:content-[attr(data-label)]";

/**
 * A table with too many columns for a phone. There, each row becomes a block that names every
 * value. The roles are written out because the changed display would otherwise drop them.
 */
export function CompareTable(props: {
  /** Header of the row names, then one header for each cell. */
  headers: readonly [string, ...string[]];
  rows: readonly CompareRow[];
  /** Sums below the rows, for the first columns. */
  footer?: CompareRow;
}) {
  const [nameHeader, ...headers] = props.headers;
  const row = (entry: CompareRow) => (
    <TableRow
      key={entry.id}
      role="row"
      data-region={entry.region}
      data-state={entry.selected ? "selected" : undefined}
      className={rowClass}
    >
      <TableHead scope="row" role="rowheader" className={nameClass}>
        {entry.name}
      </TableHead>
      {entry.cells.map((cell, index) => (
        <TableCell
          key={headers[index]}
          role="cell"
          data-label={headers[index]}
          className={cellClass}
        >
          {cell}
        </TableCell>
      ))}
    </TableRow>
  );
  return (
    <Table role="table" className="tabular-nums max-md:block">
      <TableHeader role="rowgroup" className="max-md:sr-only">
        <TableRow role="row">
          <TableHead role="columnheader">{nameHeader}</TableHead>
          {headers.map((header) => (
            <TableHead key={header} role="columnheader">
              {header}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody role="rowgroup" className="max-md:block">
        {props.rows.map(row)}
      </TableBody>
      {props.footer ? (
        <TableFooter role="rowgroup" className="max-md:block">
          {row(props.footer)}
        </TableFooter>
      ) : null}
    </Table>
  );
}
