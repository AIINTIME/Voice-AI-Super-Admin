"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";

/** Rows on one page. */
export const DEFAULT_PAGE_SIZE = 10;

const stepBtn =
  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white bg-white/70 text-[#345746] transition-colors duration-150 hover:bg-white disabled:cursor-not-allowed disabled:opacity-40 max-sm:h-8 max-sm:w-8 [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:w-9";

/**
 * The count on the left, and on the right the page controls: previous, a box holding the page number, next. The number in the box can be
 * typed over: Enter (or leaving the box) goes to that page, and a number outside 1..last is moved to the nearest page. The box stays editable even with one page.
 * The caller keeps the page, and decides where the bar sits (for example stuck to the bottom of a scroll box).
 */
export function PaginationBar({
  total,
  totalAll,
  page,
  pageSize,
  onPage,
  noun,
  label,
  className,
  more = false,
  onMore,
  busy = false,
  exactTotal,
}: {
  /** Rows that match the filters. */
  total: number;
  /** Rows before any filter, shown as "(N in total)" when it differs from total. */
  totalAll: number;
  /** The current page, 1 based. Already clamped to the page count. */
  page: number;
  pageSize: number;
  onPage: (page: number) => void;
  /** Plural noun for the count, for example "tickets". */
  noun: string;
  label: string;
  className?: string;
  /** The list is read in pieces and only part of it is here: the total is shown as "N+" and Next on the last page asks onMore for the next piece. */
  more?: boolean;
  onMore?: () => void;
  /** The next piece is being read: Next waits. */
  busy?: boolean;
  /** The real number of rows that match, when the server knows it although only part of the list is here. The count and the last page are then exact (no "+"), and onPage may be asked for a page that is not loaded yet. */
  exactTotal?: number;
}) {
  const t = useT();
  // While typing, the box shows what was typed (it may be empty or out of range). Otherwise it shows the real page.
  const [typed, setTyped] = useState<string | null>(null);
  const exact = exactTotal !== undefined;
  const all = exact ? exactTotal : total;
  const pageCount = Math.max(1, Math.ceil(all / pageSize));
  const first = (page - 1) * pageSize;
  const shown = Math.max(0, Math.min(pageSize, all - first));
  const plus = more && !exact ? "+" : "";
  const go = (next: number) => {
    if (!exact && next > pageCount && more) {
      if (!busy) onMore?.();
      return;
    }
    onPage(Math.min(Math.max(1, next), pageCount));
  };
  const commit = () => {
    if (typed !== null && typed !== "") go(Number(typed));
    setTyped(null);
  };
  // One row at every width. On a phone the count is short ("1-6 of 6 tickets": the word Showing and the in-total note are for screen readers only), so it stays on one line beside the page controls.
  return (
    <div className={cn("flex items-center justify-between gap-x-3", className)}>
      <p aria-live="polite" className="min-w-0 flex-1 truncate whitespace-nowrap text-[12.5px] leading-snug text-ink-muted">
        {all === 0
          ? <><span className="max-sm:sr-only">{t("superAdmin.support.showing", "Showing")} </span>0 {t("superAdmin.support.of", "of")} {totalAll} {noun}</>
          : (
            <>
              <span className="max-sm:sr-only">{t("superAdmin.support.showing", "Showing")} </span>{first + 1}-{first + shown} {t("superAdmin.support.of", "of")} {all}{plus} {noun}
              {all !== totalAll ? <span className="max-sm:sr-only">{` (${totalAll} ${t("superAdmin.tenants.inTotal", "in total")})`}</span> : null}
            </>
          )}
      </p>
      <nav aria-label={label} className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
        <button type="button" onClick={() => go(page - 1)} disabled={page <= 1} aria-label={t("superAdmin.tenants.prevPage", "Previous page")} className={stepBtn}>
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={typed ?? String(page)}
          aria-label={`${t("superAdmin.tenants.page", "Page")} (1-${pageCount})`}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setTyped(e.target.value.replace(/\D/g, "").slice(0, 6))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              commit();
              e.currentTarget.blur();
            } else if (e.key === "Escape") {
              setTyped(null);
              e.currentTarget.blur();
            }
          }}
          onBlur={commit}
          className="h-9 w-14 max-sm:h-8 max-sm:w-11 rounded-xl border border-[#BFD9CA] bg-white px-2 text-center text-[13.5px] font-bold tabular-nums text-ink outline-none transition-shadow focus:border-[#1E9E5A] focus:shadow-[0_0_0_4px_rgba(30,158,90,0.12)] [@media(pointer:coarse)]:h-9"
        />
        <span className="whitespace-nowrap text-[12px] text-ink-muted sm:text-[12.5px]">
          {t("superAdmin.support.of", "of")} {pageCount}{plus}
        </span>
        <button type="button" onClick={() => go(page + 1)} disabled={(page >= pageCount && (exact || !more)) || busy} aria-label={t("superAdmin.tenants.nextPage", "Next page")} className={stepBtn}>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </nav>
    </div>
  );
}
