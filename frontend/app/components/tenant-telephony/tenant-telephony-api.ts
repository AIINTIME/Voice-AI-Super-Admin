import { request } from "@/app/components/tenants/tenant-api";

/**
 * Tenant Telephony: the concurrent calls a tenant may run on each telephony carrier (backend/app/modules/tenant_telephony/).
 * A carrier's total is its Concurrent Calls on the Telephony page. What all tenants hold never adds up to more than that: the server
 * refuses a save that does not fit. No row saved means 0. Numbers are read from phone_numbers and are not edited here.
 */
export interface TelephonyNumber {
  id: string;
  number: string;
  label: string | null;
  enabled: boolean;
}

export interface CarrierAllocation {
  provider_id: string;
  provider_key: string;
  provider_name: string;
  is_active: boolean;
  /** The carrier's total, shared by every tenant. */
  pool: number;
  /** What this tenant holds now. */
  allowed: number;
  /** What every other tenant holds on this carrier. */
  given_to_others: number;
  /** The most this tenant can be given: pool minus given_to_others, never below 0. */
  max_allowed: number;
  numbers: TelephonyNumber[];
}

export interface TenantTelephony {
  tenant_id: string;
  tenant_status: string;
  carriers: CarrierAllocation[];
}

export const getTenantTelephony = (tenantId: string) => request<TenantTelephony>(`/tenants/${tenantId}/concurrent-calls`);

/** Saves the listed carriers in one request: all are saved or none. A carrier left out keeps what it has. */
export const saveTenantTelephony = (tenantId: string, allocations: { provider_id: string; concurrent_calls: number }[]) =>
  request<TenantTelephony>(`/tenants/${tenantId}/concurrent-calls`, { method: "PUT", body: JSON.stringify({ allocations }) });
