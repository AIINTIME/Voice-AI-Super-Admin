"use client";

import { PowerOff } from "lucide-react";
import { useSuperAdmin } from "@/super-admin/components/context/super-admin-context";
import { isTenantLive } from "@/super-admin/components/tenants/tenant-status";
import { useT } from "@/super-admin/lib/i18n/language-provider";

/** Shown at the top of a permission page while the picked tenant is Suspended or Offboarding. Says why every option is locked, and offers to set the tenant Active. */
export function InactiveTenantNotice() {
  const t = useT();
  const { selectedAdmin, setAdminStatus } = useSuperAdmin();
  if (!selectedAdmin || isTenantLive(selectedAdmin.status)) return null;
  const why =
    selectedAdmin.status === "offboarding"
      ? t("superAdmin.tenants.offboardingNotice", "is being offboarded. All of its options are off and locked. The choices already made are kept.")
      : t("superAdmin.tenants.suspendedNotice", "is suspended. All of its options are off and locked. The choices already made are kept.");
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-status-warning/30 bg-status-warning-bg/70 px-4 py-3"
    >
      <p className="flex min-w-0 flex-1 items-start gap-2.5 text-[13px] leading-snug text-ink">
        <PowerOff size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-status-warning-text" />
        <span>
          <span className="font-semibold">{selectedAdmin.workspace}</span> {why}
        </span>
      </p>
      <button
        type="button"
        onClick={() => setAdminStatus(selectedAdmin.id, "active")}
        className="shrink-0 rounded-full border border-accent-violet-500/25 bg-white/70 px-3.5 py-1.5 text-xs font-medium text-[#345746] transition-all duration-200 hover:-translate-y-px hover:border-accent-violet-500"
      >
        {t("superAdmin.tenants.setActive", "Set tenant Active")}
      </button>
    </div>
  );
}
