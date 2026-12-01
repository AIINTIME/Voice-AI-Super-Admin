import { request } from "@/app/components/tenants/tenant-api";

/** One limit as the server states it: the range, the default and the preset chips. The screen never hard-codes these numbers. */
export interface KbLimitRule {
  min: number;
  max: number;
  default: number;
  presets: number[];
}

/** What the server holds for one tenant's Knowledge Base. A tenant with no row reads as disabled, with the defaults (configured is false). */
export interface TenantKb {
  tenant_id: string;
  tenant_status: "onboarding" | "active" | "suspended";
  configured: boolean;
  status: "enabled" | "disabled";
  max_file_size_mb: number;
  max_number_of_files: number;
  limits: { file_mb: KbLimitRule; files: KbLimitRule };
}

/** What the screen shows: the saved state plus the Super Admin's unsaved changes. */
export interface KbDraft {
  enabled: boolean;
  fileMb: number;
  files: number;
}

export const getTenantKb = (tenantId: string): Promise<TenantKb> => request<TenantKb>(`/tenants/${tenantId}/kb-settings`);

/** Saves the whole draft in one request (all of it is applied or none of it) and returns what the server now holds. */
export const saveTenantKb = (tenantId: string, draft: KbDraft): Promise<TenantKb> =>
  request<TenantKb>(`/tenants/${tenantId}/kb-settings`, {
    method: "PUT",
    body: JSON.stringify({ status: draft.enabled ? "enabled" : "disabled", max_file_size_mb: draft.fileMb, max_number_of_files: draft.files }),
  });

/** The draft that matches what the server holds. */
export const kbDraftOf = (kb: TenantKb): KbDraft => ({ enabled: kb.status === "enabled", fileMb: kb.max_file_size_mb, files: kb.max_number_of_files });

/** The platform default: disabled, with the default limits the server states. */
export const kbDefaults = (kb: TenantKb): KbDraft => ({ enabled: false, fileMb: kb.limits.file_mb.default, files: kb.limits.files.default });

export const kbSame = (a: KbDraft, b: KbDraft): boolean => a.enabled === b.enabled && a.fileMb === b.fileMb && a.files === b.files;
