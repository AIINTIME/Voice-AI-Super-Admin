import { listSttModels, listTenantSttAllocations, listTenantSttProviders, saveTenantSttAllocations, type SttTenantProvider } from "@/app/components/settings/stt-api";
import { tenantSttModels, type TenantSttModel } from "@/app/components/settings/stt-view";

/**
 * The speech to text models of one tenant, for Agent Config: every model the Super Admin can give, with this tenant's own switch.
 * Built from two real calls (all models, and this tenant's allocations), so no extra backend route is needed.
 */
export const getTenantSttModels = async (tenantId: string): Promise<TenantSttModel[]> => {
  const [models, allocations] = await Promise.all([listSttModels(), listTenantSttAllocations(tenantId)]);
  return tenantSttModels(models, allocations);
};

/** The providers of one tenant: given or not, the amount, and what is left of the account. */
export const getTenantSttProviders = (tenantId: string): Promise<SttTenantProvider[]> => listTenantSttProviders(tenantId);

/** Saves the changed providers and models together (all of it is applied or none of it, providers first), then reads both again from the server. */
export const saveTenantSttModels = async (
  tenantId: string,
  enabled: Record<string, boolean>,
  providers: Record<string, boolean> = {}
): Promise<{ changed: number; models: TenantSttModel[]; providers: SttTenantProvider[] }> => {
  const result = await saveTenantSttAllocations(tenantId, enabled, providers);
  const [models, providerList] = await Promise.all([getTenantSttModels(tenantId), listTenantSttProviders(tenantId)]);
  return { changed: result.changed, models, providers: providerList };
};
