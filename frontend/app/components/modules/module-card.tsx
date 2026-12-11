"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { ToggleSwitch } from "@/app/components/agent-studio/controls";

/** A thin progress bar. Decorative: the count beside it says the same in words. */
function Meter({ value, total, className }: { value: number; total: number; className?: string }) {
  const percent = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <span aria-hidden="true" className={cn("block h-1 overflow-hidden rounded-full bg-ink/10", className)}>
      <span className="block h-full rounded-full bg-gradient-accent transition-[width] duration-500 ease-soft motion-reduce:transition-none" style={{ width: `${percent}%` }} />
    </span>
  );
}

/** "3 of 5 enabled" with the meter under it. */
function EnabledCount({ enabled, total }: { enabled: number; total: number }) {
  const t = useT();
  return (
    <div className="w-full shrink-0 sm:w-[8.5rem]">
      <p className={cn("text-right text-[13px] font-semibold tabular-nums", enabled === 0 ? "text-ink-muted" : enabled === total ? "text-status-success-text" : "text-accent-violet-600")}>
        {enabled} {t("superAdmin.modules.of", "of")} {total} {t("superAdmin.modules.enabled", "enabled")}
      </p>
      <Meter value={enabled} total={total} className="mt-1.5" />
    </div>
  );
}

/**
 * One group of the tenant app's sidebar (Overview, Build, Engage, ...): icon tile, title, hint and how many of its modules are on,
 * then the module cards. The cards fill the width there is, so a wide screen shows more of them per row and the page scrolls less.
 */
export function ModuleGroupSection({
  icon: Icon,
  title,
  hint,
  enabled,
  total,
  children,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  enabled: number;
  total: number;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="min-w-0 rounded-2xl border border-white bg-white/60 p-3 shadow-[0_6px_18px_rgba(41,123,85,0.07)] backdrop-blur-sm sm:p-4 lg:p-5"
    >
      <header className="flex flex-wrap items-start gap-x-3.5 gap-y-2.5">
        <span className="glass-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
          <Icon size={19} strokeWidth={2} />
        </span>
        <div className="min-w-0 flex-1 basis-40">
          <h3 className="break-words text-[16px] font-bold tracking-[-0.015em] text-ink">{title}</h3>
          <p className="mt-0.5 text-[13px] leading-snug text-ink-muted">{hint}</p>
        </div>
        <EnabledCount enabled={enabled} total={total} />
      </header>
      <div className="mt-3.5 sm:mt-4">{children}</div>
    </section>
  );
}

/** The grid the cards of one group sit in. A card is never narrower than its controls need, and one column always fits a phone. */
export function ModuleGrid({ children }: { children: ReactNode }) {
  // dense: a card that opens takes the full row, and the cards after it fill the gap beside the ones before it.
  return <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17.5rem),1fr))] [grid-auto-flow:dense] gap-3 sm:gap-3.5">{children}</ul>;
}

/** The state of a module as a small pill: Enabled (green) or Disabled (grey). */
function StatePill({ on }: { on: boolean }) {
  const t = useT();
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold",
        on ? "bg-status-success-bg text-status-success-text" : "bg-ink/5 text-ink-muted"
      )}
    >
      <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-full", on ? "bg-status-success-text" : "bg-ink-muted/60")} />
      {on ? t("superAdmin.agentStudio.state.on", "Enabled") : t("superAdmin.agentStudio.state.off", "Disabled")}
    </span>
  );
}

/**
 * One module of the tenant app as a card: icon, name and description, the switch, and under them the state, the Edit or View
 * level (while it is on) and, for a module with sub-pages, a button that opens them inside the card.
 */
export function ModuleCard({
  id,
  icon: Icon,
  name,
  description,
  checked,
  onChange,
  disabled,
  lockedHint,
  level,
  available,
  expanded,
  onExpand,
  panel,
}: {
  id: string;
  icon: LucideIcon;
  name: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  /** Shown as the tooltip while the switch is locked. */
  lockedHint?: string;
  /** The Edit or View control. Only passed while the module is on. */
  level?: ReactNode;
  /** How many sub-pages the module has. Zero or undefined means there is nothing to open. */
  available?: number;
  expanded?: boolean;
  onExpand?: () => void;
  /** What the card shows when it is open: its sub-pages. */
  panel?: ReactNode;
}) {
  const t = useT();
  const expandable = !!available && !!onExpand;
  const panelId = `module-panel-${id}`;
  const isOpen = !!expanded && !!panel;

  return (
    <li
      className={cn(
        "group/card min-w-0 rounded-2xl border bg-white p-3.5 shadow-[0_4px_14px_rgba(41,123,85,0.06)] transition-[box-shadow,transform,border-color] duration-200 ease-soft motion-reduce:transition-none sm:p-4",
        "hover:shadow-[0_10px_24px_rgba(41,123,85,0.12)] motion-safe:hover:-translate-y-px",
        checked ? "border-accent-violet-200/80" : "border-white bg-white/70",
        isOpen && "col-span-full"
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-52 items-center gap-3.5">
          <span
            className={cn(
              "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white transition-colors",
              checked ? "glass-tile" : "bg-ink/5 text-ink-muted"
            )}
          >
            <Icon size={20} strokeWidth={2} />
          </span>
          <div className="min-w-0 flex-1">
            <h4 className="break-words text-[14.5px] font-bold leading-tight text-ink">{name}</h4>
            <p className="mt-0.5 break-words text-[12.5px] leading-snug text-ink-muted">{description}</p>
          </div>
        </div>
        <div className="flex min-h-[2.125rem] w-full min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
          {/* Phone: the state on the left and the Edit or View level and the switch on the right, the same on every card. The "N available"
              button of a module with sub-pages drops to its own line below, so it never pushes those controls onto a second line. */}
          <span className="max-sm:order-1 max-sm:mr-auto">
            <StatePill on={checked} />
          </span>
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2.5 max-sm:contents">
            {expandable && (
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                aria-label={`${name}: ${available} ${t("superAdmin.modules.available", "available")}`}
                onClick={onExpand}
                className="inline-flex items-center gap-1.5 max-sm:order-4 rounded-full bg-accent-orange-100 px-2.5 py-1 text-[12px] font-semibold text-accent-orange-700 transition-colors hover:bg-accent-orange-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-orange-500/50"
              >
                {available} {t("superAdmin.modules.available", "available")}
                <ChevronDown size={14} aria-hidden="true" className={cn("transition-transform motion-reduce:transition-none", isOpen && "rotate-180")} />
              </button>
            )}
            {expandable && <span aria-hidden="true" className="hidden h-0 basis-full max-sm:order-3 max-sm:block" />}
            <span className="contents max-sm:order-2 max-sm:flex max-sm:items-center max-sm:gap-2.5">
              {level}
              <ToggleSwitch checked={checked} onChange={onChange} label={name} disabled={disabled} title={disabled ? lockedHint : undefined} />
            </span>
          </div>
        </div>
      </div>
      {isOpen && (
        <div id={panelId} className="mt-3.5 animate-dropdown-in border-t border-ink/10 pt-3.5 motion-reduce:animate-none">
          {panel}
        </div>
      )}
    </li>
  );
}
