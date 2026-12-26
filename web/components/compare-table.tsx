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

/** A table with too many columns for a phone. There, each row becomes a block that names every value. */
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
      data-region={entry.region}
      data-state={entry.selected ? "selected" : undefined}
    >
      <TableHead scope="row" className="max-md:text-base">
        {entry.name}
      </TableHead>
      {entry.cells.map((cell, index) => (
        <TableCell key={headers[index]} data-label={headers[index]}>
          {cell}
        </TableCell>
      ))}
    </TableRow>
  );
  return (
    <Table stackOnNarrow className="tabular-nums">
      <TableHeader>
        <TableRow>
          <TableHead>{nameHeader}</TableHead>
          {headers.map((header) => (
            <TableHead key={header}>{header}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>{props.rows.map(row)}</TableBody>
      {props.footer ? <TableFooter>{row(props.footer)}</TableFooter> : null}
    </Table>
  );
}
