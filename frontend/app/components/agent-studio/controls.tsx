"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Search } from "lucide-react";
import { cn } from "@/app/common/lib/utils";

/** An on/off switch. Reads as a switch to screen readers; the whole control is the button. */
export function ToggleSwitch({
  checked,
  onChange,
  label,
  disabled,
  title,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={title}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-[26px] w-[46px] shrink-0 items-center rounded-full border transition-colors duration-200 ease-soft disabled:cursor-not-allowed disabled:opacity-50 max-sm:after:absolute max-sm:after:-inset-2 max-sm:after:content-['']",
        checked ? "border-white/35 bg-gradient-accent shadow-[0_6px_14px_rgba(41,123,85,0.3)]" : "border-ink/10 bg-ink/15"
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute left-[2px] top-[2px] h-5 w-5 rounded-full bg-white shadow-[0_2px_5px_rgba(19,43,32,0.28)] transition-transform duration-200 ease-soft motion-reduce:transition-none",
          checked ? "translate-x-5" : "translate-x-0"
        )}
      />
    </button>
  );
}

/** Round initials badge for an admin. */
export function AdminAvatar({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full border border-white/50 bg-gradient-accent font-semibold text-white shadow-[0_6px_14px_rgba(41,123,85,0.25)]",
        size === "lg" ? "h-12 w-12 text-[16px]" : "h-10 w-10 text-[13.5px]"
      )}
    >
      {initials}
    </span>
  );
}

const TAG_TONES = {
  success: "bg-status-success-bg text-status-success-text",
  warning: "bg-status-warning-bg text-status-warning-text",
  muted: "bg-ink/10 text-ink-muted",
  danger: "bg-status-danger-bg text-status-danger-text",
  brand: "bg-accent-violet-500/10 text-accent-violet-600",
} as const;

const TAG_BORDERS = {
  success: "border-status-success/40",
  warning: "border-status-warning/40",
  muted: "border-ink/20",
  danger: "border-status-danger/40",
  brand: "border-accent-violet-500/40",
} as const;

/** Small rounded label (status, "Custom", "Unsaved"). size="lg" gives the bigger, bordered pill of the card headers. */
export function Tag({ tone, children, size }: { tone: keyof typeof TAG_TONES; children: ReactNode; size?: "lg" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full font-semibold",
        size === "lg" ? cn("border px-4 py-1.5 text-[13px]", TAG_BORDERS[tone]) : "px-2 py-[2px] text-[11px] max-sm:text-[12.5px]",
        TAG_TONES[tone]
      )}
    >
      {children}
    </span>
  );
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Keys that would let a number box hold a decimal, an exponent or a sign. */
const BLOCKED_NUMBER_KEYS = [".", ",", "e", "E", "+", "-"];

/** One small up or down arrow of a number field. Keeps focus in the box; the box's own arrow keys do the same job. */
function StepButton({ direction, label, disabled, onStep }: { direction: "up" | "down"; label: string; disabled?: boolean; onStep: () => void }) {
  const Icon = direction === "up" ? ChevronUp : ChevronDown;
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onStep}
      className="flex h-[18px] w-6 items-center justify-center max-sm:h-6 max-sm:w-8 [@media(pointer:coarse)]:h-6 [@media(pointer:coarse)]:w-8 rounded-md text-ink-muted transition-colors hover:bg-accent-violet-500/10 hover:text-accent-violet-600 active:bg-accent-violet-500/20 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-ink-muted"
    >
      <Icon size={14} strokeWidth={2.5} aria-hidden="true" />
    </button>
  );
}

/** A number the Super Admin can set three ways: drag the slider, type a value, or tap a preset. Always stays within min..max. */
export function LimitControl({
  label,
  hint,
  unit,
  value,
  min,
  max,
  presets,
  onChange,
  disabled,
}: {
  label: string;
  hint: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  presets: number[];
  onChange: (next: number) => void;
  /** Locked and faded, e.g. while the feature the limit belongs to is switched off. */
  disabled?: boolean;
}) {
  // While typing, the box shows what was typed (it may be empty or out of range). Otherwise it shows the real value.
  const [typed, setTyped] = useState<string | null>(null);

  const parse = (raw: string): number | null => {
    if (raw.trim() === "") return null;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.round(n) : null;
  };

  // The arrows start from what is in the box when it holds a usable number, otherwise from the saved value.
  const typedNumber = typed === null ? null : parse(typed);
  const current = clamp(typedNumber ?? value, min, max);
  const step = (delta: number) => {
    setTyped(null);
    onChange(clamp(current + delta, min, max));
  };

  return (
    <div className={cn("flex min-w-0 flex-col gap-2.5 rounded-2xl border border-white bg-white/60 p-3 transition-opacity sm:gap-3 sm:p-4", disabled && "opacity-55")}>
      <div>
        <p className="text-[14px] font-semibold text-ink">{label}</p>
        <p className="mt-0.5 text-[12.5px] leading-snug text-ink-muted">{hint}</p>
      </div>

      {/* The slider and the number box share one row, also on a phone; the slider gives way first, and the row wraps only on a very narrow card. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={value}
          aria-label={label}
          disabled={disabled}
          onChange={(e) => onChange(clamp(Number(e.target.value), min, max))}
          className="h-2 min-w-0 flex-[1_1_5rem] cursor-pointer accent-[#297b55] disabled:cursor-not-allowed"
        />
        <div
          className={cn(
            "glass-pill flex h-10 w-[132px] shrink-0 items-center sm:w-[148px] [@media(pointer:coarse)]:h-12 max-[239px]:w-full rounded-xl border border-accent-violet-500/35 pl-3 pr-1.5 transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]",
            disabled && "pointer-events-none"
          )}
        >
          <input
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            step={1}
            value={typed ?? String(value)}
            aria-label={`${label} (${unit})`}
            disabled={disabled}
            // Whole numbers only: the keys that make a decimal, an exponent or a sign are blocked, a paste must be digits, and
            // anything else that reaches the box (a drop) is stripped to its digits.
            onKeyDown={(e) => {
              if (BLOCKED_NUMBER_KEYS.includes(e.key)) e.preventDefault();
            }}
            onPaste={(e) => {
              if (!/^\d+$/.test(e.clipboardData.getData("text").trim())) e.preventDefault();
            }}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "");
              setTyped(digits);
              const n = parse(digits);
              if (n !== null && n >= min && n <= max) onChange(n);
            }}
            onBlur={() => {
              const n = typed === null ? null : parse(typed);
              if (n !== null) onChange(clamp(n, min, max));
              setTyped(null);
            }}
            className="min-w-0 flex-1 bg-transparent text-right text-[15px] font-semibold tabular-nums text-ink outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <span className="ml-1.5 shrink-0 text-[12px] text-ink-muted">{unit}</span>
          {/* Up and down arrows: one step at a time, always within min..max. */}
          <span className="ml-1.5 flex shrink-0 flex-col border-l border-ink/10 pl-1">
            <StepButton direction="up" label={`${label}: +1 ${unit}`} disabled={disabled || current >= max} onStep={() => step(1)} />
            <StepButton direction="down" label={`${label}: -1 ${unit}`} disabled={disabled || current <= min} onStep={() => step(-1)} />
          </span>
        </div>
      </div>

      {/* On a phone the chips share the row evenly. With four or more of them the unit is left off the chip (it is in the box above), so they stay on one row. */}
      <div className="flex flex-wrap gap-[5px]">
        {presets.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => {
              setTyped(null);
              onChange(clamp(p, min, max));
            }}
            aria-pressed={value === p}
            disabled={disabled}
            className={cn(
              "rounded-full border px-[10px] py-[4px] text-xs max-sm:min-w-[2.75rem] max-sm:flex-1 max-sm:py-[6px] max-sm:text-center transition-all duration-200 hover:-translate-y-px disabled:cursor-not-allowed disabled:hover:translate-y-0",
              value === p
                ? "border-accent-violet-500 bg-accent-violet-500/10 font-semibold text-accent-violet-600 shadow-[0_4px_12px_rgba(41,123,85,0.16)]"
                : "border-accent-violet-500/25 bg-white/60 text-[#345746] hover:border-accent-violet-500"
            )}
          >
            {p}
            <span className={presets.length > 3 ? "max-[479px]:hidden" : undefined}> {unit}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** A labelled dropdown in the Super Admin glass style, for the filter bar and the ticket panel. */
export function FieldSelect({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (next: string) => void;
  label: string;
  className?: string;
}) {
  return (
    <span className={cn("relative block", className)}>
      <select
        value={value}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        className="glass-pill h-10 w-full cursor-pointer appearance-none rounded-xl pl-3 pr-9 text-[13px] font-medium text-ink outline-none transition-shadow focus-visible:border-accent-violet-500 focus-visible:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown size={14} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted" />
    </span>
  );
}

export function SearchField({ value, onChange, placeholder, className }: { value: string; onChange: (next: string) => void; placeholder: string; className?: string }) {
  return (
    <label
      className={cn(
        "glass-pill flex h-10 items-center gap-2 rounded-xl px-3 transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]",
        className
      )}
    >
      <Search size={14} aria-hidden="true" className="shrink-0 text-ink-muted" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-muted"
      />
    </label>
  );
}

const TONE: Record<"success" | "warning" | "danger" | "neutral" | "info", string> = {
  success: "bg-status-success-bg text-status-success-text",
  warning: "bg-status-warning-bg text-status-warning-text",
  danger: "bg-status-danger-bg text-status-danger-text",
  neutral: "bg-ink/5 text-ink-muted",
  info: "bg-accent-blue-50 text-accent-blue-700",
};

export type Tone = keyof typeof TONE;

/** A small pill that is also a dropdown: the colour shows the current value. Used to set a ticket's status in place. */
export function ToneSelect({
  value,
  options,
  onChange,
  tone,
  label,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (next: string) => void;
  tone: Tone;
  /** Names the dropdown for screen readers, for example "Status of ticket 1042". */
  label: string;
}) {
  return (
    <span className="relative inline-block">
      <select
        value={value}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "cursor-pointer appearance-none rounded-full border border-transparent py-1 pl-3 pr-7 text-xs font-medium outline-none transition-shadow focus-visible:border-accent-violet-500 focus-visible:shadow-[0_0_0_3px_rgba(41,123,85,0.15)]",
          TONE[tone]
        )}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown size={13} aria-hidden="true" className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 opacity-70" />
    </span>
  );
}
