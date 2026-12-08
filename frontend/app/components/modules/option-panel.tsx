"use client";

import { useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";

/** The most rows a panel shows before it gets a search field. Below this the whole list is visible at once and needs none. */
export const SEARCH_FROM = 6;

export interface OptionGroup<T> {
  title: string;
  items: T[];
}

/**
 * The open part of a collapsible row: grouped option rows in a panel of fixed behaviour, the same for every sub-page.
 *
 * - Every panel has the same fixed height, search field included: 13.75rem, which is the Knowledge Base panel (a title and 4 rows).
 *   On a short window it is 60% of the window at most. A panel with fewer rows keeps that height, and one with more rows scrolls inside it.
 * - With SEARCH_FROM rows or more there is a search field above the list. It is outside the scrolling part, so it stays in view
 *   while the rows scroll. It only filters what is shown. It changes no value, so a row that is hidden keeps its level.
 * - The group titles stay pinned at the top of the scrolling part.
 * - A closed panel is inert: its controls leave the tab order and the screen reader.
 * - The width is the width of its parent, never its content (min-w-0), so it cannot push the page wider.
 */
export function OptionPanel<T extends { key: string; name: string }>({
  id,
  open,
  label,
  groups,
  renderRow,
}: {
  id: string;
  open: boolean;
  /** Names the region for screen readers. */
  label: string;
  groups: OptionGroup<T>[];
  renderRow: (item: T) => ReactNode;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  const searchable = total >= SEARCH_FROM;
  const needle = searchable ? query.trim().toLowerCase() : "";
  const shown = groups
    .map((group) => ({ ...group, items: needle ? group.items.filter((item) => item.name.toLowerCase().includes(needle)) : group.items }))
    .filter((group) => group.items.length > 0);
  const searchLabel = t("superAdmin.modules.searchOptions", "Search options");

  return (
    <div
      id={id}
      inert={!open}
      role="region"
      aria-label={label}
      className="ml-1 mt-2 flex min-w-0 flex-col border-l-2 border-ink/10 pl-2.5 sm:ml-2 sm:pl-4"
    >
      {searchable && (
        <div className="relative shrink-0 pb-2 pr-1">
          <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-3 top-[9px] text-ink-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchLabel}
            aria-label={searchLabel}
            className="h-8 w-full min-w-0 rounded-full border border-white bg-white/80 pl-8 pr-3 text-[13px] text-ink placeholder:text-ink-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-violet-500/40"
          />
        </div>
      )}
      <div
        tabIndex={open ? 0 : undefined}
        // The height is set on the scrolling part itself (the search field is 2.5rem), not left to flex-shrink. The shell's global
        // "whole-page scrolling" rule in styles.css turns any element with both min-h-0 and overflow-y-auto into a box that grows, so
        // this one must not carry min-h-0.
        className={cn(
          "scrollbar-thin flex flex-col gap-3 overflow-y-auto overscroll-contain pr-1",
          searchable ? "h-[calc(min(13.75rem,60dvh)-2.5rem)]" : "h-[min(13.75rem,60dvh)]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-violet-500/40"
        )}
      >
        {shown.map((group) => (
          <div key={group.title}>
            <p className="sticky top-0 z-10 bg-white pb-0.5 pt-1 text-[12px] font-bold uppercase tracking-wide text-ink-muted">{group.title}</p>
            <ul className="divide-y divide-ink/10">{group.items.map(renderRow)}</ul>
          </div>
        ))}
        {shown.length === 0 && <p className="py-3 text-[13px] text-ink-muted">{t("superAdmin.modules.noOptionMatch", "No option matches your search.")}</p>}
      </div>
    </div>
  );
}
