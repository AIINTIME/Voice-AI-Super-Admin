"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, RefreshCw } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { filterActivity, pageOf } from "@/app/components/audit/activity-query";
import { AuditDrawer } from "@/app/components/audit/audit-drawer";
import { AuditFilterBar } from "@/app/components/audit/audit-filters";
import { AuditTable } from "@/app/components/audit/audit-table";
import type { AuditRow } from "@/app/components/audit/audit-api";
import { AUDIT_PAGE_SIZE, defaultFilters, filtersQuery, type AuditFilters } from "@/app/components/audit/audit-view";
import { TopBar } from "@/app/components/layout/top-bar";
import { listTenants, type Tenant } from "@/app/components/tenants/tenant-api";
import { TenantSwitcher, tenantItems, type SwitcherItem } from "@/app/components/tenants/tenant-switcher";
import { BlueButton } from "@/app/components/ui/blue-button";
import { PaginationBar } from "@/app/components/ui/pagination-bar";
import { ACTIVITY_META, buildTenantsActivity } from "@/app/mockup-data/tenants-activity";

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * Platform > Tenants Activity. What was done for each tenant, newest first, in the same table, filter bar, detail panel and page bar as Audit Logs.
 * The tenants are real: the header picker lists the tenants from GET /tenants, like the other pages. The activity records are sample data
 * (app/mockup-data/tenants-activity.ts), spread over those tenants, and the filters are applied here by activity-query.ts. The tenant is picked in the header
 * (the picker of the Tokens, Modules and Studio Controls pages); the filter bar has no tenant filter of its own.
 */
export default function TenantActivityPage() {
  const t = useT();
  const [filters, setFilters] = useState<AuditFilters>(() => defaultFilters());
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [tenantsState, setTenantsState] = useState<{ reload: number; error: string | null } | null>(null);
  /** Bumped by Refresh and Try again: the tenants are read again and the sample records are laid out again from the new time. */
  const [reload, setReload] = useState(0);
  const [stamp, setStamp] = useState(() => new Date());
  const [selected, setSelected] = useState<AuditRow | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  /** The page being looked at, with the filters it belongs to: new filters start again at page 1. */
  const [pageAt, setPageAt] = useState<{ key: string; page: number }>({ key: "", page: 1 });

  const tenantsLoading = tenantsState === null || tenantsState.reload !== reload;
  const tenantsError = !tenantsLoading ? (tenantsState?.error ?? null) : null;

  useEffect(() => {
    let cancelled = false;
    listTenants()
      .then((list) => {
        if (cancelled) return;
        setTenants(list);
        setTenantsState({ reload, error: null });
      })
      .catch((e) => !cancelled && setTenantsState({ reload, error: messageOf(e, t("superAdmin.tenants.loadFailed", "Could not load tenants.")) }));
    return () => {
      cancelled = true;
    };
  }, [reload, t]);

  const records = useMemo(() => buildTenantsActivity(tenants, stamp), [tenants, stamp]);
  const key = filtersQuery(filters);
  const matches = useMemo(() => filterActivity(records, filters), [records, filters]);
  const { rows: pageRows, page: current } = pageOf(matches, pageAt.key === key ? pageAt.page : 1, AUDIT_PAGE_SIZE);

  // The header picker: the sample tenants, with "All tenants" first. The tag and the email under each name are the ones the other pickers show.
  const items = useMemo<SwitcherItem[]>(
    () => [
      { id: "all", name: t("superAdmin.tenantActivity.allTenants", "All tenants"), detail: t("superAdmin.tenantActivity.everyTenant", "Every tenant") },
      ...tenantItems(tenants, t("superAdmin.tenants.profile.notSet", "Not set")),
    ],
    [tenants, t]
  );

  const goTo = (next: number) => {
    setPageAt({ key, page: next });
    scrollRef.current?.scrollTo({ top: 0 });
  };

  return (
    <div className="sa-page flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("superAdmin.tenantActivity.title", "Tenants Activity")}
        subtitle={t("superAdmin.tenantActivity.subtitle", "What was done for each tenant: status, passwords, modules, access and credits.")}
        icon={<Activity size={22} strokeWidth={2} />}
        center={
          <TenantSwitcher
            items={items}
            value={filters.tenantId || "all"}
            onChange={(id) => setFilters((f) => ({ ...f, tenantId: id === "all" ? "" : id }))}
            loading={tenantsLoading}
            label={t("superAdmin.tenantActivity.pickTenant", "Choose a tenant")}
          />
        }
        actions={
          <BlueButton
            variant="outline"
            onClick={() => {
              setStamp(new Date());
              setReload((n) => n + 1);
            }}
            disabled={tenantsLoading}
            title={t("superAdmin.audit.refreshHint", "Read the log again")}>
            <RefreshCw size={16} aria-hidden="true" className={tenantsLoading ? "animate-spin motion-reduce:animate-none" : ""} />
            {t("superAdmin.audit.refresh", "Refresh")}
          </BlueButton>
        }
      />
      <div className="flex min-h-0 flex-1 flex-col px-2.5 pb-3 pt-3 sm:px-4 sm:pb-3 sm:pt-3">
        <div className="mx-auto flex min-h-0 w-full max-w-[1760px] flex-1 flex-col gap-3">
          <section aria-label={t("superAdmin.tenantActivity.list", "Tenants activity")} data-search-target="activity-table" className="flex min-h-0 min-w-0 flex-1 flex-col rounded-[22px] bg-white/90 shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]">
            {/* Fixed: the filters stay at the top of the card. On a phone or a short window they get their own scroll, so they never push the table out. */}
            <div className="scrollbar-thin shrink-0 border-b border-ink/10 max-sm:max-h-[28dvh] max-sm:overflow-y-auto max-sm:pb-1.5 [@media(max-height:640px)]:max-h-[40dvh] [@media(max-height:640px)]:overflow-y-auto">
              <AuditFilterBar filters={filters} onQuery={(q) => setFilters((f) => ({ ...f, q }))} onChange={setFilters} meta={ACTIVITY_META} />
            </div>

            {/* The one scroll box: only the rows move. */}
            <div ref={scrollRef} className="sa-scroll flex flex-col">
              {tenantsLoading && <p role="status" className="px-5 py-12 text-center text-[14px] max-sm:text-[16px] text-ink-muted">{t("superAdmin.tenantActivity.loading", "Loading tenants activity...")}</p>}
              {tenantsError && (
                <div role="alert" className="flex flex-col items-center gap-3 px-5 py-12 text-center">
                  <p className="text-[14px] max-sm:text-[16px] font-semibold text-status-danger-text">{tenantsError}</p>
                  <BlueButton variant="outline" onClick={() => setReload((n) => n + 1)}>{t("superAdmin.tenantActivity.retry", "Try again")}</BlueButton>
                </div>
              )}
              {!tenantsLoading && !tenantsError && matches.length === 0 && (
                <p className="px-5 py-12 text-center text-[14px] max-sm:text-[16px] font-semibold text-ink">{t("superAdmin.tenantActivity.empty", "No activity matches these filters.")}</p>
              )}
              {!tenantsLoading && matches.length > 0 && <AuditTable rows={pageRows} meta={ACTIVITY_META} onView={setSelected} serialFrom={(current - 1) * AUDIT_PAGE_SIZE + 1} />}
            </div>

            {!tenantsLoading && matches.length > 0 && (
              <div className="shrink-0 rounded-b-[22px] border-t border-ink/10 bg-white/70 px-3 py-2 sm:px-5 sm:py-2">
                <PaginationBar
                  total={matches.length}
                  totalAll={matches.length}
                  page={current}
                  pageSize={AUDIT_PAGE_SIZE}
                  onPage={goTo}
                  exactTotal={matches.length}
                  noun={t("superAdmin.audit.rowsNoun", "rows")}
                  label={t("superAdmin.tenantActivity.pagination", "Tenants activity pages")}
                />
              </div>
            )}
          </section>
        </div>
      </div>

      <AuditDrawer row={selected} meta={ACTIVITY_META} onClose={() => setSelected(null)} onRequest={(requestId) => { setSelected(null); setFilters((f) => ({ ...f, requestId })); }} />
    </div>
  );
}
