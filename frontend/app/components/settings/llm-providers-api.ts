import { request } from "@/app/components/tenants/tenant-api";

export type CreditStatus = "available" | "exhausted" | "unknown";

/** What the last check said about the stored key. A revoked key is "rejected", not just "configured". */
export type KeyStatus = "unchecked" | "valid" | "rejected";

/** One LLM provider as the Super Admin API returns it. There is no key field: only whether one is stored. */
export interface LlmProvider {
  id: string;
  provider_code: string;
  display_name: string;
  description: string | null;
  is_active: boolean;
  sort_order: number;
  /** The distinct API URLs of this provider's models. The URL belongs to the model; a provider has as many as its models use. */
  model_urls: string[];
  has_credential: boolean;
  credential_name: string | null;
  key_status: KeyStatus;
  last_validated_at: string | null;
  credit_available_status: CreditStatus;
  credit_status_checked_at: string | null;
  /** The provider's token limit, shared by all its models and by all tenants together. Null until one is set. */
  token_limit: number | null;
  created_at: string;
  updated_at: string;
}

export interface KeyCheck {
  valid: boolean;
  /** A short, safe sentence. It never holds text from the provider's reply. */
  detail: string;
  key_status: KeyStatus;
  last_validated_at: string | null;
  credit_available_status: CreditStatus;
  credit_status_checked_at: string | null;
}

/** Just enough of a model to count how many a provider has. */
interface ModelRow {
  provider_id: string;
}

export const listLlmProviders = () => request<LlmProvider[]>("/llm/providers");

export const countModelsByProvider = async (): Promise<Record<string, number>> => {
  const models = await request<ModelRow[]>("/llm/models");
  const counts: Record<string, number> = {};
  for (const m of models) counts[m.provider_id] = (counts[m.provider_id] ?? 0) + 1;
  return counts;
};

export const setLlmProviderStatus = (id: string, isActive: boolean) =>
  request<LlmProvider>(`/llm/providers/${id}/status`, { method: "PATCH", body: JSON.stringify({ is_active: isActive }) });

/** Write only. The key is encrypted on the server and never comes back. */
export const setLlmProviderKey = (id: string, apiKey: string, label: string | null) =>
  request<LlmProvider>(`/llm/providers/${id}/credential`, {
    method: "PUT",
    body: JSON.stringify({ api_key: apiKey, ...(label ? { credential_name: label } : {}) }),
  });

export const removeLlmProviderKey = (id: string) => request<LlmProvider>(`/llm/providers/${id}/credential`, { method: "DELETE" });

/** Makes one read-only call to the provider with the stored key. */
export const validateLlmProviderKey = (id: string) => request<KeyCheck>(`/llm/providers/${id}/credential/validate`, { method: "POST" });

/** A model of a provider, as the registry holds it. */
export interface LlmModelRow {
  id: string;
  provider_id: string;
  provider_code: string;
  model_code: string;
  display_name: string;
  description: string | null;
  /** The full URL this model is called at. */
  api_base_url: string;
  is_active: boolean;
  is_deprecated: boolean;
}

export const listLlmModels = (providerId: string) => request<LlmModelRow[]>(`/llm/models?provider_id=${providerId}`);

/** One model row of the Add or Edit form. model_id is set for a model that already exists. */
export interface SetupModelInput {
  model_id?: string;
  model_code: string;
  display_name: string;
  description?: string | null;
  /** The URL this model is called at. Every model has one. The model is checked by asking that URL for its model list. */
  api_base_url: string;
  is_active?: boolean;
}

/** Add or edit an LLM. Send provider_id for an existing provider, or provider for a new one. */
export interface SetupInput {
  provider_id?: string;
  provider?: { provider_code: string; display_name: string; description?: string | null; token_limit?: number };
  /** token_limit cannot be set below what tenants already hold: the server refuses it and says how much they hold. */
  provider_edit?: { display_name?: string; token_limit?: number };
  /** Needed for a new provider and for one without a key. Leave out to keep the stored key. */
  api_key?: string | null;
  /** A label for the key, for example "Production". Only used when a key is sent. */
  credential_name?: string | null;
  models: SetupModelInput[];
}

export interface SetupResult {
  /** False when nothing was written: the key was rejected, or the provider could not be asked. */
  saved: boolean;
  /** One short sentence. It never holds text from the provider's reply. */
  detail: string;
  provider: LlmProvider | null;
  models: LlmModelRow[];
  saved_model_codes: string[];
  /** Models that were not saved, with the reason. */
  rejected: { model_code: string; reason: string }[];
}

/** Saves the provider, its key and its models together. Each new model code is checked against the provider's own list. */
export const setupLlm = (input: SetupInput) =>
  request<SetupResult>("/llm/providers/setup", { method: "POST", body: JSON.stringify(input) });

/** What a hard delete of a provider would remove. Asking changes nothing. */
export interface DeleteImpact {
  provider_id: string;
  provider_code: string;
  display_name: string;
  has_credential: boolean;
  model_count: number;
  model_codes: string[];
  allocation_count: number;
  /** The tenants that would lose access to a model. */
  tenants: { id: string; name: string }[];
  /** False when the server would refuse the delete (speech to text: a tenant still has one of the models). Absent means allowed. */
  can_delete?: boolean;
}

export interface DeleteResult {
  provider_code: string;
  models_deleted: number;
  allocations_deleted: number;
  tenants_affected: number;
}

export const getLlmProviderDeleteImpact = (id: string) => request<DeleteImpact>(`/llm/providers/${id}/delete-impact`);

/** HARD delete: the provider, its API key, its models and every tenant allocation of them. It cannot be undone.
 *  `confirmName` must be the provider's name exactly; the server checks it too. */
export const deleteLlmProvider = (id: string, confirmName: string) =>
  request<DeleteResult>(`/llm/providers/${id}?confirm=${encodeURIComponent(confirmName)}`, { method: "DELETE" });

/**
 * Everything the Settings screens need from a server: the provider list, a row, the Add and Edit form and the delete dialog.
 * The LLMs tab uses the real one (`llmApi`). Speech to text and text to speech have their own screens (stt-*, tts-*) because of versions.
 * speech-sample-api.ts is no longer used by any tab.
 */
export interface ProviderSettingsApi {
  listProviders(): Promise<LlmProvider[]>;
  /** Provider id -> how many models it has. */
  countModels(): Promise<Record<string, number>>;
  listModels(providerId: string): Promise<LlmModelRow[]>;
  setStatus(id: string, isActive: boolean): Promise<LlmProvider>;
  removeKey(id: string): Promise<LlmProvider>;
  checkKey(id: string): Promise<KeyCheck>;
  setup(input: SetupInput): Promise<SetupResult>;
  deleteImpact(id: string): Promise<DeleteImpact>;
  deleteProvider(id: string, confirmName: string): Promise<DeleteResult>;
}

/** The real LLM server. */
export const llmApi: ProviderSettingsApi = {
  listProviders: listLlmProviders,
  countModels: countModelsByProvider,
  listModels: listLlmModels,
  setStatus: setLlmProviderStatus,
  removeKey: removeLlmProviderKey,
  checkKey: validateLlmProviderKey,
  setup: setupLlm,
  deleteImpact: getLlmProviderDeleteImpact,
  deleteProvider: deleteLlmProvider,
};
