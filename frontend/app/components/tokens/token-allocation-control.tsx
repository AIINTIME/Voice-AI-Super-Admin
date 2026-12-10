"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { MAX_PROVIDER_TOKENS, TOKEN_STEP, isUnlimited } from "@/app/mockup-data/tokens";

const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));

const stepperClass =
  "flex flex-1 items-center justify-center text-ink/70 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-violet-500 enabled:hover:bg-accent-violet-50 enabled:hover:text-accent-violet-700 disabled:cursor-not-allowed";

/** Allocation number with up and down arrows. Stays read-only until this provider's edit button (TokenEditButton) is enabled. */
export function TokenAllocationControl({
  provider,
  value,
  onChange,
  editing,
  disabled,
  unit,
  max = MAX_PROVIDER_TOKENS,
  step: stepSize = TOKEN_STEP,
}: {
  provider: string;
  value: number;
  onChange: (value: number) => void;
  editing: boolean;
  disabled: boolean;
  /** The word after the number. LLM tokens when left out; minutes or credits for STT and TTS. */
  unit?: string;
  /** The highest allocation, and the amount one arrow click moves. Default to the LLM token values. */
  max?: number;
  step?: number;
}) {
  const t = useT();
  const [typed, setTyped] = useState<string | null>(null);
  const unlimited = isUnlimited(value);
  // On pay as you go there is no number to change, so the field and arrows stay off.
  const canEdit = editing && !disabled && !unlimited;
  const label = `${provider}: ${t("superAdmin.tokens.allocation", "Monthly allocation")}`;
  const parsed = typed === null || typed.trim() === "" ? null : Number(typed);
  const invalid = parsed !== null && (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 0 || parsed > max);
  const atMax = value >= max;
  const atMin = value <= 0;

  // Move to the next multiple of the step, so an odd typed value lands on a clean number.
  const step = (direction: 1 | -1) => {
    if (!canEdit) return;
    setTyped(null);
    const next = direction === 1 ? (Math.floor(value / stepSize) + 1) * stepSize : (Math.ceil(value / stepSize) - 1) * stepSize;
    onChange(clamp(next, max));
  };

  return (
    <div
      className={cn(
        "flex h-10 max-sm:h-[60px] [@media(pointer:coarse)]:h-[60px] sm:[@media(pointer:coarse)]:h-[52px] items-stretch overflow-hidden rounded-xl border shadow-[0_4px_14px_rgba(41,123,85,0.08)] transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]",
        unlimited ? "border-accent-violet-500/30 bg-accent-violet-50" : canEdit ? "border-accent-violet-500/45 bg-white" : "border-ink/10 bg-white"
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5 px-2.5 sm:gap-2 sm:px-3.5">
        <input
          type={unlimited ? "text" : "number"}
          inputMode="numeric"
          min={0}
          max={max}
          step={1}
          value={unlimited ? "∞" : (typed ?? value)}
          disabled={!canEdit}
          aria-label={label}
          aria-invalid={invalid || undefined}
          onChange={(event) => {
            if (!canEdit) return;
            const raw = event.target.value;
            setTyped(raw);
            const next = Number(raw);
            if (raw.trim() !== "" && Number.isSafeInteger(next) && next >= 0 && next <= max) onChange(next);
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            step(event.key === "ArrowUp" ? 1 : -1);
          }}
          onBlur={() => {
            if (canEdit && parsed !== null && Number.isFinite(parsed)) onChange(clamp(Math.round(parsed), max));
            setTyped(null);
          }}
          className={cn(
            "w-full min-w-0 bg-transparent text-right font-semibold tabular-nums outline-none [appearance:textfield] disabled:cursor-default enabled:text-ink [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
            unlimited ? "text-[20px] leading-none text-accent-violet-700" : "text-[15px] text-ink/80"
          )}
        />
        <span className="text-[12px] text-ink-muted max-[379px]:hidden">{unit ?? t("superAdmin.tokens.unit", "tokens")}</span>
      </div>
      {/* Keyboard users step with ArrowUp and ArrowDown on the number, so the buttons stay out of the tab order. */}
      <div className="flex w-9 shrink-0 flex-col max-sm:w-10 divide-y divide-ink/10 border-l border-ink/10">
        <button
          type="button"
          tabIndex={-1}
          disabled={!canEdit || atMax}
          aria-label={`${provider}: ${t("superAdmin.tokens.increase", "Increase allocation")}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => step(1)}
          className={cn(stepperClass, canEdit && atMax && "opacity-35")}
        >
          <ChevronUp size={16} strokeWidth={2.2} aria-hidden="true" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          disabled={!canEdit || atMin}
          aria-label={`${provider}: ${t("superAdmin.tokens.decrease", "Decrease allocation")}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => step(-1)}
          className={cn(stepperClass, canEdit && atMin && "opacity-35")}
        >
          <ChevronDown size={16} strokeWidth={2.2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
