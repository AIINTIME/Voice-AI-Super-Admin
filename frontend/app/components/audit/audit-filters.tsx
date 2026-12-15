"use client";

import { useMemo, useState } from "react";
import { Calendar, Search, SlidersHorizontal, X } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { FilterSelect } from "@/app/components/founder/ui";
import type { AuditMeta } from "@/app/components/audit/audit-api";
import { activeFilterCount, withCategory, type AuditFilters } from "@/app/components/audit/audit-view";
import type { Tenant } from "@/app/components/tenants/tenant-api";

const TONE = "border-[#BFD9CA] bg-white text-ink max-sm:text-[16px]";
/** One-line bar on desktop: the select buttons drop to 40px and 13px text. */
const COMPACT = "sm:!h-10 sm:!pl-3.5 sm:!pr-2.5 sm:!text-[13px]";
const DATE_INPUT =
  "h-11 min-w-0 rounded-xl border border-[#BFD9CA] bg-white px-3 text-[13.5px] sm:h-10 sm:w-[134px] sm:px-2.5 sm:text-[13px] max-sm:text-[16px] max-sm:h-12 max-sm:w-full text-ink outline-none transition-shadow focus:border-[#1E9E5A] focus:shadow-[0_0_0_4px_rgba(30,158,90,0.12)]";

/**
 * The filters above the list. Every pick applies at once; the search box applies when typing pauses (the page does that).
 * Dates are UTC days, because the log is kept in UTC.
 */
export function AuditFilterBar({
  filters,
  onQuery,
  onChange,
  meta,
  tenants,
}: {
  filters: AuditFilters;
  /** Typing in the search box. The page waits for a pause before it asks the server. */
  onQuery: (q: string) => void;
  onChange: (next: AuditFilters) => void;
  meta: AuditMeta | null;
  tenants: Tenant[];
}) {
  const t = useT();
  const categoryOf = useMemo(() => new Map((meta?.actions ?? []).map((a) => [a.action, a.category])), [meta]);
  const actionOptions = useMemo(
    () => [
      { value: "", label: t("superAdmin.audit.filters.anyAction", "Action: Any") },
      ...(meta?.actions ?? []).filter((a) => a.category === filters.category).map((a) => ({ value: a.action, label: a.label })),
    ],
    [meta, filters.category, t]
  );
  const count = activeFilterCount(filters);
  /** Phone only: the search box stays in view and the other filters open from a Filters button, so they do not push the table down. */
  const [more, setMore] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-2.5 px-3 py-3 sm:px-4 sm:py-3">
      <label className="flex h-11 min-w-0 flex-1 items-center max-sm:h-11 sm:h-10 sm:w-auto sm:min-w-[180px] gap-2.5 rounded-xl border border-[#BFD9CA] bg-white px-3.5 text-ink-muted transition-shadow focus-within:border-[#1E9E5A] focus-within:shadow-[0_0_0_4px_rgba(30,158,90,0.12)]">
        <Search size={17} aria-hidden="true" className="shrink-0" />
        <input
          type="search"
          value={filters.q}
          onChange={(e) => onQuery(e.target.value)}
          maxLength={100}
          aria-label={t("superAdmin.audit.filters.search", "Search the audit log")}
          placeholder={t("superAdmin.audit.filters.searchPlaceholder", "Search who, what, a tenant, a reason...")}
          className="min-w-0 flex-1 bg-transparent text-[14px] max-sm:text-[16px] text-ink outline-none placeholder:text-ink-muted"
        />
      </label>
      <button
        type="button"
        onClick={() => setMore((v) => !v)}
        aria-expanded={more}
        aria-controls="audit-filters-more"
        aria-label={t("superAdmin.audit.filters.toggle", "Filters")}
        className="relative inline-flex h-10 w-10 max-sm:h-11 max-sm:w-11 shrink-0 items-center justify-center rounded-xl border border-[#BFD9CA] bg-white text-ink sm:hidden"
      >
        <SlidersHorizontal size={16} aria-hidden="true" />
        {count > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#1E9E5A] px-1 text-[10px] font-semibold text-white">{count}</span>}
      </button>
      <div id="audit-filters-more" className={more ? "contents" : "hidden sm:contents"}>
      <FilterSelect
        label={t("superAdmin.audit.filters.tenant", "Tenant")}
        value={filters.tenantId}
        onChange={(tenantId) => onChange({ ...filters, tenantId })}
        options={[{ value: "", label: t("superAdmin.audit.filters.allTenants", "Tenant: All") }, ...tenants.map((x) => ({ value: x.id, label: x.name }))]}
        fixedWidth="w-full max-w-full sm:w-[160px]"
        rootClassName="w-full max-w-full sm:w-auto"
        toneClass={TONE}
        className={COMPACT}
      />
      <FilterSelect
        label={t("superAdmin.audit.filters.category", "Area")}
        value={filters.category}
        onChange={(category) => onChange(withCategory(filters, category, (a) => categoryOf.get(a)))}
        options={[{ value: "", label: t("superAdmin.audit.filters.anyCategory", "Area: All") }, ...(meta?.categories ?? []).map((c) => ({ value: c.key, label: c.label }))]}
        fixedWidth="w-full max-w-full sm:w-[150px]"
        rootClassName="w-full max-w-full sm:w-auto"
        toneClass={TONE}
        className={COMPACT}
      />
      {filters.category && (
        <FilterSelect
          label={t("superAdmin.audit.filters.action", "Action")}
          value={filters.action}
          onChange={(action) => onChange({ ...filters, action })}
          options={actionOptions}
          fixedWidth="w-full max-w-full sm:w-[200px]"
        rootClassName="w-full max-w-full sm:w-auto"
          toneClass={TONE}
          className={COMPACT}
        />
      )}
      <FilterSelect
        label={t("superAdmin.audit.filters.outcome", "Result")}
        value={filters.outcome}
        onChange={(outcome) => onChange({ ...filters, outcome })}
        options={[{ value: "", label: t("superAdmin.audit.filters.anyOutcome", "Result: All") }, ...(meta?.outcomes ?? []).map((o) => ({ value: o.key, label: o.label }))]}
        fixedWidth="w-full max-w-full sm:w-[130px]"
        rootClassName="w-full max-w-full sm:w-auto"
        toneClass={TONE}
        className={COMPACT}
      />
      <label className="flex shrink-0 items-center gap-2 text-[13px] max-sm:text-[15px] font-medium text-ink-muted max-sm:grid max-sm:w-full max-sm:grid-cols-[auto_minmax(0,1fr)] max-sm:gap-y-2">
        <Calendar size={16} className="text-[#1E9E5A]" aria-hidden="true" />
        <span className="sr-only">{t("superAdmin.audit.filters.from", "From (UTC date)")}</span>
        <input type="date" value={filters.dateFrom} max={filters.dateTo || undefined} onChange={(e) => onChange({ ...filters, dateFrom: e.target.value })} aria-label={t("superAdmin.audit.filters.from", "From (UTC date)")} className={DATE_INPUT} />
        <span aria-hidden="true">{t("superAdmin.audit.filters.to", "to")}</span>
        <input type="date" value={filters.dateTo} min={filters.dateFrom || undefined} onChange={(e) => onChange({ ...filters, dateTo: e.target.value })} aria-label={t("superAdmin.audit.filters.toLabel", "To (UTC date)")} className={DATE_INPUT} />
      </label>
      {filters.requestId && (
        <button
          type="button"
          onClick={() => onChange({ ...filters, requestId: "" })}
          className="inline-flex h-11 items-center gap-2 sm:h-10 rounded-xl border border-accent-violet-500/40 bg-white/70 px-3.5 text-[13px] max-sm:text-[15px] font-semibold text-accent-violet-600"
        >
          {t("superAdmin.audit.filters.oneRequest", "One request only")}
          <X size={15} aria-hidden="true" className="max-sm:text-[#dc2626]" />
        </button>
      )}
      {count > 0 && (
        <button
          type="button"
          onClick={() => onChange({ q: "", tenantId: "", category: "", action: "", outcome: "", dateFrom: "", dateTo: "", requestId: "" })}
          className="inline-flex h-11 items-center gap-2 sm:h-10 rounded-xl px-3 text-[13.5px] max-sm:text-[15px] font-semibold text-accent-violet-600 hover:underline"
        >
          {t("superAdmin.audit.filters.clear", "Clear filters")} ({count})
        </button>
      )}
      </div>
    </div>
  );
}
