"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";

/** Rows per page the Super Admin can pick. */
export const PAGE_SIZES = [10, 25, 50, 100];
export const DEFAULT_PAGE_SIZE = 10;

/** The page numbers to show: the first, the last, and the pages around the current one, with a gap marker where numbers are skipped. */
export function pageItems(current: number, count: number): (number | "gap")[] {
  const pages = [...new Set([1, count, current - 1, current, current + 1].filter((n) => n >= 1 && n <= count))].sort((a, b) => a - b);
  const items: (number | "gap")[] = [];
  pages.forEach((n, i) => {
    if (i > 0 && n - pages[i - 1] > 1) items.push("gap");
    items.push(n);
  });
  return items;
}

const pageBtn =
  "inline-flex h-9 min-w-9 items-center justify-center rounded-full border px-3 text-[13px] [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:min-w-11 font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40";

/**
 * The count, the rows-per-page box and the page buttons for a list that is read in one go and paged here.
 * The caller keeps the page and the page size, and decides where the bar sits (for example stuck to the bottom of a scroll box).
 */
export function PaginationBar({
  total,
  totalAll,
  page,
  pageSize,
  onPage,
  onPageSize,
  noun,
  label,
  className,
}: {
  /** Rows that match the filters. */
  total: number;
  /** Rows before any filter, shown as "(N in total)" when it differs from total. */
  totalAll: number;
  /** The current page, 1 based. Already clamped to the page count. */
  page: number;
  pageSize: number;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
  /** Plural noun for the count, for example "tickets". */
  noun: string;
  label: string;
  className?: string;
}) {
  const t = useT();
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const first = (page - 1) * pageSize;
  const shown = Math.max(0, Math.min(pageSize, total - first));
  const go = (next: number) => onPage(Math.min(Math.max(1, next), pageCount));
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-2", className)}>
      <p aria-live="polite" className="min-w-0 text-[12.5px] text-ink-muted max-sm:flex-1">
        {total === 0
          ? `${t("superAdmin.support.showing", "Showing")} 0 ${t("superAdmin.support.of", "of")} ${totalAll} ${noun}`
          : `${t("superAdmin.support.showing", "Showing")} ${first + 1}-${first + shown} ${t("superAdmin.support.of", "of")} ${total} ${noun}${total !== totalAll ? ` (${totalAll} ${t("superAdmin.tenants.inTotal", "in total")})` : ""}`}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:contents">
        <label className="flex shrink-0 items-center gap-2 text-[12.5px] text-ink-muted">
          <span className="max-sm:hidden">{t("superAdmin.tenants.rowsPerPage", "Rows per page")}</span>
          <span className="sm:hidden">{t("superAdmin.tenants.rowsShort", "Rows")}</span>
          <select
            value={pageSize}
            onChange={(e) => onPageSize(Number(e.target.value))}
            className="h-9 rounded-full border border-white bg-white/80 px-3 text-[13px] font-semibold text-ink outline-none focus-visible:ring-2 focus-visible:ring-[#1E9E5A]/40 [@media(pointer:coarse)]:h-11"
          >
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <nav aria-label={label} className="flex flex-wrap items-center gap-1 max-sm:w-full max-sm:justify-center">
          <button type="button" onClick={() => go(page - 1)} disabled={page <= 1} aria-label={t("superAdmin.tenants.prevPage", "Previous page")} className={cn(pageBtn, "border-white bg-white/70 text-[#345746] hover:bg-white")}>
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          {pageItems(page, pageCount).map((item, i) =>
            item === "gap" ? (
              <span key={`gap-${i}`} aria-hidden="true" className="px-1 text-[13px] text-ink-muted">
                ...
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => go(item)}
                aria-label={`${t("superAdmin.tenants.page", "Page")} ${item}`}
                aria-current={item === page ? "page" : undefined}
                className={cn(pageBtn, item === page ? "border-transparent bg-gradient-to-br from-[#297b55] to-[#2db46e] text-white shadow-[0_6px_14px_rgba(41,123,85,0.28)]" : "border-white bg-white/70 text-[#345746] hover:bg-white")}
              >
                {item}
              </button>
            )
          )}
          <button type="button" onClick={() => go(page + 1)} disabled={page >= pageCount} aria-label={t("superAdmin.tenants.nextPage", "Next page")} className={cn(pageBtn, "border-white bg-white/70 text-[#345746] hover:bg-white")}>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </nav>
      </div>
    </div>
  );
}
