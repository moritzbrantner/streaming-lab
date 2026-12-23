"use client";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@moritzbrantner/ui/components/stable/input-group";
import { type KeyboardEvent, useId, useState } from "react";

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

export function NumericControl({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  slider = false,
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
  slider?: boolean;
  disabled?: boolean;
  /** For counts: a fraction reverts instead of reaching the model. */
  integer?: boolean;
  onCommit: (value: number) => void;
}) {
  // `null` means "not editing": the input shows the authoritative value, so external changes
  // (the slider, dependent bounds, resets) are reflected immediately.
  const [draft, setDraft] = useState<string | null>(null);
  const unitId = useId();

  const commitDraft = (text: string) => {
    const resolution = resolveNumericDraft(text, { min, max, integer }, value);
    setDraft(null);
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
    <label className="grid gap-1">
      <span className="flex items-center justify-between gap-3">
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
            aria-describedby={unitId}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onBlur={(event) => {
              if (draft !== null) {
                commitDraft(event.currentTarget.value);
              }
            }}
            onKeyDown={handleKeyDown}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupText id={unitId}>{unit}</InputGroupText>
          </InputGroupAddon>
        </InputGroup>
      </span>
      {slider ? (
        <input
          type="range"
          className="h-6 w-full accent-primary"
          aria-label={`${label} (${unit}, coarse adjustment)`}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          value={value}
          onChange={(event) => {
            setDraft(null);
            onCommit(Number(event.currentTarget.value));
          }}
        />
      ) : null}
    </label>
  );
}
