/**
 * Founder > Client Portfolio: the rules that turn what the Super Admin API returns into the numbers on the page. No React and no app imports
 * (types only), so a test can run them under Node.
 *
 * Every number here comes from an existing Super Admin endpoint. Nothing is invented. What the API does not hold (agent counts, credits
 * used, support feedback) is not computed here: the page says it is not available.
 */
import type { TenantDbStatus } from "@/app/components/tenants/tenant-api";
import type { TenantItem, TenantPage } from "@/app/components/tenants/modules-api";
import type { CarrierAllocation } from "@/app/components/tenant-telephony/tenant-telephony-api";

/** The statuses a ticket can hold, as the support API states them. A tenant app may write another word: it counts as Active. */
const RESOLVED_STATUSES = ["resolved", "closed"];
const PENDING_STATUSES = ["waiting-on-client"];

export interface TicketStats {
  /** Every ticket the tenant raised. */
  raised: number;
  /** Resolved or closed. */
  resolved: number;
  /** Open, in progress, or any status this page does not know. Work is with us. */
  active: number;
  /** Waiting on the client. Work is with the tenant. */
  pending: number;
}

export const EMPTY_TICKET_STATS: TicketStats = { raised: 0, resolved: 0, active: 0, pending: 0 };

/** Counts a tenant's tickets. Raised is always active + pending + resolved. */
export function ticketStats(rows: readonly { status: string }[]): TicketStats {
  const out = { ...EMPTY_TICKET_STATS };
  for (const { status } of rows) {
    out.raised += 1;
    if (RESOLVED_STATUSES.includes(status)) out.resolved += 1;
    else if (PENDING_STATUSES.includes(status)) out.pending += 1;
    else out.active += 1;
  }
  return out;
}

/** The tickets of every tenant, grouped by tenant id in one pass. */
export function groupByTenant<T extends { tenant_id: string }>(rows: readonly T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const row of rows) {
    const list = out.get(row.tenant_id);
    if (list) list.push(row);
    else out.set(row.tenant_id, [row]);
  }
  return out;
}

export interface ModuleUsage {
  total: number;
  enabled: number;
  /** Enabled modules a tenant can change. */
  editable: number;
  /** Enabled modules a tenant can only look at. */
  viewOnly: number;
  /** The enabled modules, in the order the API sent them. */
  used: { key: string; name: string; level: "view" | "edit"; capped: number }[];
}

/**
 * Which modules a tenant has. A module at Edit with some of its tabs or actions capped at View still counts as Edit for the module, and
 * the number of capped items is kept so the page can say so.
 */
export function moduleUsage(pages: readonly (Pick<TenantPage, "key" | "name" | "enabled" | "level"> & { items?: readonly Pick<TenantItem, "effective">[] })[]): ModuleUsage {
  const used = pages
    .filter((p) => p.enabled)
    .map((p) => ({ key: p.key, name: p.name, level: p.level, capped: p.level === "edit" ? (p.items ?? []).filter((i) => i.effective === "view").length : 0 }));
  const viewOnly = used.filter((m) => m.level === "view").length;
  return { total: pages.length, enabled: used.length, editable: used.length - viewOnly, viewOnly, used };
}

export interface CarrierUse {
  providerId: string;
  name: string;
  /** Concurrent calls the tenant may run on this carrier. */
  allowed: number;
  numbers: number;
  numbersOn: number;
  /** The carrier itself is switched off in Settings. The tenant's allocation stays but no call can use it. */
  carrierOff: boolean;
}

/** The carriers a tenant uses: it holds concurrent calls on it, or it holds a phone number bought from it. A carrier with neither is left out. */
export function carriersInUse(carriers: readonly Pick<CarrierAllocation, "provider_id" | "provider_name" | "is_active" | "allowed" | "numbers">[]): CarrierUse[] {
  return carriers
    .filter((c) => c.allowed > 0 || c.numbers.length > 0)
    .map((c) => ({
      providerId: c.provider_id,
      name: c.provider_name,
      allowed: c.allowed,
      numbers: c.numbers.length,
      numbersOn: c.numbers.filter((n) => n.enabled).length,
      carrierOff: !c.is_active,
    }));
}

export interface LlmCredit {
  name: string;
  /** The tenant's token total for this provider. */
  tokens: number;
  /** How many models it was given from this provider. */
  models: number;
}

/** The LLM providers the tenant has, with its token total for each. The API lists only providers switched on for the tenant. */
export function llmCredits(providers: readonly { provider_name: string; token_limit: number; models: readonly unknown[] }[]): { rows: LlmCredit[]; totalTokens: number } {
  const rows = providers.map((p) => ({ name: p.provider_name, tokens: p.token_limit, models: p.models.length }));
  return { rows, totalTokens: rows.reduce((sum, r) => sum + r.tokens, 0) };
}

export interface SpeechCredit {
  name: string;
  /** The amount in the provider's own unit, as the API states it (a decimal written as text). */
  amount: string;
  unit: string | null;
}

/** The TTS or STT providers switched on for the tenant, with the amount given to it. Providers that are off are left out. */
export function speechCredits(providers: readonly { provider_name: string; enabled: boolean; balance_value: string; balance_unit: string | null }[]): SpeechCredit[] {
  return providers.filter((p) => p.enabled).map((p) => ({ name: p.provider_name, amount: p.balance_value, unit: p.balance_unit }));
}

/** A decimal written as text ("1500.0000") shown without trailing zeros and with Indian digit grouping. Text that is not a number is returned as it is. */
export function formatAmount(text: string): string {
  const n = Number(text);
  if (!Number.isFinite(n)) return text;
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);
}

/** A whole number with Indian digit grouping. */
export const formatCount = (n: number): string => new Intl.NumberFormat("en-IN").format(n);

/** 12,50,000 as "12.5 L", 2,40,00,000 as "2.4 Cr", below a lakh as the plain number. For tokens, which run to millions. */
export function formatCompactIn(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  const abs = Math.abs(n);
  const trim = (v: number) => String(Math.round(v * 100) / 100);
  if (abs >= 1e7) return `${trim(n / 1e7)} Cr`;
  if (abs >= 1e5) return `${trim(n / 1e5)} L`;
  return formatCount(n);
}

/** The tenants by status, for the summary row. */
export function countByStatus(tenants: readonly { status: TenantDbStatus }[]): Record<TenantDbStatus, number> {
  const out: Record<TenantDbStatus, number> = { active: 0, onboarding: 0, suspended: 0 };
  for (const t of tenants) out[t.status] += 1;
  return out;
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export interface MonthCount {
  /** "Jul". */
  label: string;
  count: number;
}

/** Tickets raised in each of the last `months` calendar months, oldest first, the current month last. Months with none count as 0. */
export function monthlyTicketCounts(rows: readonly { date_created: string }[], now: Date, months = 6): MonthCount[] {
  const out: MonthCount[] = [];
  for (let i = months - 1; i >= 0; i -= 1) {
    const first = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({ label: SHORT_MONTHS[first.getMonth()], count: 0 });
  }
  for (const row of rows) {
    const d = new Date(row.date_created);
    if (Number.isNaN(d.getTime())) continue;
    const back = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
    if (back >= 0 && back < months) out[months - 1 - back].count += 1;
  }
  return out;
}

export interface Spark {
  /** The smooth line, as an SVG path. */
  line: string;
  /** The same line closed down to the bottom, for the fill. */
  area: string;
  points: { x: number; y: number }[];
}

/** The geometry of a small trend line in a w by h box. The tallest value touches the top padding; all zeros is a flat line at the bottom. */
export function sparkGeometry(values: readonly number[], w: number, h: number, padX = 8, padY = 10): Spark {
  const peak = Math.max(1, ...values);
  const step = values.length > 1 ? (w - padX * 2) / (values.length - 1) : 0;
  const points = values.map((v, i) => ({ x: padX + step * i, y: h - padY - (v / peak) * (h - padY * 2) }));
  if (points.length === 0) return { line: "", area: "", points };
  let line = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const mid = (a.x + b.x) / 2;
    line += ` C ${mid} ${a.y}, ${mid} ${b.y}, ${b.x} ${b.y}`;
  }
  const last = points[points.length - 1];
  return { line, area: `${line} L ${last.x} ${h} L ${points[0].x} ${h} Z`, points };
}

/** Concurrent calls the client may run, added up over its carriers. */
export const concurrentCallsTotal = (carriers: readonly { allowed: number }[]): number => carriers.reduce((sum, c) => sum + c.allowed, 0);

/** Phone numbers the client holds, added up over its carriers. */
export const phoneNumbersTotal = (carriers: readonly { numbers: readonly unknown[] }[]): number => carriers.reduce((sum, c) => sum + c.numbers.length, 0);

/**
 * Figures the Super Admin API does not hold: agent counts, and credits used and left. They exist only as sample data
 * (the Client Portfolio demo file), and only while the page is in Demo data mode.
 */
export interface DemoFigures {
  agents: { active: number; inactive: number; total: number; inbound: number; outbound: number };
  credits: { used: number; remaining: number };
  /** How the two limits moved: the last six readings, oldest first (the last one is today's), and the change since the month before. */
  trends: { agents: { series: number[]; percent: number }; versions: { series: number[]; added: number } };
}

export interface RecentTicket {
  id: string;
  /** The subject the client wrote. */
  title: string;
  status: string;
  /** ISO time the ticket was raised. */
  date: string;
}

/** The newest tickets first, at most `limit`. A ticket with a date that cannot be read goes last. */
export function recentTickets(rows: readonly { ticket_id: string; title: string; status: string; date_created: string }[], limit = 5): RecentTicket[] {
  const time = (iso: string) => {
    const n = Date.parse(iso);
    return Number.isNaN(n) ? Number.NEGATIVE_INFINITY : n;
  };
  return [...rows]
    .sort((a, b) => time(b.date_created) - time(a.date_created))
    .slice(0, limit)
    .map((r) => ({ id: r.ticket_id, title: r.title, status: r.status, date: r.date_created }));
}
