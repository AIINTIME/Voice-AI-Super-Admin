import { request } from "@/app/components/tenants/tenant-api";

/** One phone number, for any tenant, read only — GET /api/phone-numbers (Super Admin only). */
export interface PhoneNumberRow {
  id: string;
  tenant_id: string;
  tenant_name: string;
  number: string;
  label: string | null;
  enabled: boolean;
  deleted_at: string | null;
  /** Which carrier it was bought from (a telephony provider_key), and that carrier's display name. Both null = added by hand. */
  provider: string | null;
  provider_label: string | null;
  /** The carrier's own id for this number. Null for a number added by hand, or bought from a carrier (Vobiz) whose purchase call returns none. */
  provider_ref: string | null;
  purchased_at: string | null;
  purchase_monthly_fee: number | null;
  purchase_currency: string | null;
  created_at: string;
}

export function listPhoneNumbers(params: { tenantId?: string; includeDeleted?: boolean } = {}) {
  const query = new URLSearchParams();
  if (params.tenantId) query.set("tenant_id", params.tenantId);
  if (params.includeDeleted) query.set("include_deleted", "true");
  const qs = query.toString();
  return request<PhoneNumberRow[]>(`/phone-numbers${qs ? `?${qs}` : ""}`);
}
