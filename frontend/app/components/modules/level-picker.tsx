"use client";

import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import type { AccessLevel } from "@/app/components/tenants/modules-api";

/**
 * Edit or View for one module, sub-page, tab or action. A two-choice control.
 *
 * `locked` is for a child whose parent is View: a child can never be higher than its parent, so both choices are switched off and the
 * control shows View (the level that applies). The child keeps its own saved choice underneath. `lockedHint` says why, as a tooltip.
 */
export function LevelPicker({
  value,
  onChange,
  label,
  disabled,
  locked,
  lockedHint,
  split,
  compact,
}: {
  value: AccessLevel;
  onChange: (next: AccessLevel) => void;
  /** What this control sets, for screen readers: "Voice & Models level". */
  label: string;
  /** The whole screen is locked (tenant switched off, saving). */
  disabled?: boolean;
  /** A level above this one is View, so this one cannot be changed. */
  locked?: boolean;
  lockedHint?: string;
  /** Draw Edit and View as two separate pills, as on a module card, instead of one joined control. */
  split?: boolean;
  /** With `split`: smaller pills, for a card that has the name and the control in one line. */
  compact?: boolean;
}) {
  const t = useT();
  const off = disabled || locked;
  const choices: { id: AccessLevel; text: string }[] = [
    { id: "edit", text: t("superAdmin.modules.levels.edit", "Edit") },
    { id: "view", text: t("superAdmin.modules.levels.view", "View") },
  ];
  return (
    <div
      role="radiogroup"
      aria-label={label}
      title={locked ? lockedHint : undefined}
      className={cn(
        "inline-flex shrink-0 text-[12px] font-semibold",
        split ? (compact ? "gap-1.5" : "gap-2") : "rounded-full border border-white bg-white/80 p-0.5",
        off && "opacity-60"
      )}
    >
      {choices.map((choice) => {
        const selected = value === choice.id;
        return (
          <button
            key={choice.id}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={off}
            onClick={() => !selected && onChange(choice.id)}
            className={cn(
              "rounded-full px-3 py-1 transition-colors disabled:cursor-not-allowed",
              split && cn("border shadow-[0_1px_3px_rgba(19,43,32,0.08)]", compact ? "px-3 py-1 max-sm:py-1.5" : "px-4 py-1.5 max-sm:py-2 max-sm:text-[13px]"),
              selected
                ? choice.id === "view"
                  ? cn("bg-status-warning-bg text-status-warning-text", split && "border-status-warning/40")
                  : cn("bg-accent-violet-600 text-white", split && "border-accent-violet-600")
                : cn("text-ink-muted hover:text-ink", split && "border-ink/15 bg-white")
            )}
          >
            {choice.text}
          </button>
        );
      })}
    </div>
  );
}
