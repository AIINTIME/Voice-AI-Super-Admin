import { request } from "@/app/components/tenants/tenant-api";

/** One model of the registry with a tenant's on/off for it. There is no key or token field here, by design. */
export interface TenantLlmModel {
  model_id: string;
  provider_id: string;
  provider_code: string;
  provider_name: string;
  model_code: string;
  display_name: string;
  description: string | null;
  /** The Super Admin's switch for this tenant. */
  enabled: boolean;
  provider_is_active: boolean;
  provider_has_key: boolean;
  model_is_active: boolean;
  is_deprecated: boolean;
  /** Enabled and also ready: provider on, key set, and the rest of the access rule. */
  is_usable: boolean;
}

export interface TenantLlmModels {
  tenant_id: string;
  tenant_status: "onboarding" | "active" | "suspended";
  models: TenantLlmModel[];
}

export const getTenantLlmModels = (tenantId: string) => request<TenantLlmModels>(`/tenants/${tenantId}/llm-models`);

/** Saves the changed models together: all of it is applied or none of it. */
export const saveTenantLlmModels = (tenantId: string, enabled: Record<string, boolean>) =>
  request<TenantLlmModels>(`/tenants/${tenantId}/llm-models`, { method: "PUT", body: JSON.stringify({ enabled }) });
