"use client";

import { useMemo, useState } from "react";
import { Eye, Plus, Trash2, X } from "lucide-react";
import { BlueButton } from "@/super-admin/components/ui/blue-button";
import { AdminAvatar, FieldSelect, SearchField, ToneSelect } from "@/super-admin/components/agent-studio/controls";
import type { AdminAccount, AdminStatus } from "@/super-admin/components/agent-studio/types";
import { useSuperAdmin } from "@/super-admin/components/context/super-admin-context";
import { TICKETS_STORE_KEY } from "@/super-admin/components/customer-support/ticket-model";
import type { SupportTicket } from "@/super-admin/components/customer-support/types";
import { useT } from "@/super-admin/lib/i18n/language-provider";
import { cn } from "@/super-admin/lib/utils";
import { SAMPLE_TICKETS } from "@/super-admin/mockup-data/customer-support";
import { LINKED_NUMBERS } from "@/super-admin/mockup-data/linked-numbers";
import { DeleteTenantDialog } from "@/super-admin/components/tenants/delete-tenant-dialog";
import { TenantFormDialog, type NewTenant } from "@/super-admin/components/tenants/tenant-form-dialog";
import { TenantProfileDrawer } from "@/super-admin/components/tenants/tenant-profile-drawer";
import { TENANT_STATUSES, TENANT_STATUS_LABEL, TENANT_STATUS_TONE } from "@/super-admin/components/tenants/tenant-status";

type StatusFilter = "all" | AdminStatus;

/** Header cell: stays at the top while the list scrolls. The line under it is a shadow, because borders do not stick. */
const TH = "sticky top-0 z-10 bg-[#f4faf7]/95 py-3 font-medium shadow-[inset_0_-1px_0_rgba(19,43,32,0.1)] backdrop-blur";

const rowBtn =
  "flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all duration-200 hover:-translate-y-px";

/**
 * Super Admin > Manage Tenants. Every tenant (client workspace) on the platform. Set a tenant's status (Trial, Active,
 * Suspended, Offboarding), view its full profile, create a tenant with its first admin login, or delete one. It is the
 * same list as the tenant picker in the top bar. A Suspended or Offboarding tenant has all of its options switched off
 * and locked on the permission pages. Frontend only: sample data held in memory.
 */
export function SuperAdminTenants() {
  const t = useT();
  const { admins, entries, setAdminStatus, addAdmin, removeAdmin } = useSuperAdmin();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [viewId, setViewId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AdminAccount | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const counts = useMemo(() => {
    const byStatus = Object.fromEntries(TENANT_STATUSES.map((s) => [s, admins.filter((a) => a.status === s).length])) as Record<AdminStatus, number>;
    return { all: admins.length, ...byStatus };
  }, [admins]);

  const q = query.trim().toLowerCase();
  const visible = admins.filter((a) => {
    if (status !== "all" && a.status !== status) return false;
    return !q || a.workspace.toLowerCase().includes(q) || a.name.toLowerCase().includes(q) || (a.email ?? "").toLowerCase().includes(q) || (a.billingEmail ?? "").toLowerCase().includes(q) || (a.billingId ?? "").toLowerCase().includes(q);
  });
  const filtersOn = q !== "" || status !== "all";

  const tickets = (entries[TICKETS_STORE_KEY]?.saved as SupportTicket[] | undefined) ?? SAMPLE_TICKETS;
  const viewing = admins.find((a) => a.id === viewId);
  const statusOptions = TENANT_STATUSES.map((s) => ({ value: s, label: TENANT_STATUS_LABEL[s] }));

  const create = (input: NewTenant) => {
    const tenant = addAdmin(input);
    setCreateOpen(false);
    setNotice(`${t("superAdmin.tenants.created", "Created")} ${tenant.workspace}. ${t("superAdmin.tenants.createdNote3", "The password was not saved. Give it to the tenant admin through a secure channel.")}`);
  };
  const remove = (tenant: AdminAccount) => {
    removeAdmin(tenant.id);
    setDeleting(null);
    setViewId((id) => (id === tenant.id ? null : id));
    setNotice(`${t("superAdmin.tenants.deleted", "Deleted")} ${tenant.workspace}.`);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <section aria-label={t("superAdmin.tenants.label", "Tenants")} className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <div className="shrink-0 rounded-2xl border border-white bg-white/70 p-4 shadow-[0_6px_18px_rgba(41,123,85,0.07)]">
          <div className="flex flex-wrap items-center gap-3">
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder={t("superAdmin.tenants.search", "Search tenant, admin, email or billing ID")}
              className="w-full min-w-[200px] sm:w-auto sm:flex-1"
            />
            <FieldSelect
              label={t("superAdmin.tenants.filterStatus", "Status")}
              value={status}
              onChange={(v) => setStatus(v as StatusFilter)}
              options={[
                { value: "all", label: `${t("superAdmin.tenants.allStatuses", "All statuses")} (${counts.all})` },
                ...TENANT_STATUSES.map((s) => ({ value: s, label: `${TENANT_STATUS_LABEL[s]} (${counts[s]})` })),
              ]}
              className="w-[200px]"
            />
            <BlueButton onClick={() => setCreateOpen(true)} className="h-10 shrink-0 whitespace-nowrap">
              <Plus size={15} aria-hidden="true" />
              {t("superAdmin.tenants.create", "Create tenant")}
            </BlueButton>
            {filtersOn && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setStatus("all");
                }}
                className="flex h-10 items-center gap-1 rounded-full border border-accent-violet-500/25 bg-white/60 px-3.5 text-xs font-medium text-[#345746] transition-all duration-200 hover:-translate-y-px hover:border-accent-violet-500"
              >
                <X size={12} aria-hidden="true" />
                {t("superAdmin.support.clear", "Clear filters")}
              </button>
            )}
          </div>
        </div>

        {notice && (
          <div role="status" className="flex shrink-0 items-center justify-between gap-3 rounded-2xl border border-status-success/30 bg-status-success-bg/70 px-4 py-3 text-[13px] text-ink">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="shrink-0 text-xs font-semibold text-accent-violet-600 hover:underline">
              {t("common.dismiss", "Dismiss")}
            </button>
          </div>
        )}

        {/* The card takes all the height that is left. The list scrolls inside it; the header and the count stay in view. */}
        <div className="flex min-h-[280px] flex-1 flex-col overflow-hidden rounded-2xl border border-white bg-white/70 shadow-[0_6px_18px_rgba(41,123,85,0.07)]">
          <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
            <table className="w-full min-w-[920px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs text-ink-muted">
                  <th scope="col" className={cn(TH, "w-[28%] px-4")}>{t("superAdmin.tenants.col.tenant", "Tenant")}</th>
                  <th scope="col" className={cn(TH, "w-[18%] px-3")}>{t("superAdmin.tenants.col.admin", "Admin")}</th>
                  <th scope="col" className={cn(TH, "w-[26%] px-3")}>{t("superAdmin.tenants.col.email", "Email")}</th>
                  <th scope="col" className={cn(TH, "w-[14%] px-3")}>{t("superAdmin.tenants.col.status", "Status")}</th>
                  <th scope="col" className={cn(TH, "w-[14%] px-3")}>
                    <span className="sr-only">{t("superAdmin.tenants.col.actions", "Actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((admin) => (
                  <tr key={admin.id} className="border-b border-ink/10 transition-colors duration-150 last:border-b-0 hover:bg-white/80">
                    <td className="px-4 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <AdminAvatar name={admin.workspace} />
                        <span className="truncate font-semibold text-ink" title={admin.workspace}>
                          {admin.workspace}
                        </span>
                      </div>
                    </td>
                    <td className="max-w-0 truncate px-3 py-3 text-ink" title={admin.name}>
                      {admin.name}
                    </td>
                    <td className="max-w-0 truncate px-3 py-3 text-ink-muted" title={admin.email}>
                      {admin.email ?? t("superAdmin.tenants.profile.notSet", "Not set")}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <ToneSelect
                        value={admin.status}
                        options={statusOptions}
                        tone={TENANT_STATUS_TONE[admin.status]}
                        label={`${admin.workspace}: ${t("superAdmin.tenants.col.status", "Status")}`}
                        onChange={(next) => setAdminStatus(admin.id, next as AdminStatus)}
                      />
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setViewId(admin.id)}
                          aria-label={`${t("superAdmin.tenants.view", "View")} ${admin.workspace}`}
                          className={cn(rowBtn, "border-accent-violet-500/25 bg-white/60 text-[#345746] hover:border-accent-violet-500")}
                        >
                          <Eye size={13} aria-hidden="true" />
                          {t("superAdmin.tenants.view", "View")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleting(admin)}
                          aria-label={`${t("superAdmin.tenants.delete.button", "Delete")} ${admin.workspace}`}
                          className={cn(rowBtn, "border-[#ef4444]/45 bg-white/60 text-[#dc2626] hover:border-[#ef4444] hover:bg-[#ef4444]/10")}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          {t("superAdmin.tenants.delete.button", "Delete")}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visible.length === 0 && (
              <p className="px-4 py-12 text-center text-[14px] font-semibold text-ink">{t("superAdmin.tenants.empty", "No tenants match these filters.")}</p>
            )}
          </div>
          <p aria-live="polite" className="shrink-0 border-t border-ink/10 px-4 py-2.5 text-[12.5px] text-ink-muted">
            {t("superAdmin.support.showing", "Showing")} {visible.length} {t("superAdmin.support.of", "of")} {admins.length} {t("superAdmin.tenants.tenants", "tenants")}
          </p>
        </div>
      </section>

      <TenantFormDialog open={createOpen} tenants={admins} onClose={() => setCreateOpen(false)} onCreate={create} />

      <TenantProfileDrawer
        tenant={viewing}
        tickets={viewing ? tickets.filter((x) => x.adminId === viewing.id) : []}
        numbers={(viewing && LINKED_NUMBERS[viewing.id]) || []}
        onClose={() => setViewId(null)}
        onStatus={(next) => viewing && setAdminStatus(viewing.id, next)}
        onDelete={(tenant) => {
          setViewId(null);
          setDeleting(tenant);
        }}
      />

      <DeleteTenantDialog tenant={deleting} onClose={() => setDeleting(null)} onDelete={remove} />
    </div>
  );
}
