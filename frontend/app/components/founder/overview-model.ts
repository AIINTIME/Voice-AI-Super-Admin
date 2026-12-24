/**
 * Founder > Founder Overview: the rules that turn what the Super Admin API returns into the numbers and the attention list on the page.
 * No React. The only imports are the Client Portfolio rules this page reuses (ticket counts, tenant status counts, monthly counts), so a test
 * can run this file under Node (tests/founder-overview.test.cjs).
 *
 * Every figure comes from an endpoint that already exists. Nothing is invented. What the platform does not hold yet (billing, calls,
 * consumption, per-tenant module use) is not computed here: the page says it is not connected.
 */
import { PENDING_STATUSES, countByStatus, monthlyTicketCounts, ticketStats, type MonthCount, type TicketStats } from "@/app/components/founder/client-portfolio-model";
import type { TenantDbStatus } from "@/app/components/tenants/tenant-api";

// ---- thresholds: one place, so the page and its test agree ---------------------------------------------------
/** An open ticket older than this many days is stale. */
export const STALE_TICKET_DAYS = 7;
/** A tenant waiting for verification this long is flagged as a delay. */
export const VERIFICATION_DELAY_DAYS = 3;
/** A speech pool with this share (or more) of its account handed out is almost full. */
export const POOL_WARN_PCT = 90;
/** The audit window the page reads, in days. */
export const AUDIT_WINDOW_DAYS = 7;
/** The support list returns at most this many tickets (backend support/service.py LIST_LIMIT). At the limit, older tickets may be missing. */
export const TICKET_LIST_LIMIT = 1000;

const DAY_MS = 86_400_000;

/** Whole days from an ISO time to `now`. Null when the time is missing or not a date. Never negative. */
export function daysSince(iso: string | null | undefined, now: Date): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((now.getTime() - t) / DAY_MS));
}

/** A decimal that arrives as text ("5000.00") or as a number. Null when it is not a finite number. */
export function toNumber(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** `part` as a whole percent of `whole`, 0 when there is no whole. */
export const pct = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 100) : 0);

// ---- tenants -------------------------------------------------------------------------------------------------
export interface TenantLike {
  id: string;
  name: string;
  status: TenantDbStatus;
  has_password: boolean;
  created_at: string | null;
}

export interface TenantSummary {
  total: number;
  active: number;
  onboarding: number;
  suspended: number;
  /** Active tenants as a whole percent of all tenants. */
  activePct: number;
  /** Active tenants whose admin has no login password yet: the company is live but nobody can sign in. */
  accessNotSet: number;
  /** Tenants created in the last 30 days, and in the 30 days before that. */
  signups30: number;
  signupsPrev30: number;
  /** Days the longest-waiting tenant has been on verification. Null when none waits or no date is held. */
  oldestVerificationDays: number | null;
  /** Tenants on verification for at least VERIFICATION_DELAY_DAYS. */
  verificationDelayed: number;
  /** Sign-ups per calendar month, the last six, oldest first. */
  monthly: MonthCount[];
  /** The path from sign-up to a client that can really use the platform. Each stage is a subset of the one before. */
  funnel: { registered: number; verified: number; active: number; withLogin: number };
  /** The five newest tenants. */
  newest: { id: string; name: string; status: TenantDbStatus; created_at: string | null }[];
  /** Up to five tenants on verification, the longest wait first. Days is null when no date is held. */
  waiting: { id: string; name: string; days: number | null }[];
  /** Up to five active tenants whose admin has no login password yet. */
  noLogin: { id: string; name: string }[];
}

export function summarizeTenants(tenants: readonly TenantLike[], now: Date): TenantSummary {
  const by = countByStatus(tenants);
  let signups30 = 0;
  let signupsPrev30 = 0;
  let oldest: number | null = null;
  let delayed = 0;
  let accessNotSet = 0;
  for (const t of tenants) {
    const age = daysSince(t.created_at, now);
    if (age !== null) {
      if (age < 30) signups30 += 1;
      else if (age < 60) signupsPrev30 += 1;
    }
    if (t.status === "onboarding" && age !== null) {
      oldest = oldest === null ? age : Math.max(oldest, age);
      if (age >= VERIFICATION_DELAY_DAYS) delayed += 1;
    }
    if (t.status === "active" && !t.has_password) accessNotSet += 1;
  }
  const dated = tenants.filter((t) => t.created_at && !Number.isNaN(new Date(t.created_at).getTime()));
  const newest = [...dated]
    .sort((a, b) => new Date(b.created_at as string).getTime() - new Date(a.created_at as string).getTime())
    .slice(0, 5)
    .map((t) => ({ id: t.id, name: t.name, status: t.status, created_at: t.created_at }));
  return {
    total: tenants.length,
    active: by.active,
    onboarding: by.onboarding,
    suspended: by.suspended,
    activePct: pct(by.active, tenants.length),
    accessNotSet,
    signups30,
    signupsPrev30,
    oldestVerificationDays: oldest,
    verificationDelayed: delayed,
    monthly: monthlyTicketCounts(dated.map((t) => ({ date_created: t.created_at as string })), now),
    // Verified means no longer waiting on verification (active or later switched off). With login means active and able to sign in.
    funnel: { registered: tenants.length, verified: tenants.length - by.onboarding, active: by.active, withLogin: by.active - accessNotSet },
    newest,
    waiting: tenants
      .filter((t) => t.status === "onboarding")
      .map((t) => ({ id: t.id, name: t.name, days: daysSince(t.created_at, now) }))
      .sort((a, b) => (b.days ?? -1) - (a.days ?? -1) || a.name.localeCompare(b.name))
      .slice(0, 5),
    noLogin: tenants.filter((t) => t.status === "active" && !t.has_password).slice(0, 5).map((t) => ({ id: t.id, name: t.name })),
  };
}

// ---- support tickets -----------------------------------------------------------------------------------------
export type Priority = "urgent" | "high" | "medium" | "low";
const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

export interface TicketLike {
  ticket_id: string;
  tenant_id: string;
  tenant_name: string;
  title: string;
  status: string;
  priority: string;
  date_created: string;
}

export interface TicketBrief {
  ticket_id: string;
  title: string;
  tenant_name: string;
  priority: string;
  status: string;
  ageDays: number | null;
}

export interface TicketSummary {
  stats: TicketStats;
  /** Not resolved and not closed: work is with us or with the tenant. */
  open: number;
  openByPriority: Record<Priority, number>;
  /** Open for more than STALE_TICKET_DAYS days. */
  stale: number;
  oldestOpenDays: number | null;
  /** Tickets raised per calendar month, the last six, oldest first. */
  monthly: MonthCount[];
  /** Open tickets by how long they have been open: up to 2 days, 3 to 7, 8 to 14, and older. A ticket with no date is left out. */
  ageBuckets: { key: "d2" | "d7" | "d14" | "older"; count: number }[];
  /** Tenants with the most open tickets, at most five. */
  topOpen: { id: string; name: string; open: number; raised: number }[];
  /** The open tickets that need a person first: urgent, then high, then the oldest. At most four. */
  urgentList: TicketBrief[];
  /** The five open tickets raised most recently. */
  latestOpen: TicketBrief[];
  /** Up to five open tickets of urgent or high priority, urgent first, then the longest open. */
  highOpen: TicketBrief[];
  /** Up to three tickets with our team (not waiting on the client) that have been open for more than STALE_TICKET_DAYS days, the longest first.
   *  The ticket list holds no last-reply time, so the days run from the day the ticket was raised. */
  longestWaiting: TicketBrief[];
  /** True when the list reached the server's limit, so older tickets may be missing and counts can be low. */
  capped: boolean;
}

const isOpenStatus = (s: string) => s !== "resolved" && s !== "closed";

export function summarizeTickets(rows: readonly TicketLike[], now: Date): TicketSummary {
  const stats = ticketStats(rows);
  const openByPriority: Record<Priority, number> = { urgent: 0, high: 0, medium: 0, low: 0 };
  const perTenant = new Map<string, { id: string; name: string; open: number; raised: number }>();
  const openRows: TicketLike[] = [];
  let stale = 0;
  let oldest: number | null = null;
  const ages = { d2: 0, d7: 0, d14: 0, older: 0 };
  for (const r of rows) {
    const t = perTenant.get(r.tenant_id) ?? { id: r.tenant_id, name: r.tenant_name, open: 0, raised: 0 };
    t.raised += 1;
    perTenant.set(r.tenant_id, t);
    if (!isOpenStatus(r.status)) continue;
    t.open += 1;
    openRows.push(r);
    if (r.priority in openByPriority) openByPriority[r.priority as Priority] += 1;
    const age = daysSince(r.date_created, now);
    if (age !== null) {
      if (age > STALE_TICKET_DAYS) stale += 1;
      oldest = oldest === null ? age : Math.max(oldest, age);
      ages[age <= 2 ? "d2" : age <= 7 ? "d7" : age <= 14 ? "d14" : "older"] += 1;
    }
  }
  const brief = (r: TicketLike): TicketBrief => ({ ticket_id: r.ticket_id, title: r.title, tenant_name: r.tenant_name, priority: r.priority, status: r.status, ageDays: daysSince(r.date_created, now) });
  const byPriorityThenOldest = (a: TicketLike, b: TicketLike) => (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9) || new Date(a.date_created).getTime() - new Date(b.date_created).getTime();
  const urgentList = [...openRows].sort(byPriorityThenOldest).slice(0, 4).map(brief);
  const highOpen = openRows.filter((r) => r.priority === "urgent" || r.priority === "high").sort(byPriorityThenOldest).slice(0, 5).map(brief);
  const longestWaiting = openRows
    .filter((r) => !PENDING_STATUSES.includes(r.status) && (daysSince(r.date_created, now) ?? 0) > STALE_TICKET_DAYS)
    .sort((a, b) => new Date(a.date_created).getTime() - new Date(b.date_created).getTime())
    .slice(0, 3)
    .map(brief);
  const latestOpen = [...openRows].sort((a, b) => new Date(b.date_created).getTime() - new Date(a.date_created).getTime()).slice(0, 5).map(brief);
  const topOpen = [...perTenant.values()]
    .filter((t) => t.open > 0)
    .sort((a, b) => b.open - a.open || b.raised - a.raised || a.name.localeCompare(b.name))
    .slice(0, 5);
  return {
    stats,
    open: stats.active + stats.pending,
    openByPriority,
    stale,
    oldestOpenDays: oldest,
    monthly: monthlyTicketCounts(rows, now),
    ageBuckets: [
      { key: "d2", count: ages.d2 },
      { key: "d7", count: ages.d7 },
      { key: "d14", count: ages.d14 },
      { key: "older", count: ages.older },
    ],
    topOpen,
    urgentList,
    latestOpen,
    highOpen,
    longestWaiting,
    capped: rows.length >= TICKET_LIST_LIMIT,
  };
}

// ---- AI providers (LLM, STT, TTS) ----------------------------------------------------------------------------
export interface ProviderLike {
  display_name: string;
  is_active: boolean;
  has_credential: boolean;
  /** LLM only. */
  key_status?: string;
  /** LLM only. */
  credit_available_status?: string;
}

export type ProviderState = "ready" | "noKey" | "rejected" | "exhausted" | "off";

export interface ProviderSummary {
  /** Every provider with its state, in the order the API sent them. */
  providers: { name: string; state: ProviderState }[];
  total: number;
  active: number;
  /** Active providers that can be called: a key is stored and it was not rejected. */
  ready: number;
  /** Active providers with no key stored. */
  activeNoKey: string[];
  /** Active providers whose stored key the last check rejected. */
  keyRejected: string[];
  /** Active providers whose credit the last check found exhausted. */
  creditExhausted: string[];
}

export function summarizeProviders(rows: readonly ProviderLike[]): ProviderSummary {
  const active = rows.filter((p) => p.is_active);
  const activeNoKey = active.filter((p) => !p.has_credential).map((p) => p.display_name);
  const keyRejected = active.filter((p) => p.has_credential && p.key_status === "rejected").map((p) => p.display_name);
  const creditExhausted = active.filter((p) => p.credit_available_status === "exhausted").map((p) => p.display_name);
  const ready = active.filter((p) => p.has_credential && p.key_status !== "rejected" && p.credit_available_status !== "exhausted").length;
  const stateOf = (p: ProviderLike): ProviderState =>
    !p.is_active ? "off" : !p.has_credential ? "noKey" : p.key_status === "rejected" ? "rejected" : p.credit_available_status === "exhausted" ? "exhausted" : "ready";
  return { providers: rows.map((p) => ({ name: p.display_name, state: stateOf(p) })), total: rows.length, active: active.length, ready, activeNoKey, keyRejected, creditExhausted };
}

// ---- speech pools (STT, TTS): what is handed out of each provider's account --------------------------------
export interface PoolLike {
  provider_name: string;
  provider_is_active: boolean;
  account_unit: string | null;
  account_value: string | number | null;
  given_total: string | number;
}

export interface PoolRow {
  name: string;
  unit: string;
  account: number;
  given: number;
  /** Share of the account handed out to tenants, whole percent, capped at 100. */
  givenPct: number;
}

export interface PoolSummary {
  /** Active providers that have an account balance set, each with the share handed out. Fullest first. */
  rows: PoolRow[];
  /** Active providers with no account balance set: nothing can be handed out from them. */
  noAccount: string[];
  /** Rows at or above POOL_WARN_PCT. */
  nearlyFull: PoolRow[];
}

/** The pools are allocation ledgers: the page says "handed out", never "used". Nothing is deducted by calls. */
export function summarizePool(rows: readonly PoolLike[]): PoolSummary {
  const out: PoolRow[] = [];
  const noAccount: string[] = [];
  for (const p of rows) {
    if (!p.provider_is_active) continue;
    const account = toNumber(p.account_value);
    if (account === null || account <= 0) {
      noAccount.push(p.provider_name);
      continue;
    }
    const given = toNumber(p.given_total) ?? 0;
    out.push({ name: p.provider_name, unit: p.account_unit ?? "", account, given, givenPct: Math.min(100, pct(given, account)) });
  }
  out.sort((a, b) => b.givenPct - a.givenPct || a.name.localeCompare(b.name));
  return { rows: out, noAccount, nearlyFull: out.filter((r) => r.givenPct >= POOL_WARN_PCT) };
}

// ---- telephony carriers and phone numbers --------------------------------------------------------------------
export interface CarrierLike {
  display_name: string;
  is_active: boolean;
  concurrent_calls: number;
  missing_fields: readonly string[];
}

export interface TelephonySummary {
  total: number;
  active: number;
  /** Active carriers with every required field set. */
  ready: number;
  /** Active carriers still missing required credentials. */
  incomplete: string[];
  /** Calls the ready carriers may run at once, added up. */
  capacity: number;
  /** Every switched on carrier with the calls it may run at once, most first. `ready` is false while required credentials are missing. */
  carriers: { name: string; calls: number; ready: boolean }[];
}

export function summarizeTelephony(rows: readonly CarrierLike[]): TelephonySummary {
  const active = rows.filter((c) => c.is_active);
  const ready = active.filter((c) => c.missing_fields.length === 0);
  return {
    total: rows.length,
    active: active.length,
    ready: ready.length,
    incomplete: active.filter((c) => c.missing_fields.length > 0).map((c) => c.display_name),
    capacity: ready.reduce((sum, c) => sum + (Number.isFinite(c.concurrent_calls) ? c.concurrent_calls : 0), 0),
    carriers: active
      .map((c) => ({ name: c.display_name, calls: Number.isFinite(c.concurrent_calls) ? c.concurrent_calls : 0, ready: c.missing_fields.length === 0 }))
      .sort((a, b) => b.calls - a.calls || a.name.localeCompare(b.name)),
  };
}

export interface NumberLike {
  tenant_id: string;
  enabled: boolean;
  deleted_at: string | null;
  provider_label: string | null;
  purchase_monthly_fee: string | number | null;
  purchase_currency: string | null;
}

export interface NumbersSummary {
  /** Numbers that are not deleted. */
  total: number;
  enabled: number;
  disabled: number;
  /** Tenants holding at least one number that is not deleted. */
  tenants: number;
  /** Enabled numbers per carrier. Numbers added by hand have a null label. Largest first. */
  byCarrier: { label: string | null; count: number }[];
  /** Monthly fee of the enabled bought numbers, added up per currency. A number with no fee recorded adds nothing. */
  monthlyFees: { currency: string; amount: number }[];
}

export function summarizeNumbers(rows: readonly NumberLike[]): NumbersSummary {
  const live = rows.filter((r) => r.deleted_at === null);
  const enabled = live.filter((r) => r.enabled);
  const carriers = new Map<string | null, number>();
  const fees = new Map<string, number>();
  for (const r of enabled) {
    carriers.set(r.provider_label, (carriers.get(r.provider_label) ?? 0) + 1);
    const fee = toNumber(r.purchase_monthly_fee);
    if (fee !== null && r.purchase_currency) fees.set(r.purchase_currency, (fees.get(r.purchase_currency) ?? 0) + fee);
  }
  return {
    total: live.length,
    enabled: enabled.length,
    disabled: live.length - enabled.length,
    tenants: new Set(live.map((r) => r.tenant_id)).size,
    byCarrier: [...carriers.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
    monthlyFees: [...fees.entries()].map(([currency, amount]) => ({ currency, amount })).sort((a, b) => a.currency.localeCompare(b.currency)),
  };
}

// ---- the attention list --------------------------------------------------------------------------------------
export type Severity = "high" | "medium" | "low";
export type AttentionKind =
  | "urgentTickets"
  | "highTickets"
  | "staleTickets"
  | "verificationDelay"
  | "accessNotSet"
  | "providerNoKey"
  | "keyRejected"
  | "creditExhausted"
  | "poolNearlyFull"
  | "rechargeNow"
  | "rechargeLow"
  | "carrierIncomplete"
  | "auditFailures"
  | "auditRefused"
  | "chainBroken";

export type AttentionArea = "support" | "clients" | "ai" | "telephony" | "audit";

export interface AttentionItem {
  id: string;
  kind: AttentionKind;
  area: AttentionArea;
  severity: Severity;
  /** The number the sentence is about (tickets, tenants, providers, a percent). */
  count: number;
  /** Names the sentence mentions, for example the providers. */
  names: string[];
  /** A second figure some sentences need (a day count, a percent). */
  extra: number | null;
  /** Which AI service the item belongs to, for the three provider kinds. */
  service?: "LLM" | "STT" | "TTS";
  /** True for a made-up sample alert. Real items never set it. */
  sample?: boolean;
}

export interface AttentionInput {
  tenants: TenantSummary | null;
  tickets: TicketSummary | null;
  ai: { LLM: ProviderSummary | null; STT: ProviderSummary | null; TTS: ProviderSummary | null };
  pools: { STT: PoolSummary | null; TTS: PoolSummary | null };
  telephony: TelephonySummary | null;
  /** Counts for the audit window. Null while they are not known. */
  audit: { failures: number | null; refused: number | null };
  /** The last chain check, when the Founder ran one. */
  chain: { ok: boolean; first_bad_seq: number | null } | null;
  /** Recharge status of the switched on providers. Null or left out while it is not known. */
  recharge?: RechargeSummary | null;
}

const SEVERITY_RANK: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

/** Everything that needs the Founder's eye, most serious first. A source that has not loaded adds nothing: the page shows its own error. */
export function buildAttention(input: AttentionInput): AttentionItem[] {
  const out: AttentionItem[] = [];
  const add = (item: Omit<AttentionItem, "names" | "extra"> & { names?: string[]; extra?: number | null }) => out.push({ names: [], extra: null, ...item });

  const tk = input.tickets;
  if (tk) {
    if (tk.openByPriority.urgent > 0) add({ id: "tickets-urgent", kind: "urgentTickets", area: "support", severity: "high", count: tk.openByPriority.urgent });
    if (tk.openByPriority.high > 0) add({ id: "tickets-high", kind: "highTickets", area: "support", severity: "high", count: tk.openByPriority.high });
    if (tk.stale > 0) add({ id: "tickets-stale", kind: "staleTickets", area: "support", severity: "medium", count: tk.stale, extra: STALE_TICKET_DAYS });
  }

  const tn = input.tenants;
  if (tn) {
    if (tn.onboarding > 0) {
      add({ id: "tenants-verification", kind: "verificationDelay", area: "clients", severity: tn.verificationDelayed > 0 ? "medium" : "low", count: tn.onboarding, extra: tn.oldestVerificationDays });
    }
    if (tn.accessNotSet > 0) add({ id: "tenants-access", kind: "accessNotSet", area: "clients", severity: "medium", count: tn.accessNotSet });
  }

  for (const service of ["LLM", "STT", "TTS"] as const) {
    const s = input.ai[service];
    if (!s) continue;
    if (s.activeNoKey.length > 0) add({ id: `ai-nokey-${service}`, kind: "providerNoKey", area: "ai", severity: "high", count: s.activeNoKey.length, names: s.activeNoKey, service });
    if (s.keyRejected.length > 0) add({ id: `ai-rejected-${service}`, kind: "keyRejected", area: "ai", severity: "high", count: s.keyRejected.length, names: s.keyRejected, service });
    if (s.creditExhausted.length > 0) add({ id: `ai-credit-${service}`, kind: "creditExhausted", area: "ai", severity: "high", count: s.creditExhausted.length, names: s.creditExhausted, service });
  }
  for (const service of ["STT", "TTS"] as const) {
    const p = input.pools[service];
    if (p && p.nearlyFull.length > 0) {
      add({ id: `pool-${service}`, kind: "poolNearlyFull", area: "ai", severity: "medium", count: p.nearlyFull.length, names: p.nearlyFull.map((r) => r.name), extra: p.nearlyFull[0].givenPct, service });
    }
  }

  // Providers whose balance is used up (an LLM whose credit ran out is already listed above), and providers close to it.
  if (input.recharge) {
    for (const service of ["LLM", "STT", "TTS"] as const) {
      const used = input.recharge.rows.filter((r) => r.kind === service && r.need === "now" && r.reason === "fullyHandedOut");
      if (used.length > 0) add({ id: `recharge-now-${service}`, kind: "rechargeNow", area: "ai", severity: "high", count: used.length, names: used.map((r) => r.name), extra: null, service });
      const near = input.recharge.rows.filter((r) => r.kind === service && r.need === "low");
      if (near.length > 0) add({ id: `recharge-low-${service}`, kind: "rechargeLow", area: "ai", severity: "high", count: near.length, names: near.map((r) => r.name), extra: near[0].givenPct, service });
    }
  }

  const tel = input.telephony;
  if (tel && tel.incomplete.length > 0) add({ id: "telephony-incomplete", kind: "carrierIncomplete", area: "telephony", severity: "high", count: tel.incomplete.length, names: tel.incomplete });

  if (input.audit.failures !== null && input.audit.failures > 0) add({ id: "audit-failures", kind: "auditFailures", area: "audit", severity: "medium", count: input.audit.failures, extra: AUDIT_WINDOW_DAYS });
  if (input.audit.refused !== null && input.audit.refused > 0) add({ id: "audit-refused", kind: "auditRefused", area: "audit", severity: "low", count: input.audit.refused, extra: AUDIT_WINDOW_DAYS });
  if (input.chain && !input.chain.ok) add({ id: "audit-chain", kind: "chainBroken", area: "audit", severity: "high", count: 1, extra: input.chain.first_bad_seq });

  // A stable sort: equal severities keep the order above, which lists support, clients, AI, telephony and audit.
  return out.map((item, i) => ({ item, i })).sort((a, b) => SEVERITY_RANK[a.item.severity] - SEVERITY_RANK[b.item.severity] || a.i - b.i).map((x) => x.item);
}

/** The items that need action now: the urgent and high priority ones. Everything of medium or low weight is left out. */
export function immediateAttention(items: readonly AttentionItem[]): AttentionItem[] {
  return items.filter((i) => i.severity === "high");
}

/**
 * Adds sample alerts for each area that has no real item. An area that already has a real item gets none. The result keeps the order of
 * `buildAttention`: most serious first, ties in area order. Pass the samples in; this file holds none.
 */
export function withSampleItems(real: readonly AttentionItem[], samples: readonly AttentionItem[]): AttentionItem[] {
  const covered = new Set(real.map((i) => i.area));
  const areaOrder: AttentionArea[] = ["support", "clients", "ai", "telephony", "audit"];
  const added = samples.filter((s) => !covered.has(s.area));
  const all = [...real, ...added];
  return all
    .map((item, i) => ({ item, i }))
    .sort((a, b) => SEVERITY_RANK[a.item.severity] - SEVERITY_RANK[b.item.severity] || areaOrder.indexOf(a.item.area) - areaOrder.indexOf(b.item.area) || a.i - b.i)
    .map((x) => x.item);
}

/** The UTC day `days` ago as yyyy-mm-dd, the form the audit API takes. */
export function utcDayAgo(days: number, now: Date): string {
  const d = new Date(now.getTime() - days * DAY_MS);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

// ---- the outcome split of the audit window ------------------------------------------------------------------
export interface AuditOutcomes {
  /** Done, failed and refused add up to `total`. */
  done: number;
  failed: number;
  refused: number;
  total: number;
}

/** The outcome split of the audit window. Null unless the total and both counts are known: a missing count is never guessed. */
export function auditOutcomes(total: number | null, failures: number | null, refused: number | null): AuditOutcomes | null {
  if (total === null || failures === null || refused === null || total <= 0) return null;
  const failed = Math.min(failures, total);
  const ref = Math.min(refused, total - failed);
  return { done: total - failed - ref, failed, refused: ref, total };
}

// ---- the attention list as numbers, for its charts ----------------------------------------------------------
export interface AttentionTally {
  /** Items per severity. */
  severity: Record<Severity, number>;
  /** Items per area and severity. */
  byArea: Record<AttentionArea, Record<Severity, number>>;
}

export function attentionTally(items: readonly AttentionItem[]): AttentionTally {
  const blank = (): Record<Severity, number> => ({ high: 0, medium: 0, low: 0 });
  const out: AttentionTally = { severity: blank(), byArea: { support: blank(), clients: blank(), ai: blank(), telephony: blank(), audit: blank() } };
  for (const i of items) {
    out.severity[i.severity] += 1;
    out.byArea[i.area][i.severity] += 1;
  }
  return out;
}

// ---- recharge and connection of the AI providers -----------------------------------------------------------------
export type AiKind = "LLM" | "STT" | "TTS";

/** What the three provider lists return, as far as this page needs. LLM has a key check and a credit status; STT and TTS have a balance the Super Admin typed. */
export interface RechargeProvider {
  display_name: string;
  is_active: boolean;
  has_credential: boolean;
  /** LLM only. */
  key_status?: string;
  last_validated_at?: string | null;
  credit_available_status?: string;
  credit_status_checked_at?: string | null;
  /** LLM only: the provider's token limit, set in Settings. */
  token_limit?: number | null;
  /** STT and TTS only. */
  balance_unit?: string | null;
  balance_value?: string | null;
  amount_paid?: string | null;
  amount_currency?: string | null;
  balance_updated_at?: string | null;
}

/** One line of a tenant's pool call. given_total is what every tenant holds together, so the one tenant read stands for the whole platform. */
export interface RechargePoolRow {
  provider_name: string;
  given_total: string | number;
}

/** How soon a provider needs more balance. Now: used up or the last check said the credit is gone. Low: nearly all handed out. NoBalance: none recorded, so nothing can be handed out. */
export type RechargeNeed = "now" | "low" | "noBalance" | "ok";
export type RechargeReason = "creditExhausted" | "fullyHandedOut" | "nearlyFull" | "noBalance" | null;
/** Connected: the key was checked and works (LLM only). Failed: the key was rejected. NotChecked: stored, never checked (LLM). KeyStored: stored, and nothing says whether it works (STT, TTS). NoKey: none stored. */
export type Connection = "connected" | "failed" | "notChecked" | "keyStored" | "noKey";

export interface RechargeRow {
  kind: AiKind;
  name: string;
  need: RechargeNeed;
  reason: RechargeReason;
  connection: Connection;
  /** When the key was last checked (LLM). */
  checkedAt: string | null;
  /** The credit check of an LLM provider. */
  credit: string | null;
  creditCheckedAt: string | null;
  unit: string;
  /** The balance recorded for the provider: tokens for LLM, the typed balance for STT and TTS. Null when none is recorded. */
  balance: number | null;
  /** Handed out to tenants. Null when the pool could not be read. */
  given: number | null;
  left: number | null;
  givenPct: number | null;
  paid: number | null;
  currency: string | null;
  updatedAt: string | null;
}

export interface RechargeSummary {
  /** Providers that are switched on, most urgent first. */
  rows: RechargeRow[];
  counts: { now: number; low: number; noBalance: number; connected: number; failed: number; notChecked: number };
  /** Switched on providers that are not connected: key rejected or no key stored. */
  problems: RechargeRow[];
  /** Kinds whose list could not be read. */
  unavailable: AiKind[];
}

/** The key that matches one provider across LLM, STT and TTS: the same company has the same name in each list, apart from case and spacing. */
export function providerKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

const NEED_RANK: Record<RechargeNeed, number> = { now: 0, low: 1, noBalance: 2, ok: 3 };

export function buildRecharge(input: {
  lists: Record<AiKind, readonly RechargeProvider[] | null>;
  pools: Record<AiKind, readonly RechargePoolRow[] | null>;
}): RechargeSummary {
  const rows: RechargeRow[] = [];
  const unavailable: AiKind[] = [];
  for (const kind of ["LLM", "STT", "TTS"] as AiKind[]) {
    const list = input.lists[kind];
    if (!list) {
      unavailable.push(kind);
      continue;
    }
    const pool = input.pools[kind];
    const givenBy = new Map((pool ?? []).map((p) => [p.provider_name, toNumber(p.given_total) ?? 0]));
    for (const p of list) {
      if (!p.is_active) continue;
      const balanceRaw = kind === "LLM" ? (p.token_limit ?? null) : toNumber(p.balance_value ?? null);
      const balance = balanceRaw !== null && balanceRaw > 0 ? balanceRaw : null;
      // A pool that was read but has no line for the provider means nothing is handed out. A pool that could not be read means we do not know.
      const given = pool ? (givenBy.get(p.display_name) ?? 0) : null;
      const left = balance !== null && given !== null ? Math.max(0, balance - given) : null;
      const givenPct = balance !== null && given !== null ? Math.min(100, pct(given, balance)) : null;
      const exhausted = kind === "LLM" && p.credit_available_status === "exhausted";
      let need: RechargeNeed = "ok";
      let reason: RechargeReason = null;
      if (exhausted) [need, reason] = ["now", "creditExhausted"];
      else if (balance === null) [need, reason] = ["noBalance", "noBalance"];
      else if (givenPct !== null && givenPct >= 100) [need, reason] = ["now", "fullyHandedOut"];
      else if (givenPct !== null && givenPct >= POOL_WARN_PCT) [need, reason] = ["low", "nearlyFull"];
      const connection: Connection = !p.has_credential
        ? "noKey"
        : kind !== "LLM"
          ? "keyStored"
          : p.key_status === "rejected"
            ? "failed"
            : p.key_status === "valid"
              ? "connected"
              : "notChecked";
      rows.push({
        kind,
        name: p.display_name,
        need,
        reason,
        connection,
        checkedAt: p.last_validated_at ?? null,
        credit: kind === "LLM" ? (p.credit_available_status ?? null) : null,
        creditCheckedAt: p.credit_status_checked_at ?? null,
        unit: kind === "LLM" ? "tokens" : (p.balance_unit ?? ""),
        balance,
        given,
        left,
        givenPct,
        paid: toNumber(p.amount_paid ?? null),
        currency: p.amount_currency ?? null,
        updatedAt: p.balance_updated_at ?? null,
      });
    }
  }
  rows.sort((a, b) => NEED_RANK[a.need] - NEED_RANK[b.need] || (b.givenPct ?? -1) - (a.givenPct ?? -1) || a.name.localeCompare(b.name));
  return {
    rows,
    counts: {
      now: rows.filter((r) => r.need === "now").length,
      low: rows.filter((r) => r.need === "low").length,
      noBalance: rows.filter((r) => r.need === "noBalance").length,
      connected: rows.filter((r) => r.connection === "connected").length,
      failed: rows.filter((r) => r.connection === "failed" || r.connection === "noKey").length,
      notChecked: rows.filter((r) => r.connection === "notChecked").length,
    },
    problems: rows.filter((r) => r.connection === "failed" || r.connection === "noKey"),
    unavailable,
  };
}
