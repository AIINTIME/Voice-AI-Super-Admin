import { request, type TenantDbStatus } from "@/app/components/tenants/tenant-api";

/** One page of the tenant app and whether this tenant has it. The key is the page key in the database, for example "agent_studio". */
export interface TenantPage {
  key: string;
  name: string;
  enabled: boolean;
}

/** The pages of one tenant, as the Super Admin API returns them. */
export interface TenantModules {
  tenant_id: string;
  tenant_status: TenantDbStatus;
  /** False while the tenant has no admin user yet. Nothing can be granted until it has one. */
  has_admin: boolean;
  pages: TenantPage[];
}

/** The screen's module ids are written "agent-studio". The database page keys are written "agent_studio". */
export const pageKeyOf = (moduleId: string) => moduleId.replace(/-/g, "_");

export const getModules = (tenantId: string) => request<TenantModules>(`/tenants/${tenantId}/modules`);

/** Saves the pages switched on (true) or off (false), together: all of it is applied or none of it. Pages not named stay as they are. */
export const saveModules = (tenantId: string, enabled: Record<string, boolean>) =>
  request<TenantModules>(`/tenants/${tenantId}/modules`, { method: "PUT", body: JSON.stringify({ enabled }) });
