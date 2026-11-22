"use client";

import { Trash2 } from "lucide-react";
import { Drawer } from "@/super-admin/components/ui/drawer";
import { AdminAvatar, Tag, ToneSelect } from "@/super-admin/components/agent-studio/controls";
import type { AdminAccount, AdminStatus } from "@/super-admin/components/agent-studio/types";
import { PanelSection } from "@/super-admin/components/panel-section";
import { isUnresolved, type SupportTicket } from "@/super-admin/components/customer-support/types";
import { maskNumber } from "@/super-admin/components/linked-numbers/mask-number";
import type { LinkedNumber } from "@/super-admin/components/linked-numbers/types";
import { useT } from "@/super-admin/lib/i18n/language-provider";
import { TENANT_REGION_LABEL, TENANT_STATUSES, TENANT_STATUS_LABEL, TENANT_STATUS_TONE } from "@/super-admin/components/tenants/tenant-status";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[150px_minmax(0,1fr)] gap-3 py-2 first:pt-0 last:pb-0">
      <dt className="text-[12.5px] text-ink-muted">{label}</dt>
      <dd className="min-w-0 break-words text-[13.5px] text-ink">{children}</dd>
    </div>
  );
}

const fmtDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : undefined);

/**
 * The full profile of one tenant, in a side panel: identity, admin, region, status, agents, support tickets and the active
 * linked numbers (masked). The status can be changed here too. Read only otherwise. Sample data.
 */
export function TenantProfileDrawer({
  tenant,
  tickets,
  numbers,
  onClose,
  onStatus,
  onDelete,
}: {
  tenant: AdminAccount | undefined;
  /** That tenant's support tickets. */
  tickets: SupportTicket[];
  /** That tenant's linked phone numbers. Only the active ones are listed, and only masked. */
  numbers: LinkedNumber[];
  onClose: () => void;
  onStatus: (status: AdminStatus) => void;
  onDelete: (tenant: AdminAccount) => void;
}) {
  const t = useT();
  const none = <span className="text-ink-muted">{t("superAdmin.tenants.profile.notSet", "Not set")}</span>;
  const activeNumbers = numbers.filter((n) => n.status === "active");
  const openTickets = tickets.filter((x) => isUnresolved(x.status)).length;

  return (
    <Drawer
      open={!!tenant}
      onClose={onClose}
      title={t("superAdmin.tenants.profile.title", "Tenant profile")}
      subtitle={tenant?.workspace}
      width="w-full sm:w-[580px]"
    >
      {tenant && (
        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-center gap-4">
            <AdminAvatar name={tenant.workspace} size="lg" />
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-[18px] font-bold tracking-[-0.015em] text-ink">{tenant.workspace}</h3>
              <p className="truncate text-[12.5px] text-ink-muted">{tenant.legalName ?? tenant.workspace}</p>
            </div>
            <ToneSelect
              value={tenant.status}
              options={TENANT_STATUSES.map((s) => ({ value: s, label: TENANT_STATUS_LABEL[s] }))}
              tone={TENANT_STATUS_TONE[tenant.status]}
              label={`${tenant.workspace}: ${t("superAdmin.tenants.col.status", "Status")}`}
              onChange={(next) => onStatus(next as AdminStatus)}
            />
          </div>

          <PanelSection title={t("superAdmin.tenants.profile.details", "Tenant details")}>
            <dl className="divide-y divide-ink/10">
              <Row label={t("superAdmin.tenants.profile.name", "Tenant name")}>{tenant.workspace}</Row>
              <Row label={t("superAdmin.tenants.form.billingId", "Billing ID")}>{tenant.billingId ?? none}</Row>
              <Row label={t("superAdmin.tenants.form.legalName", "Legal name")}>{tenant.legalName ?? none}</Row>
              <Row label={t("superAdmin.tenants.form.taxId", "GSTIN or trade licence")}>{tenant.taxId ?? none}</Row>
              <Row label={t("superAdmin.tenants.form.region", "Data region")}>{tenant.region ? TENANT_REGION_LABEL[tenant.region] : none}</Row>
              <Row label={t("superAdmin.tenants.profile.created", "Created")}>{fmtDate(tenant.createdAt) ?? none}</Row>
              <Row label={t("superAdmin.tenants.profile.id", "Tenant ID")}>
                <span className="font-mono text-[12.5px]">{tenant.id}</span>
              </Row>
            </dl>
          </PanelSection>

          <PanelSection title={t("superAdmin.tenants.profile.admin", "Tenant admin")}>
            <dl className="divide-y divide-ink/10">
              <Row label={t("superAdmin.tenants.col.admin", "Admin")}>{tenant.name}</Row>
              <Row label={t("superAdmin.tenants.col.email", "Email")}>{tenant.email ?? none}</Row>
              <Row label={t("superAdmin.tenants.form.billingEmail", "Billing email")}>{tenant.billingEmail ?? none}</Row>
              <Row label={t("superAdmin.tenants.profile.password", "Password")}>
                <span className="text-ink-muted">{t("superAdmin.tenants.profile.passwordNote", "Never shown. The admin can reset it.")}</span>
              </Row>
            </dl>
          </PanelSection>

          <PanelSection title={t("superAdmin.tenants.profile.usage", "Usage")}>
            <dl className="divide-y divide-ink/10">
              <Row label={t("superAdmin.tenants.col.agents", "Agents")}>{tenant.agentCount}</Row>
            </dl>
          </PanelSection>

          <PanelSection title={t("superAdmin.tenants.profile.support", "Support")}>
            <dl className="divide-y divide-ink/10">
              <Row label={t("superAdmin.tenants.profile.ticketsRaised", "Tickets raised")}>{tickets.length}</Row>
              <Row label={t("superAdmin.tenants.profile.ticketsOpen", "Not resolved")}>{openTickets}</Row>
            </dl>
          </PanelSection>

          <PanelSection title={t("superAdmin.tenants.profile.numbers", "Active linked phone numbers")} aside={<Tag tone={activeNumbers.length > 0 ? "success" : "muted"}>{activeNumbers.length}</Tag>}>
            {activeNumbers.length === 0 ? (
              <p className="text-[13px] text-ink-muted">{t("superAdmin.tenants.profile.noNumbers", "None yet.")}</p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {activeNumbers.map((n) => {
                  const m = maskNumber(n.number);
                  return (
                    <li key={n.id} className="flex items-center gap-2 rounded-xl border border-white bg-white/80 px-3 py-2 text-[13px] font-semibold tabular-nums text-ink" aria-label={m.country ? `${m.country}, ${m.dialCode}, ${t("superAdmin.telephony.linked.hidden", "number hidden")}` : t("superAdmin.telephony.linked.hidden", "number hidden")}>
                      {m.flag && <span aria-hidden="true">{m.flag}</span>}
                      {m.text}
                    </li>
                  );
                })}
              </ul>
            )}
          </PanelSection>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => onDelete(tenant)}
              className="flex items-center gap-2 rounded-[14px] border border-[#ef4444]/55 bg-white/70 px-4 py-2.5 text-[13.5px] font-semibold text-[#dc2626] transition-all duration-200 hover:-translate-y-px hover:bg-[#ef4444]/10"
            >
              <Trash2 size={15} aria-hidden="true" />
              {t("superAdmin.tenants.profile.delete", "Delete tenant")}
            </button>
          </div>
        </div>
      )}
    </Drawer>
  );
}
