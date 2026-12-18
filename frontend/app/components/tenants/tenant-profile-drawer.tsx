"use client";

import { useEffect, useState } from "react";
import { Building2, Clock, KeyRound, Undo2, UserCog, Users } from "lucide-react";
import { Drawer } from "@/app/components/ui/drawer";
import { AdminAvatar } from "@/app/components/agent-studio/controls";
import { FilterSelect } from "@/app/components/founder/ui";
import { STATUS_CLASS } from "@/app/components/tenants/tenant-status-pill";
import { BlueButton } from "@/app/components/ui/blue-button";
import { FormCard } from "@/app/components/settings/form-card";
import { FormFooter } from "@/app/components/settings/form-footer";
import { RetentionSlider } from "@/app/components/tenants/retention-slider";
import { useT } from "@/app/common/lib/i18n/language-provider";
import {
  TENANT_DB_STATUSES,
  TENANT_DB_STATUS_HINT,
  TENANT_DB_STATUS_LABEL,
  type Tenant,
  type TenantChanges,
  type TenantDbStatus,
} from "@/app/components/tenants/tenant-api";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[150px_minmax(0,1fr)] gap-3 py-2 max-[420px]:grid-cols-1 max-[420px]:gap-0.5 first:pt-0 last:pb-0">
      <dt className="text-[12.5px] max-sm:text-[14.5px] text-ink-muted">{label}</dt>
      <dd className="min-w-0 break-words text-[13.5px] max-sm:text-[16px] text-ink">{children}</dd>
    </div>
  );
}

const fmtDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : undefined);

/**
 * One tenant, in a side panel. Every detail is read only. The Super Admin can stage two changes here: a new status and a
 * new password. Staged changes are a draft: nothing is sent, and nothing in the list changes, until Save changes is
 * pressed. Closing the panel drops the draft. The password is never shown here: after Save it is shown once in a dialog.
 */
export function TenantProfileDrawer({
  tenant,
  onClose,
  onSave,
  saving,
  error,
}: {
  tenant: Tenant | undefined;
  onClose: () => void;
  onSave: (changes: TenantChanges) => void;
  saving: boolean;
  /** Why the last save failed, if it did. The draft is kept so it can be tried again. */
  error: string | null;
}) {
  const t = useT();
  const none = <span className="text-ink-muted">{t("superAdmin.tenants.profile.notSet", "Not set")}</span>;

  const [draftStatus, setDraftStatus] = useState<TenantDbStatus | null>(null);
  const [passwordPending, setPasswordPending] = useState(false);
  const [draftRetention, setDraftRetention] = useState<number | null>(null);

  // A fresh draft whenever another tenant is opened, or the saved tenant changes (after Save).
  const id = tenant?.id;
  const savedStatus = tenant?.status;
  const hasPassword = tenant?.has_password;
  const savedRetention = tenant?.retention_days;
  const retentionSaved = tenant?.retention_saved;
  useEffect(() => {
    setDraftStatus(null);
    setPasswordPending(false);
    setDraftRetention(null);
  }, [id, savedStatus, hasPassword, savedRetention, retentionSaved]);

  const status = draftStatus ?? tenant?.status ?? "onboarding";
  const statusChanged = !!tenant && status !== tenant.status;
  const retention = draftRetention ?? tenant?.retention_days ?? 90;
  // Data retention can be changed only while the tenant is Active. The status in the dropdown counts, so "set Active" unlocks it.
  const retentionEditable = status === "active";
  // The slider was moved away from what is saved.
  const retentionMoved = retentionEditable && !!tenant && draftRetention !== null && draftRetention !== tenant.retention_days;
  // A tenant with no saved retention row shows the default. Save stays on for it, so one click stores that default.
  const retentionUnsaved = retentionEditable && !!tenant && !tenant.retention_saved;
  const dirty = statusChanged || passwordPending || retentionMoved;
  const canSave = dirty || retentionUnsaved;
  // The first password can only be made while the tenant is On verification. A reset is possible once one exists.
  const canPassword = !!tenant && !!tenant.admin_email && (tenant.has_password || tenant.status === "onboarding");

  const discard = () => {
    setDraftStatus(null);
    setPasswordPending(false);
    setDraftRetention(null);
  };
  const save = () => {
    if (!tenant || !canSave || saving) return;
    onSave({ status: statusChanged ? status : undefined, issuePassword: passwordPending, retentionDays: retentionMoved || retentionUnsaved ? retention : undefined });
  };

  return (
    <Drawer
      open={!!tenant}
      glass
      icon={<Users size={22} strokeWidth={2} aria-hidden="true" />}
      onClose={onClose}
      title={t("superAdmin.tenants.profile.title", "Tenant profile")}
      subtitle={tenant?.name}
      width="w-full sm:w-[660px]"
      footer={
        tenant ? (
          <FormFooter
            unsaved={dirty}
            busy={saving}
            cancelLabel={t("ui.drawer.close", "Close")}
            resetLabel={t("superAdmin.tenants.discard", "Discard")}
            saveLabel={saving ? t("superAdmin.tenants.saving", "Saving...") : t("superAdmin.tenants.save", "Save changes")}
            onCancel={onClose}
            onReset={discard}
            onSave={save}
            saveDisabled={!dirty}
          />
        ) : undefined
      }
    >
      {tenant && (
        <div className="flex flex-col gap-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-3">
            <AdminAvatar name={tenant.name} size="lg" />
            <div className="min-w-0 flex-1 basis-[160px]">
              <h3 className="truncate text-[18px] font-bold tracking-[-0.015em] text-ink">{tenant.name}</h3>
              <p className="text-[12.5px] leading-snug text-ink-muted">{TENANT_DB_STATUS_HINT[status]}</p>
            </div>
            <FilterSelect
              value={status}
              options={TENANT_DB_STATUSES.map((s) => ({ value: s, label: TENANT_DB_STATUS_LABEL[s] }))}
              label={`${tenant.name}: ${t("superAdmin.tenants.col.status", "Status")}`}
              onChange={(next) => setDraftStatus(next as TenantDbStatus)}
              fixedWidth="w-[168px] max-w-full"
              toneClass={STATUS_CLASS[status]}
            />
          </div>

          <FormCard icon={<Building2 size={16} strokeWidth={2.2} />} title={t("superAdmin.tenants.profile.details", "Tenant details")}>
            <dl className="divide-y divide-ink/10">
              <Row label={t("superAdmin.tenants.form.billingId", "Billing ID")}>
                <span className="font-mono text-[12.5px]">{tenant.id}</span>
              </Row>
              <Row label={t("superAdmin.tenants.form.billingEmail", "Billing email")}>{tenant.admin_email ?? none}</Row>
              <Row label={t("superAdmin.tenants.form.tenantName", "Tenant name")}>{tenant.name}</Row>
              <Row label={t("superAdmin.tenants.form.taxId", "GSTIN")}>{tenant.gstin ?? none}</Row>
              <Row label={t("superAdmin.tenants.profile.created", "Created")}>{fmtDate(tenant.created_at) ?? none}</Row>
            </dl>
          </FormCard>

          <FormCard icon={<UserCog size={16} strokeWidth={2.2} />} title={t("superAdmin.tenants.profile.admin", "Tenant admin")}>
            <dl className="divide-y divide-ink/10">
              <Row label={t("superAdmin.tenants.col.admin", "Admin")}>{tenant.admin_name ?? none}</Row>
              <Row label={t("superAdmin.tenants.col.email", "Email")}>{tenant.admin_email ?? none}</Row>
              <Row label={t("superAdmin.tenants.profile.password", "Password")}>
                <span className="text-ink-muted">
                  {tenant.has_password
                    ? t("superAdmin.tenants.profile.passwordSet", "Set. Never shown. You can reset it.")
                    : t("superAdmin.tenants.profile.passwordNone", "Not set yet.")}
                </span>
              </Row>
            </dl>
            <div className="flex flex-wrap items-center gap-3 pt-3">
              {passwordPending ? (
                <>
                  <span className="text-[13px] font-medium text-ink">
                    {tenant.has_password
                      ? t("superAdmin.tenants.password.pendingReset", "A new password will be made when you save.")
                      : t("superAdmin.tenants.password.pendingFirst", "A password will be generated when you save.")}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPasswordPending(false)}
                    className="flex items-center gap-1 text-[12.5px] font-medium text-accent-violet-600 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-violet-500"
                  >
                    <Undo2 size={12} aria-hidden="true" />
                    {t("superAdmin.tenants.undo", "Undo")}
                  </button>
                </>
              ) : (
                <BlueButton
                  variant="outline"
                  onClick={() => setPasswordPending(true)}
                  disabled={!canPassword}
                  title={canPassword ? undefined : t("superAdmin.tenants.password.unavailable", "A first password can only be generated while the tenant is On verification.")}
                >
                  <KeyRound size={15} aria-hidden="true" />
                  {tenant.has_password ? t("superAdmin.tenants.password.resetButton", "Reset password") : t("superAdmin.tenants.password.generate", "Generate password")}
                </BlueButton>
              )}
            </div>
          </FormCard>

          <FormCard icon={<Clock size={16} strokeWidth={2.2} />} title={t("superAdmin.tenants.retention.title", "Data retention")}>
            <RetentionSlider value={retention} saved={tenant.retention_saved} onChange={setDraftRetention} disabled={saving} locked={!retentionEditable} />
          </FormCard>

          {error && (
            <p role="alert" className="text-[12.5px] font-medium text-status-danger-text">
              {error}
            </p>
          )}
        </div>
      )}
    </Drawer>
  );
}
