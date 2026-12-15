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
      {/* The app's one dropdown look: the glass pill with a divider and a chevron; the list below is the dark list. */}
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t("superAdmin.tokens.monthly", "Monthly limits")}
        onClick={() => (open ? setOpen(false) : openList())}
        className={cn(
          "glass-pill inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border-2 border-transparent pl-4 pr-3 text-[13px] font-medium text-ink transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-violet-500",
          open && "border-[#CDEFDB]"
        )}
      >
        <CalendarDays size={14} aria-hidden="true" />
        <span>{t("superAdmin.tokens.monthly", "Monthly limits")}</span>
        <span role="status" aria-label={t("superAdmin.tokens.selectedMonth", "Selected month")} aria-live="polite" className="border-l border-[#CDEFDB] pl-2 font-semibold text-ink">
          {selected?.label ?? "…"}
        </span>
        <span className="h-6 w-px shrink-0 bg-[#CDEFDB]" aria-hidden="true" />
        <ChevronDown size={16} aria-hidden="true" className={cn("shrink-0 text-ink transition-transform", open && "rotate-180")} />
      </button>
      {present && (
        <Portal>
          <div
            ref={listRef}
            data-state={open ? "open" : "closed"}
            aria-hidden={!open}
            style={{ top: place.top, left: place.left, width: LIST_WIDTH }}
            className={cn(
              "fixed z-50 origin-top-right rounded-2xl border border-white/10 bg-[#121614] p-3 shadow-[0_18px_44px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.08)] motion-reduce:animate-none",
              open ? "animate-dropdown-in" : "pointer-events-none animate-dropdown-out"
            )}
          >
            <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-white/55">{t("superAdmin.tokens.selectMonth", "Select month")}</p>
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
                      "animate-dropdown-item flex h-10 items-center justify-center gap-1 rounded-xl px-2 text-[13px] font-medium outline-none transition-colors motion-reduce:animate-none",
                      isSelected ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10 hover:text-white focus-visible:bg-white/10"
                    )}
                  >
                    {isSelected && <Check size={12} strokeWidth={3} aria-hidden="true" className="text-[#4ADE80]" />}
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
