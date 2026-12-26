"use client";

import { Badge } from "@moritzbrantner/ui/components/stable/badge";
import { Button } from "@moritzbrantner/ui/components/stable/button";

export type PackageStatus =
  | "queued"
  | "fetching"
  | "verified"
  | "available"
  | "lost"
  | "blocked"
  | "rejected";

const text: Record<PackageStatus, string> = {
  queued: "queued",
  fetching: "verifying",
  verified: "verified",
  available: "usable",
  lost: "lost",
  blocked: "blocked",
  rejected: "rejected",
};
const variant = {
  queued: "outline",
  fetching: "outline",
  verified: "default",
  available: "default",
  lost: "destructive",
  blocked: "secondary",
  rejected: "destructive",
} as const;

export function StatusBadge({ status }: { status: PackageStatus }) {
  return <Badge variant={variant[status]}>{text[status]}</Badge>;
}

export function LoadError({ cause, retry }: { cause: string; retry: string }) {
  return (
    <p role="alert" className="text-sm text-destructive">
      {`The files of this experiment could not be used (${cause}). ${retry}`}
    </p>
  );
}

/** Goes back to an earlier level of detail that has already arrived. */
export function LevelPicker(props: {
  levels: readonly number[];
  shown: number;
  onShow(level: number): void;
}) {
  if (props.levels.length < 2) return null;
  return (
    <div role="group" aria-label="Level shown" className="flex flex-wrap items-center gap-2">
      <span className="text-sm">Compare levels</span>
      {props.levels.map((level) => (
        <Button
          key={level}
          variant={level === props.shown ? "default" : "outline"}
          className="min-h-10 min-w-10"
          aria-label={`Show level ${level}`}
          aria-pressed={level === props.shown}
          onClick={() => props.onShow(level)}
        >
          {level}
        </Button>
      ))}
    </div>
  );
}

export function PackageList(props: {
  label: string;
  items: readonly {
    id: string | number;
    title: string;
    detail: string;
    status: PackageStatus;
    message: string;
  }[];
  error?: string | null;
  empty: string;
}) {
  if (props.error) {
    return <LoadError cause={props.error} retry="Choose “Load again” to retry." />;
  }
  if (props.items.length === 0) {
    return <p className="text-sm text-muted-foreground">{props.empty}</p>;
  }
  return (
    <ol aria-label={props.label} className="grid content-start gap-2">
      {props.items.map((item) => (
        <li key={item.id} data-status={item.status} className="grid gap-0.5 border-b pb-2 text-sm">
          <span className="flex items-center justify-between gap-2">
            <span className="font-medium">{item.title}</span>
            <StatusBadge status={item.status} />
          </span>
          <span className="text-xs break-words text-muted-foreground">{item.detail}</span>
          <span className="text-xs">{item.message}</span>
        </li>
      ))}
    </ol>
  );
}
