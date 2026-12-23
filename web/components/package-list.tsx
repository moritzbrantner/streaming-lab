"use client";

import { Badge } from "@moritzbrantner/ui/components/stable/badge";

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
    return (
      <p role="alert" className="text-sm text-destructive">
        {props.error}
      </p>
    );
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
