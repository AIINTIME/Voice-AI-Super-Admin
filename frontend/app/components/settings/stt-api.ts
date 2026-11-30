import { request } from "@/app/components/tenants/tenant-api";
import type { DeleteImpact, DeleteResult } from "@/app/components/settings/llm-providers-api";

/**
 * The real speech to text server. Every type here mirrors a reply or a request of the backend (backend/app/modules/stt/schemas.py).
 * A backend test (tests/test_stt_frontend_contract.py) compares the field names of these interfaces with the real schemas, so the two
 * cannot drift apart without a test failing.
 *
 * Nothing is checked with the provider: a provider name, an API key, provider versions and model names are saved as typed. There is no field
 * for the key in any reply: a provider only says whether one is stored.
 *
 * The order is Provider > Version > Models. A provider has the one API key. A version has a name and a code, and the code is the id used
 * when a model is called (unique across all providers). A version has no on/off switch: each model has its own.
 */

export interface SttProvider {
  id: string;
  display_name: string;
  description: string | null;
  is_active: boolean;
  sort_order: number;
  /** True when an API key is stored. The key itself is never sent. */
  has_credential: boolean;
  credential_name: string | null;
  model_count: number;
  version_count: number;
  /** The balance the Super Admin typed. All five are null for a provider saved before balances existed. */
  balance_unit: string | null;
  /** A decimal as text, for example "5000.00". */
  balance_value: string | null;
  amount_paid: string | null;
  amount_currency: string | null;
  balance_updated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SttVersion {
  id: string;
  provider_id: string;
  provider_name: string;
  /** The id used when a model is called. Unique across all providers. */
  version_code: string;
  display_name: string;
  description: string | null;
  sort_order: number;
  model_count: number;
  created_at: string;
  updated_at: string;
}

export interface SttModel {
  id: string;
  provider_id: string;
  /** The provider's name as shown on screen. */
  provider_name: string;
  provider_is_active: boolean;
  version_id: string;
  version_code: string;
  version_name: string;
  /** The name that was typed. "no model provided" when none was. */
  model_code: string;
  display_name: string;
  description: string | null;
  is_active: boolean;
  is_deprecated: boolean;
  /** The model and provider part of the access rule. A tenant also needs its own allocation. */
  is_globally_available: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

/** One model name of the Add or Edit form. */
export interface SetupModelInput {
  model_code: string;
}

/** A version of the save: a new one (version_name, and an optional version_code), or one that exists (version_id) that gets more model names. */
export interface SetupVersionInput {
  version_id?: string;
  version_name?: string;
  /** Made from the provider name and the version name when left out. */
  version_code?: string;
  models: SetupModelInput[];
}

/** One change to a version that exists. Only the fields sent are changed. `delete` removes it and its models and cannot be combined with the others. */
export interface VersionChangeInput {
  version_id: string;
  display_name?: string;
  version_code?: string;
  delete?: boolean;
}

/** One change to a model that exists. Only the fields sent are changed. `delete` cannot be combined with the others. */
export interface ModelChangeInput {
  model_id: string;
  is_active?: boolean;
  is_deprecated?: boolean;
  delete?: boolean;
}

/** What was paid into the provider's account and what it bought. Typed by hand, never checked with the provider. Every field is needed. */
export interface BalanceInput {
  unit: "credits" | "minutes";
  /** A number with at most 2 decimals, as text. */
  value: string;
  amount_paid: string;
  currency: "USD" | "INR" | "AED" | "BDT";
}

/** Send provider_id for a provider that exists, or provider_name for a new one. Everything in it is saved together, or none of it. */
export interface SetupInput {
  provider_id?: string;
  provider_name?: string;
  /** Needed for a new provider and for one with no key. Leave out to keep the stored key. A new key replaces the old one. */
  api_key?: string;
  /** Model names with no version typed. They go under the provider's "no version provided" version. */
  models: SetupModelInput[];
  /** New versions with their model names, or model names added to versions that exist. */
  versions?: SetupVersionInput[];
  /** Changes to the provider's existing versions (rename, recode, delete). Existing providers only. */
  version_changes?: VersionChangeInput[];
  /** Changes to the provider's existing models (switch, deprecate, delete). Existing providers only. */
  model_changes?: ModelChangeInput[];
  /** Delete the stored key and switch the provider off. Not together with api_key. */
  remove_key?: boolean;
  /** Needed for a new provider and for one that has no balance yet. A provider that has one keeps it when this is left out. */
  balance?: BalanceInput;
}

export interface RejectedModel {
  model_code: string;
  /** Why it was not added. */
  reason: string;
}

export interface SetupResult {
  /** False when nothing changed. */
  saved: boolean;
  /** One short sentence. */
  detail: string;
  provider: SttProvider;
  models: SttModel[];
  versions: SttVersion[];
  saved_model_codes: string[];
  rejected: RejectedModel[];
  /** True when no model name was given and the provider had none, so "no model provided" was saved for it. */
  placeholder_created: boolean;
  /** True when the "no version provided" version was made, because model names came with no version. */
  default_version_created: boolean;
  /** How many changes to existing versions were applied. */
  version_changes_applied: number;
  /** How many changes to existing models were applied. */
  changes_applied: number;
  /** True when the key was removed. */
  key_removed: boolean;
}

/** What a delete would remove. can_delete is false while a tenant still has one of the provider's models. */
export interface SttDeleteImpact {
  provider_id: string;
  display_name: string;
  has_credential: boolean;
  version_count: number;
  model_count: number;
  model_codes: string[];
  allocation_count: number;
  /** The tenants that would lose access to a model. */
  tenants: { id: string; name: string }[];
  can_delete: boolean;
}

export interface SttDeleteResult {
  provider_name: string;
  versions_deleted: number;
  models_deleted: number;
}

// ------------------------------------------------------------------ providers
export const listSttProviders = () => request<SttProvider[]>("/stt/providers");

export const setSttProviderStatus = (id: string, isActive: boolean) =>
  request<SttProvider>(`/stt/providers/${id}/status`, { method: "PATCH", body: JSON.stringify({ is_active: isActive }) });

/** Saves a provider, its key and its model names exactly as typed, in one transaction. Nothing is checked with the provider. */
export const setupStt = (input: SetupInput) => request<SetupResult>("/stt/providers/setup", { method: "POST", body: JSON.stringify(input) });

export const getSttDeleteImpact = (id: string) => request<SttDeleteImpact>(`/stt/providers/${id}/delete-impact`);

/** Deletes the provider, its key and its models. Refused (409) while any tenant still has one of its models.
 *  `confirmName` must be the provider's name exactly; the server checks it too. */
export const deleteSttProvider = (id: string, confirmName: string) =>
  request<SttDeleteResult>(`/stt/providers/${id}?confirm=${encodeURIComponent(confirmName)}`, { method: "DELETE" });

/** The two calls the shared delete dialog needs, in the shape it expects. That dialog is shared with the LLM screens and has a
 *  provider_code field that a speech to text provider no longer has, so the provider's name fills it. */
export const sttDeleteApi = {
  deleteImpact: async (id: string): Promise<DeleteImpact> => {
    const impact = await getSttDeleteImpact(id);
    return { ...impact, provider_code: impact.display_name };
  },
  deleteProvider: async (id: string, confirmName: string): Promise<DeleteResult> => {
    const result = await deleteSttProvider(id, confirmName);
    // A delete is refused while tenants have a model, so no allocation is ever removed by it.
    return { provider_code: result.provider_name, models_deleted: result.models_deleted, allocations_deleted: 0, tenants_affected: 0 };
  },
};

// ------------------------------------------------------------------- versions
/** The versions of one provider, or of every provider (to catch a version code another provider already has). */
export const listSttVersions = (providerId?: string) => request<SttVersion[]>(providerId ? `/stt/versions?provider_id=${providerId}` : "/stt/versions");

// --------------------------------------------------------------------- models
/** The models of one provider, or every model. Changes to them are saved through setupStt together with the rest of the form. */
export const listSttModels = (providerId?: string) => request<SttModel[]>(providerId ? `/stt/models?provider_id=${providerId}` : "/stt/models");

// ------------------------------------------------------- tenants (Agent Config)
/** One model given to one tenant. Permission only: there are no tokens, minutes or limits. */
export interface SttAllocation {
  id: string;
  tenant_id: string;
  model_id: string;
  provider_name: string;
  /** The id used when the model is called, and the version's name. */
  version_code: string;
  version_name: string;
  model_code: string;
  model_display_name: string;
  is_enabled: boolean;
  /** Enabled AND everything else the access rule needs (the model and its provider are on, and the provider has a key). */
  is_usable: boolean;
  created_at: string;
  updated_at: string;
}

/** One model of a provider, given to a tenant. */
export interface SttProviderModel {
  model_id: string;
  display_name: string;
}

/**
 * One provider and what a tenant has of it. The Super Admin gives the PROVIDER to the tenant first; only then can its models be given.
 * Amounts are decimals as text, in the provider's unit (credits or minutes) that is set in Settings. All tenants together cannot hold more
 * than the provider's balance in Settings (account_value): `left` is what remains.
 */
export interface SttTenantProvider {
  provider_id: string;
  provider_name: string;
  /** The Super Admin's switch for this tenant. */
  enabled: boolean;
  /** The provider's own switch in Settings. The tenant switch can be turned on only while this is true. */
  provider_is_active: boolean;
  provider_has_key: boolean;
  /** The provider's account in Settings: its unit and the fixed total all tenants share. Null until the balance is set there. */
  account_unit: string | null;
  account_value: string | null;
  /** What this tenant was given (the unit is the provider's). */
  balance_unit: string | null;
  balance_value: string;
  /** What the tenants that have the provider switched on hold together, and what is left of the account (null without a balance). */
  given_total: string;
  left: string | null;
  /** The models given to this tenant from the provider. */
  models: SttProviderModel[];
}

export interface SttLimitsSave {
  /** provider_id -> the amount this tenant is given, in the provider's unit. */
  limits: Record<string, string>;
}

export interface SttBulkResult {
  tenant_id: string;
  /** How many allocations actually changed. */
  changed: number;
  allocations: SttAllocation[];
}

export const listTenantSttAllocations = (tenantId: string) => request<SttAllocation[]>(`/tenants/${tenantId}/stt-allocations`);

/** Gives providers to one tenant and switches several models on or off, together: all of it is applied or none of it. Providers first.
 *  Only what is sent is touched. */
export const saveTenantSttAllocations = (tenantId: string, enabled: Record<string, boolean>, providers: Record<string, boolean> = {}) =>
  request<SttBulkResult>(`/tenants/${tenantId}/stt-allocations/bulk`, {
    method: "PUT",
    body: JSON.stringify({ ...(Object.keys(enabled).length > 0 ? { enabled } : {}), ...(Object.keys(providers).length > 0 ? { providers } : {}) }),
  });

/** Every provider with whether it is given to this tenant, its amount in the provider's unit, and what is left of the account. */
export const listTenantSttProviders = (tenantId: string) => request<SttTenantProvider[]>(`/tenants/${tenantId}/stt-providers`);

/** Saves the amounts of providers the tenant has switched on, together: all of it is applied or none of it. The tenants together stay
 *  inside the provider's balance (409 with how much is left otherwise). */
export const saveTenantSttLimits = (tenantId: string, limits: Record<string, string>) =>
  request<SttTenantProvider[]>(`/tenants/${tenantId}/stt-limits`, { method: "PUT", body: JSON.stringify({ limits }) });
