import { listSttModels, listTenantSttAllocations, saveTenantSttAllocations } from "@/app/components/settings/stt-api";
import { tenantSttModels, type TenantSttModel } from "@/app/components/settings/stt-view";

/**
 * The speech to text models of one tenant, for Agent Config: every model the Super Admin can give, with this tenant's own switch.
 * Built from two real calls (all models, and this tenant's allocations), so no extra backend route is needed.
 */
export const getTenantSttModels = async (tenantId: string): Promise<TenantSttModel[]> => {
  const [models, allocations] = await Promise.all([listSttModels(), listTenantSttAllocations(tenantId)]);
  return tenantSttModels(models, allocations);
};

/** Saves the changed models together (all of it is applied or none of it), then reads the tenant's models again from the server. */
export const saveTenantSttModels = async (tenantId: string, enabled: Record<string, boolean>): Promise<{ changed: number; models: TenantSttModel[] }> => {
  const result = await saveTenantSttAllocations(tenantId, enabled);
  return { changed: result.changed, models: await getTenantSttModels(tenantId) };
};
