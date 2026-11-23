"use client";

import { useEffect, useState } from "react";
import { CalendarDays, ChevronDown } from "lucide-react";
import { useLanguage, useT } from "@/app/common/lib/i18n/language-provider";

/** Native month dropdown stays usable outside the provider card's clipped scroll area. */
export function MonthSelector() {
  const t = useT();
  const { locale } = useLanguage();
  const [selectedMonth, setSelectedMonth] = useState("");
  useEffect(() => {
    const currentMonth = String(new Date().getMonth() + 1);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the browser's current month after hydration so server and client clocks cannot cause a mismatch
    setSelectedMonth((previous) => previous || currentMonth);
  }, []);
  const formatter = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
  const months = Array.from({ length: 12 }, (_, index) => ({
    value: String(index + 1),
    label: formatter.format(new Date(Date.UTC(2000, index, 1))),
  }));
  const selected = months.find(({ value }) => value === selectedMonth);

  return (
    // Same height, corner radius, border and shadow as the allocation field and the edit button.
    <label className="relative inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border border-ink/10 bg-white px-3.5 text-[12px] font-medium text-ink-muted shadow-[0_4px_14px_rgba(41,123,85,0.08)] transition-colors hover:border-accent-violet-500/40 focus-within:border-accent-violet-500 focus-within:ring-2 focus-within:ring-accent-violet-500/40">
      <CalendarDays size={14} aria-hidden="true" />
      <span>{t("superAdmin.tokens.monthly", "Monthly limits")}</span>
      <span role="status" aria-label={t("superAdmin.tokens.selectedMonth", "Selected month")} aria-live="polite" className="border-l border-ink/15 pl-2 font-semibold text-accent-violet-700">
        {selected?.label ?? "…"}
      </span>
      <ChevronDown size={13} aria-hidden="true" />
      <select
        aria-label={t("superAdmin.tokens.monthly", "Monthly limits")}
        value={selectedMonth}
        onChange={(event) => setSelectedMonth(event.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer rounded-xl opacity-0"
      >
        <option value="" disabled hidden>{t("superAdmin.tokens.selectMonth", "Select month")}</option>
        {months.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
  );
}
