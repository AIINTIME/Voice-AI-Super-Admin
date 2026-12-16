/** The filters of the Audit Logs screen, applied here to a list already in the browser (the Tenants Activity sample records). Same rules as the server's
 *  GET /audit-logs: every filter that is set must match, the search looks in the words of the row, the dates are UTC days and include both ends.
 *  No React. Tested with `npm test` (tests/tenant-activity.test.cjs). */
import type { AuditRow } from "@/app/components/audit/audit-api";
import type { AuditFilters } from "@/app/components/audit/audit-view";

const dayOf = (iso: string) => iso.slice(0, 10);

/** The rows that match the filters, in the order they came (newest first). */
export function filterActivity(rows: AuditRow[], filters: AuditFilters): AuditRow[] {
  const q = filters.q.trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.tenantId && row.tenant_id !== filters.tenantId) return false;
    if (filters.category && row.category !== filters.category) return false;
    if (filters.action && row.action !== filters.action) return false;
    if (filters.outcome && row.outcome !== filters.outcome) return false;
    if (filters.requestId && row.request_id !== filters.requestId) return false;
    const day = dayOf(row.occurred_at);
    if (filters.dateFrom && day < filters.dateFrom) return false;
    if (filters.dateTo && day > filters.dateTo) return false;
    if (!q) return true;
    return [row.summary, row.actor_email, row.tenant_name, row.action, row.reason, row.entity_id, row.old_value, row.new_value, row.request_id, row.details ? JSON.stringify(row.details) : null]
      .filter(Boolean)
      .some((text) => String(text).toLowerCase().includes(q));
  });
}

/** How many rows each tenant has, for a check that a tenant filter returns what it should. */
export const countByTenant = (rows: AuditRow[]): Record<string, number> =>
  rows.reduce<Record<string, number>>((counts, row) => {
    if (row.tenant_id) counts[row.tenant_id] = (counts[row.tenant_id] ?? 0) + 1;
    return counts;
  }, {});

/** One page of a list (1-based). A page past the end is the last page. */
export function pageOf<T>(items: T[], page: number, size: number): { rows: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const at = Math.min(Math.max(1, page), pages);
  return { rows: items.slice((at - 1) * size, at * size), page: at, pages };
}
