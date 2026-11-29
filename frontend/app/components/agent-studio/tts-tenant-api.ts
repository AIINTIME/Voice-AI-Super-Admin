import { listTtsModels, listTenantTtsAllocations, saveTenantTtsAllocations } from "@/app/components/settings/tts-api";
import { tenantTtsModels, type TenantTtsModel } from "@/app/components/settings/tts-view";

/**
 * The text to speech models of one tenant, for Agent Config: every model the Super Admin can give, with this tenant's own switch.
 * Built from two real calls (all models, and this tenant's allocations), so no extra backend route is needed.
 */
export const getTenantTtsModels = async (tenantId: string): Promise<TenantTtsModel[]> => {
  const [models, allocations] = await Promise.all([listTtsModels(), listTenantTtsAllocations(tenantId)]);
  return tenantTtsModels(models, allocations);
};

/** Saves the changed models together (all of it is applied or none of it), then reads the tenant's models again from the server. */
export const saveTenantTtsModels = async (tenantId: string, enabled: Record<string, boolean>): Promise<{ changed: number; models: TenantTtsModel[] }> => {
  const result = await saveTenantTtsAllocations(tenantId, enabled);
  return { changed: result.changed, models: await getTenantTtsModels(tenantId) };
};
