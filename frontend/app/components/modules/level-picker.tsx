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
      className={cn("inline-flex shrink-0 rounded-full border border-ink/10 bg-base p-0.5 text-[12px] font-semibold", off && "opacity-60")}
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
              "rounded-full px-3 py-1 transition-colors disabled:cursor-not-allowed max-sm:py-2",
              selected
                ? choice.id === "view"
                  ? "bg-status-warning-bg text-status-warning-text"
                  : "bg-accent-violet-600 text-white"
                : "text-ink-muted hover:text-ink"
            )}
          >
            {choice.text}
          </button>
        );
      })}
    </div>
  );
}
