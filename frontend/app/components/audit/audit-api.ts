import { request, requestFile } from "@/app/components/tenants/tenant-api";
import { filtersQuery, type AuditFilters } from "@/app/components/audit/audit-view";

/** One audit row as the API returns it. Same names as the backend (app/modules/audit/schemas.py AuditRowOut). */
export interface AuditRow {
  id: string;
  seq: number;
  occurred_at: string;
  actor_email: string;
  actor_id: string | null;
  actor_role: string | null;
  actor_type: string;
  action: string;
  category: string | null;
  outcome: string;
  reason: string | null;
  tenant_id: string | null;
  tenant_name: string | null;
  entity_type: string | null;
  entity_id: string | null;
  old_value: string | null;
  new_value: string | null;
  details: Record<string, unknown> | null;
  source_ip: string | null;
  user_agent: string | null;
  request_id: string | null;
  is_legacy: boolean;
  row_hash: string | null;
  /** One readable sentence, written by the server. */
  summary: string;
}

export interface AuditPage {
  items: AuditRow[];
  has_more: boolean;
  /** Pass as before_seq to read the next, older page. */
  next_before_seq: number | null;
  /** Rows that match the filters, in all. Sent with the first page only. */
  total?: number | null;
}

export interface AuditMeta {
  categories: { key: string; label: string }[];
  outcomes: { key: string; label: string }[];
  actions: { action: string; label: string; category: string }[];
}

export interface AuditVerify {
  ok: boolean;
  checked: number;
  head_seq: number | null;
  head_hash: string | null;
  first_bad_seq: number | null;
  reason: string | null;
  verified_at: string;
}

export const PAGE_SIZE = 50;

export const getAuditMeta = () => request<AuditMeta>("/audit-logs/meta");

export const listAuditLogs = (filters: AuditFilters, beforeSeq?: number | null) =>
  request<AuditPage>(`/audit-logs${filtersQuery(filters, { limit: PAGE_SIZE, before_seq: beforeSeq })}`);

/** Walks the chain of fingerprints on the server. */
export const verifyAuditLog = () => request<AuditVerify>("/audit-logs/verify");

/** The filtered log as a file. The server writes one audit row for the export itself. */
export const exportAuditLog = (filters: AuditFilters, format: "csv" | "json") => requestFile(`/audit-logs/export${filtersQuery(filters, { format })}`);
