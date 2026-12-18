import type { Tone } from "@/app/components/agent-studio/controls";

/** The three values the database holds for a tenant. The label is what the Super Admin sees. */
export type TenantDbStatus = "onboarding" | "active" | "suspended";

export const TENANT_DB_STATUSES: TenantDbStatus[] = ["onboarding", "active", "suspended"];

export const TENANT_DB_STATUS_LABEL: Record<TenantDbStatus, string> = {
  onboarding: "On verification",
  active: "Active",
  suspended: "Inactive",
};

/** What each status means. Shown as a hint in the tenant panel. */
export const TENANT_DB_STATUS_HINT: Record<TenantDbStatus, string> = {
  onboarding: "The company signed up and is waiting. Nobody can log in.",
  active: "Everyone in the company can log in.",
  suspended: "Nobody can log in, and open sessions stop.",
};

/** The colour of a status. The label always says it too, so colour is never the only signal. */
export const TENANT_DB_STATUS_TONE: Record<TenantDbStatus, Tone> = {
  onboarding: "info",
  active: "success",
  suspended: "danger",
};

/** One tenant as the Super Admin API returns it. Billing ID is the tenant id. Billing email is the admin email. */
export interface Tenant {
  id: string;
  name: string;
  status: TenantDbStatus;
  gstin: string | null;
  admin_name: string | null;
  admin_email: string | null;
  has_password: boolean;
  created_at: string | null;
  /** Days the tenant's data is kept. 90 when no row is saved yet. */
  retention_days: number;
  /** False until the Super Admin saves a value for this tenant. */
  retention_saved: boolean;
}

/** Returned once, when a password is generated. It is never kept or fetched again. */
export interface IssuedPassword {
  password: string;
  admin_email: string;
  action: "password_generated" | "password_regenerated";
  /** True when the password was also emailed to the admin. */
  email_sent: boolean;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8008";
const TOKEN_KEY = "hi_hello_access_token";

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = typeof window === "undefined" ? null : sessionStorage.getItem(TOKEN_KEY);
  const response = await fetch(`${API_URL}/api${path}`, {
    ...init,
    cache: "no-store",
    headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (typeof body?.detail === "string") detail = body.detail;
    } catch {
      /* not JSON: keep the generic message */
    }
    throw new Error(detail);
  }
  // An empty answer (204, for example after a delete) has no body to read.
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** Fetches a file (an export) with the same sign-in as `request`. Returns the bytes and the file name the server chose. */
export async function requestFile(path: string): Promise<{ blob: Blob; filename: string }> {
  const token = typeof window === "undefined" ? null : sessionStorage.getItem(TOKEN_KEY);
  const response = await fetch(`${API_URL}/api${path}`, { cache: "no-store", headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (typeof body?.detail === "string") detail = body.detail;
    } catch {
      /* not JSON: keep the generic message */
    }
    throw new Error(detail);
  }
  const disposition = response.headers.get("content-disposition") ?? "";
  const filename = /filename="?([^";]+)"?/i.exec(disposition)?.[1] ?? "audit-log";
  return { blob: await response.blob(), filename };
}

export const listTenants = () => request<Tenant[]>("/tenants");

/** The changes staged in the tenant panel. Each is optional, but at least one must be set. */
export interface TenantChanges {
  status?: TenantDbStatus;
  issuePassword?: boolean;
  retentionDays?: number;
}

export interface SaveResult {
  tenant: Tenant;
  /** Set only when a password was generated or reset in this save. It is returned this once and never again. */
  password: IssuedPassword | null;
}

/** Saves every staged change together: all of it is applied or none of it. */
export const saveTenant = (id: string, changes: TenantChanges) =>
  request<SaveResult>(`/tenants/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ status: changes.status ?? null, issue_password: changes.issuePassword ?? false, retention_days: changes.retentionDays ?? null }),
  });
