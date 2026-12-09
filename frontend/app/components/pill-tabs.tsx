"use client";

import type { LucideIcon } from "lucide-react";
import { cn } from "@/app/common/lib/utils";

export interface PillTab<K extends string> {
  key: K;
  label: string;
  icon?: LucideIcon;
}

/** The id of a tab button. The matching panel names it with aria-labelledby. */
export const tabButtonId = (prefix: string, key: string) => `${prefix}-tab-${key}`;
/** The id of a tab's panel. The tab button names it with aria-controls. */
export const tabPanelId = (prefix: string, key: string) => `${prefix}-panel-${key}`;

/**
 * Pill tabs that switch what a page shows without leaving it (the page keeps one set of unsaved edits). Same look as the
 * large section tabs in the app header: every tab has the same width and together they fill the row. On a narrow screen
 * they wrap onto more lines. Keyboard: Left and Right move between tabs, Home and End jump to the first and last.
 * The panel must carry role="tabpanel", id={tabPanelId(idPrefix, key)} and aria-labelledby={tabButtonId(idPrefix, key)}.
 */
export function PillTabs<K extends string>({
  tabs,
  value,
  onChange,
  label,
  idPrefix,
  className,
  compact = false,
}: {
  tabs: PillTab<K>[];
  value: K;
  onChange: (next: K) => void;
  /** Names the group for screen readers. */
  label: string;
  idPrefix: string;
  className?: string;
  /** Below 640px: keep all tabs on one row (label only, smaller gap and padding) instead of wrapping onto one row each. */
  compact?: boolean;
}) {
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex((tab) => tab.key === value);
    let next = -1;
    if (e.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onChange(tabs[next].key);
    document.getElementById(tabButtonId(idPrefix, tabs[next].key))?.focus();
  };

  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className={cn("flex w-full flex-wrap items-center gap-3", compact && "max-sm:gap-2", className)}>
      {tabs.map((tab) => {
        const active = tab.key === value;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={tabButtonId(idPrefix, tab.key)}
            aria-selected={active}
            aria-controls={tabPanelId(idPrefix, tab.key)}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.key)}
            className={cn(
              compact ? "min-w-0 max-sm:whitespace-normal max-sm:px-1.5 max-sm:text-center max-sm:text-[14px] max-sm:leading-tight sm:min-w-[150px]" : "min-w-[150px]",
              "flex h-12 flex-1 basis-0 items-center justify-center gap-2.5 whitespace-nowrap rounded-xl border px-6 text-[15px] transition-all duration-200 ease-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-violet-500",
              active
                ? "border-white/35 bg-gradient-accent font-semibold text-white shadow-[0_10px_22px_rgba(41,123,85,0.32)]"
                : "border-white bg-white/70 font-medium text-ink shadow-[0_4px_12px_rgba(41,123,85,0.07)] hover:-translate-y-px hover:bg-white"
            )}
          >
            {tab.icon && <tab.icon size={18} aria-hidden="true" className={cn(compact && "max-sm:hidden")} />}
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
