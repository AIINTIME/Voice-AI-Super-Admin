import { listTtsModels, listTenantTtsAllocations, listTenantTtsProviders, saveTenantTtsAllocations, type TtsTenantProvider } from "@/app/components/settings/tts-api";
import { tenantTtsModels, type TenantTtsModel } from "@/app/components/settings/tts-view";

/**
 * The text to speech models of one tenant, for Agent Config: every model the Super Admin can give, with this tenant's own switch.
 * Built from two real calls (all models, and this tenant's allocations), so no extra backend route is needed.
 */
export const getTenantTtsModels = async (tenantId: string): Promise<TenantTtsModel[]> => {
  const [models, allocations] = await Promise.all([listTtsModels(), listTenantTtsAllocations(tenantId)]);
  return tenantTtsModels(models, allocations);
};

/** The providers of one tenant: given or not, the amount, and what is left of the account. */
export const getTenantTtsProviders = (tenantId: string): Promise<TtsTenantProvider[]> => listTenantTtsProviders(tenantId);

/** Saves the changed providers and models together (all of it is applied or none of it, providers first), then reads both again from the server. */
export const saveTenantTtsModels = async (
  tenantId: string,
  enabled: Record<string, boolean>,
  providers: Record<string, boolean> = {}
): Promise<{ changed: number; models: TenantTtsModel[]; providers: TtsTenantProvider[] }> => {
  const result = await saveTenantTtsAllocations(tenantId, enabled, providers);
  const [models, providerList] = await Promise.all([getTenantTtsModels(tenantId), listTenantTtsProviders(tenantId)]);
  return { changed: result.changed, models, providers: providerList };
};
