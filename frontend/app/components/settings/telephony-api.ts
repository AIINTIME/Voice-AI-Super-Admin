import { request } from "@/app/components/tenants/tenant-api";

/**
 * The real telephony provider server (backend/app/modules/telephony/schemas.py). Unlike LLM/STT/TTS this is one row per
 * carrier — no versions, no models, no per-tenant allocation (the tenant app has no per-tenant carrier choice today).
 *
 * Nothing is checked with the carrier: field values are saved exactly as typed. The list reply never contains a field value —
 * a provider only says which field NAMES are set (`configured_fields`) and which required ones are still missing. The values
 * come back only from getTelephonyCredentials, when the Edit credentials form opens.
 */
export interface TelephonyProvider {
  id: string;
  provider_key: string;
  display_name: string;
  is_active: boolean;
  sort_order: number;
  credential_label: string | null;
  /** How many calls this carrier may run at once. 3 until it is set. Not a secret, so unlike the fields it comes back. */
  concurrent_calls: number;
  configured_fields: string[];
  missing_fields: string[];
  created_at: string;
  updated_at: string;
}

export interface TelephonyFieldSpec {
  name: string;
  label: string;
  required: boolean;
  secret: boolean;
}

/** Mirrors backend/app/modules/telephony/schemas.py::PROVIDER_FIELD_SPECS — keep the two in step. */
export const TELEPHONY_FIELD_SPECS: Record<string, TelephonyFieldSpec[]> = {
  twilio: [
    { name: "account_sid", label: "Account SID", required: true, secret: false },
    { name: "auth_token", label: "Auth token", required: true, secret: true },
    { name: "sip_trunk_sid", label: "Elastic SIP Trunk SID (optional)", required: false, secret: false },
  ],
  vobiz: [
    { name: "auth_id", label: "Auth ID", required: true, secret: false },
    { name: "auth_token", label: "Auth token", required: true, secret: true },
    { name: "trunk_group_id", label: "Trunk group ID (optional)", required: false, secret: false },
  ],
  avoxi: [
    { name: "api_token", label: "API token", required: true, secret: true },
    { name: "contact_name", label: "Contact name", required: true, secret: false },
    { name: "base_url", label: "API base URL (optional, defaults to AVOXI's own)", required: false, secret: false },
  ],
  telnyx: [
    { name: "api_key", label: "API key", required: true, secret: true },
    { name: "connection_id", label: "Voice connection ID (optional)", required: false, secret: false },
    { name: "messaging_profile_id", label: "Messaging profile ID (optional)", required: false, secret: false },
  ],
};

/** Concurrent Calls: any whole number from 1 up, no upper limit chosen (the server holds a database integer cap). Blank keeps the saved number. */
export const CONCURRENT_CALLS_DEFAULT = 3;
export const CONCURRENT_CALLS_MAX = 2_147_483_647;

export const listTelephonyProviders = () => request<TelephonyProvider[]>("/telephony/providers");

export const setTelephonyProviderStatus = (id: string, isActive: boolean) =>
  request<TelephonyProvider>(`/telephony/providers/${id}/status`, { method: "PATCH", body: JSON.stringify({ is_active: isActive }) });

/** Saves field values, merged with whatever is already stored — leaving a field out keeps its saved value. Write only:
 *  the reply never contains a value. `fields` may be empty when only the concurrent calls number is saved. */
export const setTelephonyCredentials = (id: string, fields: Record<string, string>, credentialLabel?: string, concurrentCalls?: number) =>
  request<TelephonyProvider>(`/telephony/providers/${id}/credentials`, {
    method: "PUT",
    body: JSON.stringify({
      fields,
      ...(credentialLabel !== undefined ? { credential_label: credentialLabel } : {}),
      ...(concurrentCalls !== undefined ? { concurrent_calls: concurrentCalls } : {}),
    }),
  });

/** The saved field values, decrypted, for the Edit credentials form. The one call that returns credential values: Super Admin only,
 *  audited on every call (the server writes "viewed the credentials"), never cached. Called when the form opens, never for the list. */
export const getTelephonyCredentials = (id: string) =>
  request<{ fields: Record<string, string> }>(`/telephony/providers/${id}/credentials`);

export const removeTelephonyCredentials = (id: string) =>
  request<TelephonyProvider>(`/telephony/providers/${id}/credentials`, { method: "DELETE" });
