"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, Eye, X } from "lucide-react";
import { AdminAvatar, FieldSelect, SearchField } from "@/app/components/agent-studio/controls";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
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

/** Header cell: stays at the top while the list scrolls. The line under it is a shadow, because borders do not stick. */
// No sticky or blur here: the page scrolls as a whole now, and a blurred sticky header square-cuts the rounded corners of the card.
const TH = "bg-[#f4faf7] py-3 font-medium shadow-[inset_0_-1px_0_rgba(19,43,32,0.1)] first:rounded-tl-2xl last:rounded-tr-2xl";

const rowBtn =
  "flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all duration-200 hover:-translate-y-px";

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
  const filtersOn = q !== "" || status !== "all";
  const viewing = tenants.find((x) => x.id === viewId);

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
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("superAdmin.tenants.title", "Manage Tenants")}
        subtitle={t("superAdmin.tenants.subtitle", "Every tenant on the platform. Set its status, view its profile, or create a new tenant.")}
        icon={<Building2 size={22} strokeWidth={2} />}
        center={
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder={t("superAdmin.tenants.search2", "Search tenant, admin, email or billing ID")}
            className="h-[52px] w-full rounded-2xl"
          />
        }
        actions={
          <>
            <FieldSelect
              label={t("superAdmin.tenants.filterStatus", "Status")}
              value={status}
              onChange={(v) => setStatus(v as StatusFilter)}
              options={[
                { value: "all", label: `${t("superAdmin.tenants.allStatuses", "All statuses")} (${counts.all})` },
                ...TENANT_DB_STATUSES.map((s) => ({ value: s, label: `${TENANT_DB_STATUS_LABEL[s]} (${counts[s]})` })),
              ]}
              className="w-[210px] [&_select]:h-[52px] [&_select]:rounded-2xl"
            />
            {filtersOn && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setStatus("all");
                }}
                className="flex h-[52px] items-center gap-1 rounded-full border border-accent-violet-500/25 bg-white/60 px-3.5 text-xs font-medium text-[#345746] transition-all duration-200 hover:-translate-y-px hover:border-accent-violet-500"
              >
                <X size={12} aria-hidden="true" />
                {t("superAdmin.support.clear", "Clear filters")}
              </button>
            )}
          </>
        }
      />
      <section aria-label={t("superAdmin.tenants.label", "Tenants")} className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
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

        {/* The card takes all the height that is left. The list scrolls inside it; the header and the count stay in view. */}
        <div className="isolate flex min-h-[280px] flex-1 flex-col overflow-hidden rounded-2xl border border-white bg-white/70 shadow-[0_6px_18px_rgba(41,123,85,0.07)]">
          <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
            <table className="w-full min-w-[920px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs text-ink-muted">
                  <th scope="col" className={cn(TH, "w-[28%] px-4")}>{t("superAdmin.tenants.col.tenant", "Tenant")}</th>
                  <th scope="col" className={cn(TH, "w-[18%] px-3")}>{t("superAdmin.tenants.col.admin", "Admin")}</th>
                  <th scope="col" className={cn(TH, "w-[26%] px-3")}>{t("superAdmin.tenants.col.email", "Email")}</th>
                  <th scope="col" className={cn(TH, "w-[16%] px-3")}>{t("superAdmin.tenants.col.status", "Status")}</th>
                  <th scope="col" className={cn(TH, "w-[12%] px-3")}>
                    <span className="sr-only">{t("superAdmin.tenants.col.actions", "Actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((tenant) => (
                  <tr key={tenant.id} className="border-b border-ink/10 transition-colors duration-150 last:border-b-0 hover:bg-white/80">
                    <td className="px-4 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <AdminAvatar name={tenant.name} />
                        <span className="truncate font-semibold text-ink" title={tenant.name}>
                          {tenant.name}
                        </span>
                      </div>
                    </td>
                    <td className="max-w-0 truncate px-3 py-3 text-ink" title={tenant.admin_name ?? undefined}>
                      {tenant.admin_name ?? t("superAdmin.tenants.profile.notSet", "Not set")}
                    </td>
                    <td className="max-w-0 truncate px-3 py-3 text-ink-muted" title={tenant.admin_email ?? undefined}>
                      {tenant.admin_email ?? t("superAdmin.tenants.profile.notSet", "Not set")}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <TenantStatusPill status={tenant.status} />
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setViewId(tenant.id)}
                          aria-label={`${t("superAdmin.tenants.view", "View")} ${tenant.name}`}
                          className={cn(rowBtn, "border-accent-violet-500/25 bg-white/60 text-[#345746] hover:border-accent-violet-500")}
                        >
                          <Eye size={13} aria-hidden="true" />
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
          <p aria-live="polite" className="shrink-0 border-t border-ink/10 px-4 py-2.5 text-[12.5px] text-ink-muted">
            {t("superAdmin.support.showing", "Showing")} {visible.length} {t("superAdmin.support.of", "of")} {tenants.length} {t("superAdmin.tenants.tenants", "tenants")}
          </p>
        </div>
      </section>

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
