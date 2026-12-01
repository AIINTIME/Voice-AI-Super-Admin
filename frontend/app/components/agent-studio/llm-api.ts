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

/** One LLM provider and whether the Super Admin gave it to this tenant. Its models can be switched on only while this is on. */
export interface TenantLlmProvider {
  provider_id: string;
  provider_code: string;
  provider_name: string;
  /** The Super Admin's switch for this tenant. */
  enabled: boolean;
  /** The provider's own switch in Settings > LLMs. The tenant switch can be turned on only while this is true. */
  provider_is_active: boolean;
  provider_has_key: boolean;
  /** The tenant's token total for this provider (shared by its models). */
  token_limit: number;
}

export interface TenantLlmModels {
  tenant_id: string;
  tenant_status: "onboarding" | "active" | "suspended";
  models: TenantLlmModel[];
  providers: TenantLlmProvider[];
}

export const getTenantLlmModels = (tenantId: string) => request<TenantLlmModels>(`/tenants/${tenantId}/llm-models`);

/** Saves the changed providers (given to the tenant or not) and models together: all of it is applied or none of it. Providers are applied first. */
export const saveTenantLlmModels = (tenantId: string, enabled: Record<string, boolean>, providers: Record<string, boolean> = {}) =>
  request<TenantLlmModels>(`/tenants/${tenantId}/llm-models`, {
    method: "PUT",
    body: JSON.stringify({ ...(Object.keys(enabled).length > 0 ? { enabled } : {}), ...(Object.keys(providers).length > 0 ? { providers } : {}) }),
  });

export interface LlmLimitModel {
  model_id: string;
  display_name: string;
}

/** A provider the tenant has switched on, with the tenant's token total for it and the models given from it. */
export interface LlmProviderLimit {
  provider_id: string;
  provider_code: string;
  provider_name: string;
  models: LlmLimitModel[];
  /** The tenant's token total for this provider. */
  token_limit: number;
  /** The provider's own token limit from Settings, which all tenants share. Null until one is set (then no amount above 0 can be given). */
  account_limit: number | null;
  /** What every tenant that has the provider switched on holds together. */
  given_total: number;
  /** What is left of the provider's limit. Null while there is no limit. */
  left: number | null;
}

export interface TenantLlmLimits {
  tenant_id: string;
  tenant_status: "onboarding" | "active" | "suspended";
  providers: LlmProviderLimit[];
}

export const getTenantLlmLimits = (tenantId: string) => request<TenantLlmLimits>(`/tenants/${tenantId}/llm-limits`);

/** provider_id -> the tenant's token total. Saves the changed providers together: all of it is applied or none of it. */
export interface TenantLlmLimitsSave {
  limits: Record<string, number>;
}

export const saveTenantLlmLimits = (tenantId: string, limits: Record<string, number>) =>
  request<TenantLlmLimits>(`/tenants/${tenantId}/llm-limits`, { method: "PUT", body: JSON.stringify({ limits }) });
