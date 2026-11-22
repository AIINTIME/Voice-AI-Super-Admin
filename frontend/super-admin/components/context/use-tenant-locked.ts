"use client";

import { isTenantLive } from "@/super-admin/components/tenants/tenant-status";
import { useSuperAdmin } from "@/super-admin/components/context/super-admin-context";

/**
 * True while the tenant picked in the top bar is Suspended or Offboarding. Every option of such a tenant is shown as off and
 * locked on all permission pages. The choices already made are kept and come back when the tenant is switched on again.
 */
export function useTenantLocked(): boolean {
  const tenant = useSuperAdmin().selectedAdmin;
  return !!tenant && !isTenantLive(tenant.status);
}
