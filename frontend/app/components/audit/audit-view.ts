/** Pure rules of the Audit Logs screen: the filters, the query string, how a time and a change are written. No React, no imports.
 *  Tested with `npm test` (tests/audit-view.test.cjs). */

export interface AuditFilters {
  /** Free text: who, what, a tenant name, a reason, a record id. */
  q: string;
  tenantId: string;
  category: string;
  action: string;
  outcome: string;
  /** yyyy-mm-dd, UTC. */
  dateFrom: string;
  dateTo: string;
  /** All the lines of one click. Set from the detail panel. */
  requestId: string;
}

export const EMPTY_FILTERS: AuditFilters = { q: "", tenantId: "", category: "", action: "", outcome: "", dateFrom: "", dateTo: "", requestId: "" };

const PARAM_OF: Record<keyof AuditFilters, string> = {
  q: "q",
  tenantId: "tenant_id",
  category: "category",
  action: "action",
  outcome: "outcome",
  dateFrom: "date_from",
  dateTo: "date_to",
  requestId: "request_id",
};

/** The query string for the list and the export: only the filters that are set, then the extras (limit, before_seq, format). Empty when nothing is set. */
export function filtersQuery(filters: AuditFilters, extra: Record<string, string | number | null | undefined> = {}): string {
  const params = new URLSearchParams();
  (Object.keys(PARAM_OF) as (keyof AuditFilters)[]).forEach((key) => {
    const value = filters[key].trim();
    if (value) params.set(PARAM_OF[key], value);
  });
  Object.entries(extra).forEach(([key, value]) => {
    if (value !== null && value !== undefined && value !== "") params.set(key, String(value));
  });
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** How many filters are set, for the "Clear filters" button. */
export const activeFilterCount = (filters: AuditFilters): number => (Object.keys(PARAM_OF) as (keyof AuditFilters)[]).filter((key) => filters[key].trim() !== "").length;

/** Picking another category drops an action that belongs to the old one. */
export function withCategory(filters: AuditFilters, category: string, actionCategory: (action: string) => string | undefined): AuditFilters {
  const keepAction = filters.action && (!category || actionCategory(filters.action) === category);
  return { ...filters, category, action: keepAction ? filters.action : "" };
}

export type OutcomeTone = "success" | "warning" | "danger";
export const OUTCOME_TONE: Record<string, OutcomeTone> = { success: "success", refused: "warning", failure: "danger" };
export const OUTCOME_LABEL: Record<string, string> = { success: "Done", refused: "Refused", failure: "Failed" };

export const outcomeTone = (outcome: string): OutcomeTone => OUTCOME_TONE[outcome] ?? "warning";
export const outcomeLabel = (outcome: string): string => OUTCOME_LABEL[outcome] ?? outcome;

const pad = (n: number) => String(n).padStart(2, "0");

/** The time in UTC, to the second, the way an auditor reads it. Not shifted by the viewer's time zone. */
export function formatUtc(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} UTC`;
}

/** The time in the viewer's time zone, short. */
export function formatLocal(iso: string, locale = "en-IN"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(locale, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export interface DetailLine {
  label: string;
  /** Set for a change: the value before and after. */
  before?: string;
  after?: string;
  /** Set for a plain fact. */
  value?: string;
}

const humanize = (key: string): string => {
  const text = key.replace(/_/g, " ").trim();
  return text ? text[0].toUpperCase() + text.slice(1) : key;
};

function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "empty";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (Array.isArray(value)) return value.length === 0 ? "none" : value.map(show).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isChange = (value: unknown): value is { old: unknown; new: unknown } => isRecord(value) && "old" in value && "new" in value;

/** The row's details as lines for the detail panel: a change reads "before to after", anything else is a fact. The target is shown elsewhere. */
export function detailLines(details: Record<string, unknown> | null | undefined, prefix = ""): DetailLine[] {
  if (!details) return [];
  const lines: DetailLine[] = [];
  Object.entries(details).forEach(([key, value]) => {
    if (!prefix && key === "target") return;
    const label = prefix ? `${prefix} / ${humanize(key)}` : humanize(key);
    if (isChange(value)) {
      lines.push({ label, before: show(value.old), after: show(value.new) });
    } else if (isRecord(value)) {
      lines.push(...detailLines(value, label));
    } else {
      lines.push({ label, value: show(value) });
    }
  });
  return lines;
}

/** The first and last row of a page, for "Showing newest 50". */
export const pageRange = (items: { seq: number }[]): string => (items.length === 0 ? "" : `#${items[0].seq} to #${items[items.length - 1].seq}`);

/** What to tell the Super Admin after a Verify. */
export function verifyMessage(result: { ok: boolean; checked: number; first_bad_seq: number | null; reason: string | null }): string {
  if (result.ok) return `All ${result.checked.toLocaleString("en-IN")} rows are as they were written.`;
  return `Row #${result.first_bad_seq ?? "?"} does not fit: ${result.reason ?? "unknown"}. ${result.checked.toLocaleString("en-IN")} rows before it are fine.`;
}
