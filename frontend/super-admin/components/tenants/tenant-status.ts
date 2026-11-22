import type { Tone } from "@/super-admin/components/agent-studio/controls";
import type { AdminStatus, TenantRegion } from "@/super-admin/components/agent-studio/types";

export const TENANT_STATUSES: AdminStatus[] = ["trial", "active", "suspended", "offboarding"];

export const TENANT_STATUS_LABEL: Record<AdminStatus, string> = {
  trial: "Trial",
  active: "Active",
  suspended: "Suspended",
  offboarding: "Offboarding",
};

/** The colour of a status. The label always says it too, so colour is never the only signal. */
export const TENANT_STATUS_TONE: Record<AdminStatus, Tone> = {
  trial: "info",
  active: "success",
  suspended: "danger",
  offboarding: "warning",
};

/** A tenant that can be used: Trial or Active. Suspended and Offboarding tenants have every option off and locked. */
export function isTenantLive(status: AdminStatus): boolean {
  return status === "trial" || status === "active";
}

export const TENANT_REGIONS: TenantRegion[] = ["india", "uae", "bangladesh"];

export const TENANT_REGION_LABEL: Record<TenantRegion, string> = {
  india: "India (ap-south-1)",
  uae: "UAE",
  bangladesh: "Bangladesh",
};
