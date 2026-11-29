import { request } from "@/app/components/tenants/tenant-api";
import type { DeleteImpact, DeleteResult } from "@/app/components/settings/llm-providers-api";

/**
 * The real text to speech server. Every type here mirrors a reply or a request of the backend (backend/app/modules/tts/schemas.py).
 * A backend test (tests/test_tts_frontend_contract.py) compares the field names of these interfaces with the real schemas, so the two
 * cannot drift apart without a test failing.
 *
 * Nothing is checked with the provider: a provider name, an API key, provider versions and model names are saved as typed. There is no field
 * for the key in any reply: a provider only says whether one is stored.
 *
 * The order is Provider > Version > Models. A provider has the one API key. A version has a name and a code, and the code is the id used
 * when a model is called (unique across all providers). A version has no on/off switch: each model has its own.
 */

export interface TtsProvider {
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

export interface TtsVersion {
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

export interface TtsModel {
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
  provider: TtsProvider;
  models: TtsModel[];
  versions: TtsVersion[];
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
export interface TtsDeleteImpact {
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

export interface TtsDeleteResult {
  provider_name: string;
  versions_deleted: number;
  models_deleted: number;
}

// ------------------------------------------------------------------ providers
export const listTtsProviders = () => request<TtsProvider[]>("/tts/providers");

export const setTtsProviderStatus = (id: string, isActive: boolean) =>
  request<TtsProvider>(`/tts/providers/${id}/status`, { method: "PATCH", body: JSON.stringify({ is_active: isActive }) });

/** Saves a provider, its key and its model names exactly as typed, in one transaction. Nothing is checked with the provider. */
export const setupTts = (input: SetupInput) => request<SetupResult>("/tts/providers/setup", { method: "POST", body: JSON.stringify(input) });

export const getTtsDeleteImpact = (id: string) => request<TtsDeleteImpact>(`/tts/providers/${id}/delete-impact`);

/** Deletes the provider, its key and its models. Refused (409) while any tenant still has one of its models.
 *  `confirmName` must be the provider's name exactly; the server checks it too. */
export const deleteTtsProvider = (id: string, confirmName: string) =>
  request<TtsDeleteResult>(`/tts/providers/${id}?confirm=${encodeURIComponent(confirmName)}`, { method: "DELETE" });

/** The two calls the shared delete dialog needs, in the shape it expects. That dialog is shared with the LLM screens and has a
 *  provider_code field that a text to speech provider no longer has, so the provider's name fills it. */
export const ttsDeleteApi = {
  deleteImpact: async (id: string): Promise<DeleteImpact> => {
    const impact = await getTtsDeleteImpact(id);
    return { ...impact, provider_code: impact.display_name };
  },
  deleteProvider: async (id: string, confirmName: string): Promise<DeleteResult> => {
    const result = await deleteTtsProvider(id, confirmName);
    // A delete is refused while tenants have a model, so no allocation is ever removed by it.
    return { provider_code: result.provider_name, models_deleted: result.models_deleted, allocations_deleted: 0, tenants_affected: 0 };
  },
};

// ------------------------------------------------------------------- versions
/** The versions of one provider, or of every provider (to catch a version code another provider already has). */
export const listTtsVersions = (providerId?: string) => request<TtsVersion[]>(providerId ? `/tts/versions?provider_id=${providerId}` : "/tts/versions");

// --------------------------------------------------------------------- models
/** The models of one provider, or every model. Changes to them are saved through setupTts together with the rest of the form. */
export const listTtsModels = (providerId?: string) => request<TtsModel[]>(providerId ? `/tts/models?provider_id=${providerId}` : "/tts/models");

// ------------------------------------------------------- tenants (Agent Config)
/** One model given to one tenant. Permission only: there are no tokens, minutes or limits. */
export interface TtsAllocation {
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

export interface TtsBulkResult {
  tenant_id: string;
  /** How many allocations actually changed. */
  changed: number;
  allocations: TtsAllocation[];
}

export const listTenantTtsAllocations = (tenantId: string) => request<TtsAllocation[]>(`/tenants/${tenantId}/tts-allocations`);

/** Switches several models on or off for one tenant, together: all of it is applied or none of it. Only the models sent are touched. */
export const saveTenantTtsAllocations = (tenantId: string, enabled: Record<string, boolean>) =>
  request<TtsBulkResult>(`/tenants/${tenantId}/tts-allocations/bulk`, { method: "PUT", body: JSON.stringify({ enabled }) });
