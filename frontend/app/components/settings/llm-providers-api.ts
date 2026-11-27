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
  api_base_url: string | null;
  is_active: boolean;
  sort_order: number;
  has_credential: boolean;
  credential_name: string | null;
  key_status: KeyStatus;
  last_validated_at: string | null;
  credit_available_status: CreditStatus;
  credit_status_checked_at: string | null;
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
