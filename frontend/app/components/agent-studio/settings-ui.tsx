"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { ToggleSwitch } from "@/app/components/agent-studio/controls";

/** One titled block of a permissions page: icon tile, title, hint, an optional badge on the right, then the content. */
export function SettingsCard({
  icon: Icon,
  title,
  hint,
  badge,
  children,
  searchTarget,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  badge?: ReactNode;
  children: ReactNode;
  /** Marks the card for the top search (data-search-target), so it can be scrolled to and flashed. */
  searchTarget?: string;
}) {
  return (
    <section data-search-target={searchTarget} className="rounded-2xl border border-white bg-white/70 p-3.5 shadow-[0_6px_18px_rgba(41,123,85,0.07)] sm:p-5">
      {/* A grid, so on a phone the count badge sits under the title (the title keeps the whole width) and on a wider card it sits at the right. */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1.5 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-3.5 sm:gap-y-0">
        <span className="glass-tile col-start-1 row-span-2 row-start-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl sm:row-span-2 sm:h-10 sm:w-10">
          <Icon size={19} strokeWidth={2} />
        </span>
        <h3 className="col-start-2 row-start-1 min-w-0 text-[16px] font-bold tracking-[-0.015em] text-ink">{title}</h3>
        <p className="col-span-2 col-start-1 row-start-3 min-w-0 text-[13px] leading-snug text-ink-muted sm:col-span-1 sm:col-start-2 sm:row-start-2 sm:mt-0.5">{hint}</p>
        {badge && <div className="col-start-2 row-start-2 justify-self-start sm:col-start-3 sm:row-span-2 sm:row-start-1">{badge}</div>}
      </div>
      <div className="mt-3.5 sm:mt-4">{children}</div>
    </section>
  );
}

/** A row with a name, a short description and a switch. Off rows fade, so the state reads at a glance. */
export function SwitchRow({
  icon: Icon,
  name,
  description,
  checked,
  onChange,
  disabled,
  lockedHint,
  tile,
  nested,
  subRows,
  subColumns,
  className,
  control,
  oneLine,
}: {
  icon: LucideIcon;
  name: string;
  /** Optional: rows without one show the name only. */
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  /** Shown as the tooltip while the switch is locked. */
  lockedHint?: string;
  /** Draw the row as its own bordered tile, for rows laid out side by side in a grid instead of a divided list. */
  tile?: boolean;
  /** A sub-option: a slightly smaller row, drawn inside the list of the row it belongs to. */
  nested?: boolean;
  /** Sub-options of this row, as SwitchRow items with `nested`. They are drawn under it, indented, joined by a line. */
  subRows?: ReactNode;
  /** Lay the sub-options out in as many equal columns as fit (19rem to 28.5rem each), so each tile stays wide enough to read instead of one divided list. Use with `tile` sub-options. */
  subColumns?: boolean;
  /** Extra classes for the row, for example to make a tile span both columns of a grid. */
  className?: string;
  /** Optional control drawn before the switch, for example the Edit or View picker of a module. */
  control?: ReactNode;
  /** A tile whose name, state and switch stay on one line (the name wraps instead), for tiles in a grid of short names such as models. */
  oneLine?: boolean;
}) {
  const t = useT();
  return (
    <li
      className={cn(
        // min-w-0: as a grid item the row may shrink to its track instead of growing to fit its content.
        "min-w-0",
        tile
          ? nested
            ? "rounded-xl border border-white bg-white/70 px-3.5 py-2.5"
            : "rounded-xl border border-white bg-white/60 px-3 py-3 sm:px-4"
          : nested
            ? "py-2.5"
            : "py-3 first:pt-0 last:pb-0",
        className
      )}
    >
      <div className={cn("flex items-center gap-3.5", tile && !oneLine && "flex-wrap gap-y-2", oneLine && "gap-3")}>
        <span
          className={cn(
            "flex shrink-0 items-center justify-center border border-white bg-white/80 text-accent-violet-600 transition-opacity",
            // A row with no description (a model) gives its icon up on a very narrow screen, so the name keeps the room.
            !description && "max-[400px]:hidden",
            nested ? "h-8 w-8 rounded-[10px]" : "h-9 w-9 rounded-[11px]",
            !checked && "opacity-45"
          )}
        >
          <Icon size={nested ? 15 : 17} strokeWidth={2} />
        </span>
        <div className={cn("min-w-0 flex-1 transition-opacity", tile && !oneLine && "basis-28", !checked && "opacity-60")}>
          <p className={cn("font-semibold text-ink", nested ? "text-[13.5px]" : "text-[14px]")}>{name}</p>
          {description && <p className="mt-0.5 text-[12.5px] leading-snug text-ink-muted">{description}</p>}
        </div>
        {control}
        <span className="hidden w-[58px] shrink-0 text-right text-[12px] font-medium text-ink-muted xs:block">
          {checked ? t("superAdmin.agentStudio.state.on", "Enabled") : t("superAdmin.agentStudio.state.off", "Disabled")}
        </span>
        <ToggleSwitch checked={checked} onChange={onChange} label={name} disabled={disabled} title={disabled ? lockedHint : undefined} />
      </div>
      {subRows && (
        // The line starts under the middle of the parent's icon (the icon is 36px wide), so the sub-options read as its children.
        <ul
          className={cn(
            "ml-2 mt-3 border-l-2 border-accent-violet-500/20 pl-2 sm:ml-[18px] sm:pl-5",
            // Tracks are 19rem to 28.5rem and fill the room there is: the same width for every card, and never wider than the tile.
            // items-start: opening one tile does not stretch its neighbour.
            subColumns ? "grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),28.5rem))] items-start gap-3" : "divide-y divide-ink/10"
          )}
        >
          {subRows}
        </ul>
      )}
    </li>
  );
}
