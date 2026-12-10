"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Building2, ChevronLeft, ChevronRight, Eye, EyeClosed } from "lucide-react";
import { AdminAvatar, SearchField } from "@/app/components/agent-studio/controls";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { FilterSelect } from "@/app/components/founder/ui";
import { TopBar } from "@/app/components/layout/top-bar";
import { PasswordDialog } from "@/app/components/tenants/password-dialog";
import { TenantProfileDrawer } from "@/app/components/tenants/tenant-profile-drawer";
import { TenantStatusPill } from "@/app/components/tenants/tenant-status-pill";
import {
  TENANT_DB_STATUSES,
  TENANT_DB_STATUS_LABEL,
  listTenants,
  saveTenant,
  type IssuedPassword,
  type Tenant,
  type TenantChanges,
  type TenantDbStatus,
} from "@/app/components/tenants/tenant-api";

type StatusFilter = "all" | TenantDbStatus;

/** Header cell. */
// The card grows with its rows and the page's one scroll box scrolls them. No blur here: a blurred header square-cuts the rounded corners of the card.
const TH = "bg-[#f4faf7] py-3.5 font-bold shadow-[inset_0_-1px_0_rgba(19,43,32,0.1)] first:rounded-tl-2xl last:rounded-tr-2xl";

/** Column widths shared by the header table and the row table. */
function ColGroup() {
  return (
    <colgroup>
      <col className="w-[30%]" />
      <col className="w-[20%]" />
      <col />
      <col className="w-[132px]" />
      <col className="w-[116px]" />
    </colgroup>
  );
}

/** Rows per page the Super Admin can pick. The list is read in one go, so the paging is done here. */
const PAGE_SIZES = [10, 25, 50, 100];
const DEFAULT_PAGE_SIZE = 10;

/** The page numbers to show: the first, the last, and the pages around the current one, with a gap marker where numbers are skipped. */
function pageItems(current: number, count: number): (number | "gap")[] {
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

const rowBtn =
  "group flex h-10 items-center gap-2 rounded-xl border px-4 text-[13.5px] [@media(pointer:coarse)]:h-11 font-semibold transition-all duration-200 hover:-translate-y-px focus-visible:-translate-y-px";

/**
 * Super Admin > Manage Tenants. Every tenant on the platform, read from the database. Tenants sign up on their own, so
 * there is no create or delete here. The list is read only. The Super Admin opens a tenant (View), stages a new status
 * and or a new password there, and presses Save changes. Only then is anything applied. A new password is shown once.
 */
export default function ManageTenantsPage() {
  const t = useT();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [viewId, setViewId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** The password just saved, with the tenant it belongs to. Held only until the dialog is closed. */
  const [revealed, setRevealed] = useState<{ issued: IssuedPassword; tenantName: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [page, setPage] = useState(1);
  const scrollRef = useRef<HTMLElement>(null);

  const load = useCallback(async () => {
    try {
      setTenants(await listTenants());
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : t("superAdmin.tenants.loadFailed", "Could not load tenants."));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const byStatus = Object.fromEntries(TENANT_DB_STATUSES.map((s) => [s, tenants.filter((x) => x.status === s).length])) as Record<TenantDbStatus, number>;
    return { all: tenants.length, ...byStatus };
  }, [tenants]);

  const q = query.trim().toLowerCase();
  const visible = tenants.filter((x) => {
    if (status !== "all" && x.status !== status) return false;
    return !q || x.name.toLowerCase().includes(q) || (x.admin_name ?? "").toLowerCase().includes(q) || (x.admin_email ?? "").toLowerCase().includes(q) || x.id.toLowerCase().includes(q);
  });
  const viewing = tenants.find((x) => x.id === viewId);

  // Paging. The page is kept inside the range, so a list that shrinks (a filter, a reload) never leaves the view on an empty page.
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const current = Math.min(page, pageCount);
  const first = (current - 1) * pageSize;
  const rows = visible.slice(first, first + pageSize);
  const goTo = (next: number) => {
    setPage(Math.min(Math.max(1, next), pageCount));
    scrollRef.current?.scrollTo({ top: 0 });
  };

  const closePanel = () => {
    setViewId(null);
    setSaveError(null);
  };

  // Applies everything staged in the panel in one request. Until this runs, nothing has changed anywhere.
  const save = async (tenant: Tenant, changes: TenantChanges) => {
    setSaving(true);
    setSaveError(null);
    try {
      const result = await saveTenant(tenant.id, changes);
      setTenants((all) => all.map((x) => (x.id === result.tenant.id ? result.tenant : x)));
      setNotice(`${t("superAdmin.tenants.saved", "Saved")} ${tenant.name}.`);
      if (result.password) setRevealed({ issued: result.password, tenantName: tenant.name });
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : t("superAdmin.tenants.saveFailed", "Could not save the changes."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="sa-page flex min-h-0 flex-1 flex-col">
      <TopBar
        rightClassName="max-sm:shrink-0 sm:w-auto sm:max-w-full sm:shrink-0"
        title={t("superAdmin.tenants.title", "Manage Tenants")}
        subtitle={t("superAdmin.tenants.subtitle", "Every tenant on the platform. Set its status, view its profile, or create a new tenant.")}
        icon={<Building2 size={22} strokeWidth={2} />}
        center={
          <SearchField
            value={query}
            onChange={(v) => {
              setQuery(v);
              setPage(1);
            }}
            placeholder={t("superAdmin.tenants.search2", "Search tenant, admin, email or billing ID")}
            className="h-10 w-full rounded-2xl sm:h-[52px]"
          />
        }
        actions={
          <>
            <FilterSelect
              label={t("superAdmin.tenants.filterStatus", "Status")}
              value={status}
              onChange={(v) => {
                setStatus(v as StatusFilter);
                setPage(1);
              }}
              fixedWidth="w-[132px] max-w-full sm:w-[190px]"
              rootClassName="sm:w-auto"
              tall
              options={[
                { value: "all", label: `${t("superAdmin.tenants.allStatuses", "All statuses")} (${counts.all})` },
                ...TENANT_DB_STATUSES.map((s) => ({ value: s, label: `${TENANT_DB_STATUS_LABEL[s]} (${counts[s]})` })),
              ]}
            />
          </>
        }
      />
      <section ref={scrollRef} aria-label={t("superAdmin.tenants.label", "Tenants")} className="sa-scroll scrollbar-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-2.5 sm:p-4">
        <div className="mx-auto flex w-full max-w-[1760px] shrink-0 flex-col gap-3 sm:gap-4">
        {notice && (
          <div role="status" className="flex shrink-0 items-center justify-between gap-3 rounded-2xl border border-status-success/30 bg-status-success-bg/70 px-4 py-3 text-[13px] text-ink">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="shrink-0 text-xs font-semibold text-accent-violet-600 hover:underline">
              {t("common.dismiss", "Dismiss")}
            </button>
          </div>
        )}

        {loadError && (
          <div role="alert" className="flex shrink-0 items-center justify-between gap-3 rounded-2xl border border-status-danger/30 bg-status-danger-bg/70 px-4 py-3 text-[13px] text-ink">
            <span>{loadError}</span>
            <button type="button" onClick={() => void load()} className="shrink-0 text-xs font-semibold text-accent-violet-600 hover:underline">
              {t("superAdmin.tenants.retry", "Try again")}
            </button>
          </div>
        )}

        {/* The card is as tall as the rows of this page. The page's one scroll box scrolls them; the column headings stay at its top and the count and page controls stay in the bar under it. */}
        <div className="tenants-card isolate flex shrink-0 flex-col overflow-clip rounded-2xl border border-white bg-white/70 shadow-[0_6px_18px_rgba(41,123,85,0.07)]">
          {/* The header sits outside the scroll area, so the scrollbar starts just below it. Its own (invisible) scrollbar keeps the columns lined up with the rows. */}
          <div className="tenants-head shrink-0 overflow-hidden pr-2">
            <table className="w-full table-fixed border-collapse text-sm">
              <ColGroup />
              <thead>
                <tr className="text-left text-[14px] text-ink">
                  <th scope="col" className={cn(TH, "px-4")}>{t("superAdmin.tenants.col.tenant", "Tenant")}</th>
                  <th scope="col" className={cn(TH, "px-3")}>{t("superAdmin.tenants.col.admin", "Admin")}</th>
                  <th scope="col" className={cn(TH, "px-3")}>{t("superAdmin.tenants.col.email", "Email")}</th>
                  <th scope="col" className={cn(TH, "px-3 text-center")}>{t("superAdmin.tenants.col.status", "Status")}</th>
                  <th scope="col" className={cn(TH, "px-3 text-center")}>{t("superAdmin.tenants.col.actions", "Action")}</th>
                </tr>
              </thead>
            </table>
          </div>
          <div className="tenants-body flex-auto overflow-x-hidden pb-1 pl-0 pr-2">
            <table role="table" className="w-full table-fixed border-collapse text-sm">
              <ColGroup />
              <tbody role="rowgroup">
                {rows.map((tenant) => (
                  <tr key={tenant.id} role="row" className="border-b border-ink/10 transition-colors duration-150 last:border-b-0 hover:bg-white/80">
                    <td role="cell" className="px-4 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <AdminAvatar name={tenant.name} />
                        <span className="truncate font-semibold text-ink" title={tenant.name}>
                          {tenant.name}
                        </span>
                      </div>
                    </td>
                    <td role="cell" data-label={t("superAdmin.tenants.col.admin", "Admin")} className="max-w-0 truncate px-3 py-3 text-ink" title={tenant.admin_name ?? undefined}>
                      {tenant.admin_name ?? t("superAdmin.tenants.profile.notSet", "Not set")}
                    </td>
                    <td role="cell" data-label={t("superAdmin.tenants.col.email", "Email")} className="max-w-0 truncate px-3 py-3 text-ink-muted" title={tenant.admin_email ?? undefined}>
                      {tenant.admin_email ?? t("superAdmin.tenants.profile.notSet", "Not set")}
                    </td>
                    <td role="cell" className="whitespace-nowrap px-3 py-3 text-center">
                      <TenantStatusPill status={tenant.status} />
                    </td>
                    <td role="cell" className="px-3 py-3">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => setViewId(tenant.id)}
                          aria-label={`${t("superAdmin.tenants.view", "View")} ${tenant.name}`}
                          className={cn(rowBtn, "border-accent-violet-500/25 bg-white/60 text-[#345746] hover:border-accent-violet-500")}
                        >
                          {/* Eye stays closed until the pointer or keyboard focus reaches the button. */}
                          <span className="relative h-4 w-4 shrink-0" aria-hidden="true">
                            <EyeClosed size={16} className="absolute inset-0 transition-opacity duration-200 group-hover:opacity-0 group-focus-visible:opacity-0" />
                            <Eye size={16} className="absolute inset-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100" />
                          </span>
                          {t("superAdmin.tenants.view", "View")}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {loading && <p className="px-4 py-12 text-center text-[14px] text-ink-muted">{t("superAdmin.tenants.loading", "Loading tenants...")}</p>}
            {!loading && !loadError && visible.length === 0 && (
              <p className="px-4 py-12 text-center text-[14px] font-semibold text-ink">
                {tenants.length === 0 ? t("superAdmin.tenants.none", "No tenants yet.") : t("superAdmin.tenants.empty", "No tenants match these filters.")}
              </p>
            )}
          </div>
        </div>
        </div>
      </section>

      {/* Fixed at the bottom of the page: it does not scroll with the rows. The count on the left, the page controls on the right. */}
      <footer className="shrink-0 border-t border-ink/10 bg-white/60 px-3 py-2.5 sm:px-4">
        <div className="mx-auto flex w-full max-w-[1760px] flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p aria-live="polite" className="min-w-0 text-[12.5px] text-ink-muted max-sm:flex-1">
            {visible.length === 0
              ? `${t("superAdmin.support.showing", "Showing")} 0 ${t("superAdmin.support.of", "of")} ${tenants.length} ${t("superAdmin.tenants.tenants", "tenants")}`
              : `${t("superAdmin.support.showing", "Showing")} ${first + 1}-${first + rows.length} ${t("superAdmin.support.of", "of")} ${visible.length} ${t("superAdmin.tenants.tenants", "tenants")}${visible.length !== tenants.length ? ` (${tenants.length} ${t("superAdmin.tenants.inTotal", "in total")})` : ""}`}
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:contents">
            <label className="flex shrink-0 items-center gap-2 text-[12.5px] text-ink-muted">
              <span className="max-sm:hidden">{t("superAdmin.tenants.rowsPerPage", "Rows per page")}</span>
          <span className="sm:hidden">{t("superAdmin.tenants.rowsShort", "Rows")}</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="h-9 rounded-full border border-white bg-white/80 px-3 text-[13px] font-semibold text-ink outline-none focus-visible:ring-2 focus-visible:ring-[#1E9E5A]/40 [@media(pointer:coarse)]:h-11"
              >
                {PAGE_SIZES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <nav aria-label={t("superAdmin.tenants.pagination", "Tenant pages")} className="flex flex-wrap items-center gap-1 max-sm:w-full max-sm:justify-center">
              <button
                type="button"
                onClick={() => goTo(current - 1)}
                disabled={current <= 1}
                aria-label={t("superAdmin.tenants.prevPage", "Previous page")}
                className={cn(pageBtn, "border-white bg-white/70 text-[#345746] hover:bg-white")}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              {pageItems(current, pageCount).map((item, i) =>
                item === "gap" ? (
                  <span key={`gap-${i}`} aria-hidden="true" className="px-1 text-[13px] text-ink-muted">
                    ...
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    onClick={() => goTo(item)}
                    aria-label={`${t("superAdmin.tenants.page", "Page")} ${item}`}
                    aria-current={item === current ? "page" : undefined}
                    className={cn(
                      pageBtn,
                      item === current ? "border-transparent bg-gradient-to-br from-[#297b55] to-[#2db46e] text-white shadow-[0_6px_14px_rgba(41,123,85,0.28)]" : "border-white bg-white/70 text-[#345746] hover:bg-white"
                    )}
                  >
                    {item}
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => goTo(current + 1)}
                disabled={current >= pageCount}
                aria-label={t("superAdmin.tenants.nextPage", "Next page")}
                className={cn(pageBtn, "border-white bg-white/70 text-[#345746] hover:bg-white")}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </nav>
          </div>
        </div>
      </footer>

      <TenantProfileDrawer
        tenant={viewing}
        onClose={closePanel}
        onSave={(changes) => viewing && void save(viewing, changes)}
        saving={saving}
        error={saveError}
      />

      <PasswordDialog issued={revealed?.issued ?? null} tenantName={revealed?.tenantName ?? ""} onClose={() => setRevealed(null)} />
    </div>
  );
}
