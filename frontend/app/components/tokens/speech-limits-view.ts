/**
 * The rules of the Tokens page, STT and TTS tabs, as plain functions with no React and no imports, so a test can run them under Node.
 *
 * A tenant is given an amount PER PROVIDER, in the provider's own unit (credits or minutes, set in Settings). The provider's balance in
 * Settings is a fixed pool: all tenants together cannot hold more. The screen keeps a draft (provider id -> amount) and nothing is saved until
 * Save; only the providers whose amount changed are sent. The server checks the pool again, strictly.
 */

/** The fields of a tenant's provider (from /stt-providers or /tts-providers) these rules read. Amounts are decimals as text. */
export interface LimitProvider {
  provider_id: string;
  provider_name: string;
  enabled: boolean;
  balance_unit: string | null;
  balance_value: string;
  account_unit: string | null;
  account_value: string | null;
  given_total: string;
  left: string | null;
}

const toNumber = (text: string | null | undefined): number => (text == null ? 0 : Number(text));

/** The saved amounts as a map: provider id to the tenant's amount. */
export const limitsMap = (providers: Pick<LimitProvider, "provider_id" | "balance_value">[]): Record<string, number> =>
  Object.fromEntries(providers.map((p) => [p.provider_id, toNumber(p.balance_value)]));

/** The providers whose draft differs from what is saved, with the new amount as text (what the request carries). A provider that is not saved
 *  for the tenant is never sent. */
export function changedLimits(saved: Record<string, number>, draft: Record<string, number>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const id of Object.keys(saved)) {
    const next = draft[id];
    if (next !== undefined && next !== saved[id]) out[id] = String(next);
  }
  return out;
}

export const limitsDirty = (saved: Record<string, number>, draft: Record<string, number>): boolean => Object.keys(changedLimits(saved, draft)).length > 0;

/**
 * The most this tenant's box accepts: what it already holds plus what is left of the account (so what the other tenants hold is respected).
 * Zero when the provider has no balance in Settings yet: nothing can be given.
 */
export function maxFor(p: Pick<LimitProvider, "balance_value" | "account_value" | "left">): number {
  if (p.account_value == null || p.left == null) return 0;
  return Math.max(0, Math.floor(toNumber(p.balance_value) + toNumber(p.left)));
}

/** The amount one arrow moves: coarser for a big pool. */
export function stepFor(max: number): number {
  if (max >= 100_000) return 1000;
  if (max >= 10_000) return 100;
  if (max >= 1_000) return 10;
  return 1;
}

/** The note under a provider: its account, what is given, what is left. Without a balance in Settings it says so. */
export function poolNote(p: Pick<LimitProvider, "account_unit" | "account_value" | "given_total" | "left">, format: (n: number) => string): string {
  if (p.account_unit == null || p.account_value == null) return "";
  return `${format(toNumber(p.account_value))} ${p.account_unit} in the account · ${format(toNumber(p.given_total))} given · ${format(toNumber(p.left))} left`;
}

/** The tenant's total per unit, from the draft. Minutes and credits cannot be added together, so each has its own total. */
export function totalsByUnit(providers: Pick<LimitProvider, "provider_id" | "balance_unit" | "account_unit">[], draft: Record<string, number>): { minutes: number; credits: number } {
  const out = { minutes: 0, credits: 0 };
  for (const p of providers) {
    const unit = p.account_unit ?? p.balance_unit;
    if (unit === "minutes" || unit === "credits") out[unit] += draft[p.provider_id] ?? 0;
  }
  return out;
}

/** How many providers have an amount above zero. */
export const providersWithAmount = (providers: Pick<LimitProvider, "provider_id">[], draft: Record<string, number>): number =>
  providers.filter((p) => (draft[p.provider_id] ?? 0) > 0).length;
