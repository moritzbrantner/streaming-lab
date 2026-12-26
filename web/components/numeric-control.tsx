"use client";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@moritzbrantner/ui/components/stable/input-group";
import { type KeyboardEvent, type ReactNode, useId, useState } from "react";

export type NumericBounds = { min: number; max: number; integer?: boolean };

export type NumericDraftResolution =
  | { status: "commit"; value: number }
  | { status: "revert"; value: number; reason: "empty" | "invalid" | "out-of-range" };

// One draft policy for every experiment parameter: an exact, finite, in-range number commits as
// typed (no step quantization); anything else reverts to the current value instead of being coerced.
export function resolveNumericDraft(
  draft: string,
  { min, max, integer = false }: NumericBounds,
  current: number,
): NumericDraftResolution {
  const trimmed = draft.trim();
  if (trimmed === "") {
    return { status: "revert", value: current, reason: "empty" };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || (integer && !Number.isInteger(parsed))) {
    return { status: "revert", value: current, reason: "invalid" };
  }
  if (parsed < min || parsed > max) {
    return { status: "revert", value: current, reason: "out-of-range" };
  }
  return { status: "commit", value: parsed };
}

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 3 });

export function NumericControl({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  hint,
  slider = false,
  doubling = false,
  disabled = false,
  integer = false,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  /** What the value means, below the field. */
  hint?: ReactNode;
  slider?: boolean;
  /** The slider doubles the value over equal distances, with four stops for each doubling. */
  doubling?: boolean;
  disabled?: boolean;
  /** For counts: a fraction reverts instead of reaching the model. */
  integer?: boolean;
  onCommit: (value: number) => void;
}) {
  // `null` means "not editing": the input shows the authoritative value, so external changes
  // (the slider, dependent bounds, resets) are reflected immediately.
  const [draft, setDraft] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const id = useId();
  const range = `${number.format(min)} to ${number.format(max)}`;

  const commitDraft = (text: string) => {
    const resolution = resolveNumericDraft(text, { min, max, integer }, value);
    setDraft(null);
    setRefused(resolution.status === "revert" && resolution.reason !== "empty");
    if (resolution.status === "commit" && resolution.value !== value) {
      onCommit(resolution.value);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitDraft(event.currentTarget.value);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setDraft(null);
    }
  };

  return (
    <div className="grid gap-1">
      <label className="flex items-center justify-between gap-3">
        <span className="text-sm">{label}</span>
        <InputGroup className="w-36 shrink-0">
          <InputGroupInput
            type="number"
            inputMode="decimal"
            className="text-right tabular-nums"
            min={min}
            max={max}
            step="any"
            disabled={disabled}
            value={draft ?? String(value)}
            aria-describedby={hint ? `${id}-unit ${id}-hint` : `${id}-unit`}
            onChange={(event) => {
              setRefused(false);
              setDraft(event.currentTarget.value);
            }}
            onBlur={(event) => {
              if (draft !== null) {
                commitDraft(event.currentTarget.value);
              }
            }}
            onKeyDown={handleKeyDown}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupText id={`${id}-unit`}>{unit}</InputGroupText>
          </InputGroupAddon>
        </InputGroup>
      </label>
      {refused ? (
        <p role="alert" className="text-xs text-destructive">
          {`Enter a ${integer ? "whole number" : "number"} from ${range}. Kept ${number.format(value)}.`}
        </p>
      ) : null}
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {slider ? (
        <div>
          <input
            type="range"
            className="block h-6 w-full accent-primary pointer-coarse:h-10"
            aria-label={`${label} (${unit}, coarse adjustment)`}
            aria-valuetext={`${number.format(value)} ${unit}`}
            min={doubling ? Math.log2(min) : min}
            max={doubling ? Math.log2(max) : max}
            step={doubling ? 0.25 : step}
            disabled={disabled}
            value={doubling ? Math.log2(value) : value}
            onChange={(event) => {
              setDraft(null);
              setRefused(false);
              const position = Number(event.currentTarget.value);
              onCommit(doubling ? Math.round(2 ** position) : position);
            }}
          />
          <div
            aria-hidden="true"
            className="flex justify-between text-xs text-muted-foreground tabular-nums"
          >
            <span>{number.format(min)}</span>
            <span>{number.format(max)}</span>
          </div>
        </div>
      ) : (
        <p className="text-right text-xs text-muted-foreground tabular-nums">{range}</p>
      )}
    </div>
  );
}
