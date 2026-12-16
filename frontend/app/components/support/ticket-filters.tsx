"use client";

import { useState } from "react";
import { ArrowUpDown, Calendar, Search, SlidersHorizontal } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { DateRangePicker } from "@/app/components/founder/date-range-picker";
import { FilterSelect } from "@/app/components/founder/ui";
import { CATEGORIES, CATEGORY_LABEL, PRIORITIES, PRIORITY_LABEL, STATUSES, STATUS_LABEL } from "@/app/components/support/ticket-api";

const TONE = "border-[#BFD9CA] bg-white text-ink";
/** The same compact size as the Audit Logs filters, so the whole bar fits one line on a desktop. */
const COMPACT = "sm:!h-10 sm:!pl-3.5 sm:!pr-2.5 sm:!text-[13px]";
/** The label the date button shows while no day is picked. */
export const NO_DATE = "Select Date";

/**
 * The filters above the ticket list, laid out like the Audit Logs filters. A phone keeps the search box in view and opens the other
 * filters from a Filters button (with a count of the ones that are on), so they do not push the tickets down. From `sm` up everything
 * is in one row. Every pick applies at once.
 */
export function TicketFilterBar({
  query, onQuery, status, onStatus, priority, onPriority, category, onCategory, sort, onSort,
  range, onRange, onDays, rangeKey, count, onClear,
}: {
  query: string;
  onQuery: (v: string) => void;
  status: string;
  onStatus: (v: string) => void;
  priority: string;
  onPriority: (v: string) => void;
  category: string;
  onCategory: (v: string) => void;
  sort: "latest" | "oldest";
  onSort: (v: "latest" | "oldest") => void;
  range: string;
  onRange: (label: string) => void;
  onDays: (days: { start: Date; end: Date } | null) => void;
  /** Changes when the filters are cleared, so the date picker starts over (it keeps its own selection). */
  rangeKey: number;
  /** How many filters are on: the search, status, priority, category and the dates. */
  count: number;
  onClear: () => void;
}) {
  const t = useT();
  const [more, setMore] = useState(false);

  return (
    <div data-search-target="tickets-filters" className="flex flex-wrap items-center gap-2.5 px-3 py-3 sm:px-5 sm:py-4 xl:flex-nowrap">
      <label className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-[#BFD9CA] bg-white px-3.5 text-ink-muted transition-shadow focus-within:border-[#1E9E5A] focus-within:shadow-[0_0_0_4px_rgba(30,158,90,0.12)] max-sm:h-10 sm:h-10 sm:w-auto sm:min-w-[140px]">
        <Search size={17} aria-hidden="true" className="shrink-0" />
        <input
          type="search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          maxLength={100}
          aria-label={t("support.tickets.search", "Search tickets")}
          placeholder={t("support.tickets.searchPlaceholder", "Search tickets...")}
          className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-muted"
        />
      </label>
      <button
        type="button"
        onClick={() => setMore((v) => !v)}
        aria-expanded={more}
        aria-controls="ticket-filters-more"
        aria-label={t("support.tickets.filters.toggle", "Filters")}
        className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#BFD9CA] bg-white text-ink sm:hidden"
      >
        <SlidersHorizontal size={16} aria-hidden="true" />
        {count > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#1E9E5A] px-1 text-[10px] font-semibold text-white">{count}</span>}
      </button>
      <div id="ticket-filters-more" className={more ? "contents" : "hidden sm:contents"}>
        <FilterSelect
          label={t("support.tickets.status", "Status")}
          value={status}
          onChange={onStatus}
          options={[{ value: "all", label: "Status: All" }, ...STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))]}
          fixedWidth="w-full max-w-full"
          listWidth={190}
          rootClassName="w-full max-w-full sm:min-w-[88px] sm:flex-[0_1_150px]"
          toneClass={TONE}
          className={COMPACT}
        />
        <FilterSelect
          label={t("support.tickets.priority", "Priority")}
          value={priority}
          onChange={onPriority}
          options={[{ value: "all", label: "Priority: All" }, ...PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))]}
          fixedWidth="w-full max-w-full"
          listWidth={190}
          rootClassName="w-full max-w-full sm:min-w-[88px] sm:flex-[0_1_150px]"
          toneClass={TONE}
          className={COMPACT}
        />
        <FilterSelect
          label={t("support.tickets.category", "Category")}
          value={category}
          onChange={onCategory}
          options={[{ value: "all", label: "Category: All" }, ...CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))]}
          fixedWidth="w-full max-w-full"
          listWidth={190}
          rootClassName="w-full max-w-full sm:min-w-[88px] sm:flex-[0_1_165px]"
          toneClass={TONE}
          className={COMPACT}
        />
        <FilterSelect
          label={t("support.tickets.sort", "Sort by date")}
          value={sort}
          onChange={(v) => onSort(v as "latest" | "oldest")}
          options={[
            { value: "latest", label: t("support.tickets.sort.latest", "Latest to Oldest") },
            { value: "oldest", label: t("support.tickets.sort.oldest", "Oldest to Latest") },
          ]}
          icon={<ArrowUpDown size={16} className="text-[#1E9E5A]" aria-hidden="true" />}
          fixedWidth="w-full max-w-full"
          listWidth={190}
          rootClassName="w-full max-w-full sm:min-w-[88px] sm:flex-[0_1_185px]"
          toneClass={TONE}
          className={COMPACT}
        />
        <DateRangePicker
          key={rangeKey}
          label={t("support.tickets.range", "Date range")}
          value={range}
          onChange={onRange}
          onRange={onDays}
          defaultValue={NO_DATE}
          className="!border-[#BFD9CA] w-full min-w-0 sm:!h-10 sm:w-fit sm:!min-w-[160px] sm:!px-3 sm:!text-[13px]"
          rootClassName="w-full sm:w-auto sm:flex-none sm:shrink-0"
          clearClassName="h-11 w-11 sm:h-10 sm:w-10"
          icon={<Calendar size={16} className="text-[#1E9E5A]" aria-hidden="true" />}
        />
        {count > 0 && (
          <button type="button" onClick={onClear} className="inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap sm:h-10 rounded-xl px-3 text-[13.5px] font-semibold text-accent-violet-600 hover:underline">
            {t("support.tickets.filters.clear", "Clear filters")} ({count})
          </button>
        )}
      </div>
    </div>
  );
}
