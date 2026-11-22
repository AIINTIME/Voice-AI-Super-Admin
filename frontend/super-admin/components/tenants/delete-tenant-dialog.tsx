"use client";

import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { BlueButton } from "@/super-admin/components/ui/blue-button";
import { Modal } from "@/super-admin/components/modal";
import type { AdminAccount } from "@/super-admin/components/agent-studio/types";
import { useT } from "@/super-admin/lib/i18n/language-provider";

/** Delete a tenant. Names what goes with it, and needs the tenant's name typed before the button works. */
export function DeleteTenantDialog({ tenant, onClose, onDelete }: { tenant: AdminAccount | null; onClose: () => void; onDelete: (tenant: AdminAccount) => void }) {
  const t = useT();
  const [typed, setTyped] = useState("");
  const close = () => {
    setTyped("");
    onClose();
  };
  const matches = !!tenant && typed.trim() === tenant.workspace;

  return (
    <Modal
      open={!!tenant}
      onClose={close}
      width="max-w-[520px]"
      title={t("superAdmin.tenants.delete.title", "Delete this tenant?")}
      footer={
        <>
          <BlueButton variant="outline" onClick={close}>
            {t("superAdmin.tenants.form.cancel", "Cancel")}
          </BlueButton>
          <BlueButton
            variant="danger"
            disabled={!matches}
            title={matches ? undefined : t("superAdmin.tenants.delete.typeFirst", "Type the tenant name to enable this")}
            onClick={() => {
              if (!tenant || !matches) return;
              onDelete(tenant);
              setTyped("");
            }}
          >
            {t("superAdmin.tenants.delete.confirm", "Delete tenant")}
          </BlueButton>
        </>
      }
    >
      {tenant && (
        <div className="flex flex-col gap-4">
          <p className="flex items-start gap-2.5 rounded-xl border border-status-danger/30 bg-status-danger-bg/70 px-3.5 py-3 text-[13px] leading-snug text-ink">
            <TriangleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-status-danger-text" />
            <span>
              {t("superAdmin.tenants.delete.impact1", "This removes")} <span className="font-semibold">{tenant.workspace}</span>, {t("superAdmin.tenants.delete.impact2", "the login of")}{" "}
              {tenant.email ? `${tenant.name} (${tenant.email})` : tenant.name}, {tenant.agentCount} {t("superAdmin.tenants.delete.impact3", "agents and every permission choice made for this tenant. This cannot be undone.")}
            </span>
          </p>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="delete-tenant-confirm" className="text-[12.5px] font-medium text-ink">
              {t("superAdmin.tenants.delete.typeLabel", "Type the tenant name to confirm")}: <span className="font-semibold">{tenant.workspace}</span>
            </label>
            <input
              id="delete-tenant-confirm"
              data-autofocus
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              className="glass-pill h-10 w-full rounded-xl px-3 text-[13px] text-ink outline-none transition-shadow focus-visible:border-accent-violet-500 focus-visible:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]"
            />
          </div>
        </div>
      )}
    </Modal>
  );
}
