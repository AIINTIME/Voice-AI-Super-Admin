"use client";

import { useMemo } from "react";
import { Calendar, Search, X } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { FilterSelect } from "@/app/components/founder/ui";
import type { AuditMeta } from "@/app/components/audit/audit-api";
import { activeFilterCount, withCategory, type AuditFilters } from "@/app/components/audit/audit-view";
import type { Tenant } from "@/app/components/tenants/tenant-api";

const TONE = "border-[#BFD9CA] bg-white text-ink";
const DATE_INPUT =
  "h-11 min-w-0 rounded-xl border border-[#BFD9CA] bg-white px-3 text-[13.5px] max-sm:w-full text-ink outline-none transition-shadow focus:border-[#1E9E5A] focus:shadow-[0_0_0_4px_rgba(30,158,90,0.12)]";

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

  return (
    <div className="flex flex-wrap items-center gap-2.5 px-3 py-3 sm:gap-3 sm:px-5 sm:py-4">
      <label className="flex h-11 w-full min-w-0 flex-1 items-center sm:w-auto sm:min-w-[220px] gap-2.5 rounded-xl border border-[#BFD9CA] bg-white px-3.5 text-ink-muted transition-shadow focus-within:border-[#1E9E5A] focus-within:shadow-[0_0_0_4px_rgba(30,158,90,0.12)]">
        <Search size={17} aria-hidden="true" className="shrink-0" />
        <input
          type="search"
          value={filters.q}
          onChange={(e) => onQuery(e.target.value)}
          maxLength={100}
          aria-label={t("superAdmin.audit.filters.search", "Search the audit log")}
          placeholder={t("superAdmin.audit.filters.searchPlaceholder", "Search who, what, a tenant, a reason...")}
          className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-muted"
        />
      </label>
      <FilterSelect
        label={t("superAdmin.audit.filters.tenant", "Tenant")}
        value={filters.tenantId}
        onChange={(tenantId) => onChange({ ...filters, tenantId })}
        options={[{ value: "", label: t("superAdmin.audit.filters.allTenants", "Tenant: All") }, ...tenants.map((x) => ({ value: x.id, label: x.name }))]}
        fixedWidth="w-full max-w-full sm:w-[190px]"
        rootClassName="w-full max-w-full sm:w-auto"
        toneClass={TONE}
      />
      <FilterSelect
        label={t("superAdmin.audit.filters.category", "Area")}
        value={filters.category}
        onChange={(category) => onChange(withCategory(filters, category, (a) => categoryOf.get(a)))}
        options={[{ value: "", label: t("superAdmin.audit.filters.anyCategory", "Area: All") }, ...(meta?.categories ?? []).map((c) => ({ value: c.key, label: c.label }))]}
        fixedWidth="w-full max-w-full sm:w-[210px]"
        rootClassName="w-full max-w-full sm:w-auto"
        toneClass={TONE}
      />
      {filters.category && (
        <FilterSelect
          label={t("superAdmin.audit.filters.action", "Action")}
          value={filters.action}
          onChange={(action) => onChange({ ...filters, action })}
          options={actionOptions}
          fixedWidth="w-full max-w-full sm:w-[260px]"
        rootClassName="w-full max-w-full sm:w-auto"
          toneClass={TONE}
        />
      )}
      <FilterSelect
        label={t("superAdmin.audit.filters.outcome", "Result")}
        value={filters.outcome}
        onChange={(outcome) => onChange({ ...filters, outcome })}
        options={[{ value: "", label: t("superAdmin.audit.filters.anyOutcome", "Result: All") }, ...(meta?.outcomes ?? []).map((o) => ({ value: o.key, label: o.label }))]}
        fixedWidth="w-full max-w-full sm:w-[160px]"
        rootClassName="w-full max-w-full sm:w-auto"
        toneClass={TONE}
      />
      <label className="flex items-center gap-2 text-[13px] font-medium text-ink-muted max-sm:grid max-sm:w-full max-sm:grid-cols-[auto_minmax(0,1fr)] max-sm:gap-y-2">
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
          className="inline-flex h-11 items-center gap-2 rounded-xl border border-accent-violet-500/40 bg-white/70 px-3.5 text-[13px] font-semibold text-accent-violet-600"
        >
          {t("superAdmin.audit.filters.oneRequest", "One request only")}
          <X size={15} aria-hidden="true" />
        </button>
      )}
      {count > 0 && (
        <button
          type="button"
          onClick={() => onChange({ q: "", tenantId: "", category: "", action: "", outcome: "", dateFrom: "", dateTo: "", requestId: "" })}
          className="inline-flex h-11 items-center gap-2 rounded-xl px-3 text-[13.5px] font-semibold text-accent-violet-600 hover:underline"
        >
          {t("superAdmin.audit.filters.clear", "Clear filters")} ({count})
        </button>
      )}
    </div>
  );
}
