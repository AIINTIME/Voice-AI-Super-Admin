"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, Check, ChevronDown } from "lucide-react";
import { useLanguage, useT } from "@/app/common/lib/i18n/language-provider";
import { usePresence } from "@/app/common/lib/use-presence";
import { cn } from "@/app/common/lib/utils";
import { Portal } from "@/app/components/ui/portal";

const LIST_WIDTH = 288;

/**
 * Month picker of the Tokens page. The list is drawn in the glass style of the tenant picker (rounded card, soft shadow, the chosen month
 * ticked) and is placed on the page itself, not inside the provider card, so the card's clipped scroll area never cuts it off.
 * Escape, a click outside, a scroll or a resize close it.
 */
export function MonthSelector() {
  const t = useT();
  const { locale } = useLanguage();
  const [selectedMonth, setSelectedMonth] = useState("");
  const [open, setOpen] = useState(false);
  const present = usePresence(open);
  const [place, setPlace] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const currentMonth = String(new Date().getMonth() + 1);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the browser's current month after hydration so server and client clocks cannot cause a mismatch
    setSelectedMonth((previous) => previous || currentMonth);
  }, []);

  const formatter = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
  const shortFormatter = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
  const months = Array.from({ length: 12 }, (_, index) => ({
    value: String(index + 1),
    label: formatter.format(new Date(Date.UTC(2000, index, 1))),
    short: shortFormatter.format(new Date(Date.UTC(2000, index, 1))),
  }));
  const selected = months.find(({ value }) => value === selectedMonth);

  // Open under the button, with the right edges lined up, and keep the list inside the window.
  const openList = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect) setPlace({ top: rect.bottom + 8, left: Math.max(8, Math.min(rect.right - LIST_WIDTH, window.innerWidth - LIST_WIDTH - 8)) });
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
    const away = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!listRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const close = () => setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [open]);

  return (
    <>
      {/* Same height, corner radius, border and shadow as the allocation field and the edit button. */}
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t("superAdmin.tokens.monthly", "Monthly limits")}
        onClick={() => (open ? setOpen(false) : openList())}
        className={cn(
          "inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border bg-white px-3.5 text-[12px] font-medium text-ink-muted shadow-[0_4px_14px_rgba(41,123,85,0.08)] transition-colors hover:border-accent-violet-500/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-violet-500",
          open ? "border-accent-violet-500" : "border-ink/10"
        )}
      >
        <CalendarDays size={14} aria-hidden="true" />
        <span>{t("superAdmin.tokens.monthly", "Monthly limits")}</span>
        <span role="status" aria-label={t("superAdmin.tokens.selectedMonth", "Selected month")} aria-live="polite" className="border-l border-ink/15 pl-2 font-semibold text-accent-violet-700">
          {selected?.label ?? "…"}
        </span>
        <ChevronDown size={13} aria-hidden="true" className={cn("transition-transform duration-200", open && "rotate-180")} />
      </button>
      {present && (
        <Portal>
          <div
            ref={listRef}
            data-state={open ? "open" : "closed"}
            aria-hidden={!open}
            style={{ top: place.top, left: place.left, width: LIST_WIDTH }}
            className={cn(
              "fixed z-50 origin-top-right rounded-[18px] border border-[#DCEBE2] bg-white p-3 shadow-glass-lg motion-reduce:animate-none",
              open ? "animate-dropdown-in" : "pointer-events-none animate-dropdown-out"
            )}
          >
            <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">{t("superAdmin.tokens.selectMonth", "Select month")}</p>
            <div role="listbox" aria-label={t("superAdmin.tokens.monthly", "Monthly limits")} className="grid grid-cols-3 gap-1.5">
              {months.map(({ value, label, short }, index) => {
                const isSelected = value === selectedMonth;
                return (
                  <button
                    key={value}
                    type="button"
                    role="option"
                    aria-label={label}
                    aria-selected={isSelected}
                    onClick={() => {
                      setSelectedMonth(value);
                      setOpen(false);
                      buttonRef.current?.focus();
                    }}
                    style={{ animationDelay: `${index * 15 + 30}ms` }}
                    className={cn(
                      "animate-dropdown-item flex h-10 items-center justify-center gap-1 rounded-xl border px-2 text-[12.5px] transition-colors motion-reduce:animate-none",
                      isSelected
                        ? "border-accent-violet-500 bg-accent-violet-500/10 font-semibold text-accent-violet-700"
                        : "border-transparent text-[#345746] hover:bg-accent-violet-500/5"
                    )}
                  >
                    {isSelected && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                    {short}
                  </button>
                );
              })}
            </div>
          </div>
        </Portal>
      )}
    </>
  );
}
