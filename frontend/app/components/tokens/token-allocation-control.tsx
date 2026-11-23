"use client";

import { useState } from "react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { MAX_PROVIDER_TOKENS } from "@/app/mockup-data/tokens";

/** Allocation controls stay read-only until this provider's edit button (TokenEditButton) is enabled. */
export function TokenAllocationControl({
  provider,
  value,
  onChange,
  editing,
  disabled,
  formatNumber,
}: {
  provider: string;
  value: number;
  onChange: (value: number) => void;
  editing: boolean;
  disabled: boolean;
  formatNumber: (value: number) => string;
}) {
  const t = useT();
  const [typed, setTyped] = useState<string | null>(null);
  const canEdit = editing && !disabled;
  const label = `${provider}: ${t("superAdmin.tokens.allocation", "Monthly allocation")}`;
  const parsed = typed === null || typed.trim() === "" ? null : Number(typed);
  const invalid = parsed !== null && (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 0 || parsed > MAX_PROVIDER_TOKENS);
  const percent = (value / MAX_PROVIDER_TOKENS) * 100;

  return (
    <div className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[12.5px] font-medium text-ink-muted">{t("superAdmin.tokens.allocation", "Monthly allocation")}</span>
        <div className="glass-pill flex h-10 w-[158px] shrink-0 items-center gap-2 rounded-xl px-3 focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]">
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_PROVIDER_TOKENS}
            step={1}
            value={typed ?? value}
            disabled={!canEdit}
            aria-label={label}
            aria-invalid={invalid || undefined}
            onChange={(event) => {
              if (!canEdit) return;
              const raw = event.target.value;
              setTyped(raw);
              const next = Number(raw);
              if (raw.trim() !== "" && Number.isSafeInteger(next) && next >= 0 && next <= MAX_PROVIDER_TOKENS) onChange(next);
            }}
            onBlur={() => {
              if (canEdit && parsed !== null && Number.isFinite(parsed)) onChange(Math.max(0, Math.min(MAX_PROVIDER_TOKENS, Math.round(parsed))));
              setTyped(null);
            }}
            className="w-full min-w-0 bg-transparent text-right text-[14px] font-semibold tabular-nums text-ink outline-none disabled:cursor-not-allowed disabled:opacity-50"
          />
          <span className="text-[11px] text-ink-muted">{t("superAdmin.tokens.unit", "tokens")}</span>
        </div>
      </div>
      <input
        type="range"
        min={0}
        max={MAX_PROVIDER_TOKENS}
        step={1}
        value={value}
        disabled={!canEdit}
        aria-label={label}
        aria-valuetext={`${formatNumber(value)} ${t("superAdmin.tokens.unit", "tokens")}`}
        onChange={(event) => {
          if (!canEdit) return;
          setTyped(null);
          onChange(Number(event.target.value));
        }}
        style={{ background: `linear-gradient(to right, #297b55 ${percent}%, #d8eadf ${percent}%)` }}
        className="block h-2 w-full cursor-pointer appearance-none rounded-full accent-[#297b55] disabled:cursor-not-allowed disabled:opacity-40 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-[3px] [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-[#297b55] [&::-webkit-slider-thumb]:shadow-[0_2px_7px_rgba(19,43,32,0.25)] [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-[3px] [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-[#297b55]"
      />
      <div className="mt-2 flex justify-between text-[10.5px] tabular-nums text-ink-muted">
        <span>{formatNumber(0)}</span>
        <span>{formatNumber(MAX_PROVIDER_TOKENS)}</span>
      </div>
    </div>
  );
}
