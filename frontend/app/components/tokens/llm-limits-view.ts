/**
 * The rules of the Tokens page, LLMs tab, as plain functions with no React and no app imports (only types), so a test can run them under Node.
 *
 * The Super Admin gives a tenant tokens PER PROVIDER: one number for the whole provider, shared by the models the tenant has from it. The
 * screen keeps a draft (provider id -> number). Nothing is saved until Save, and only the providers whose number changed are sent.
 */
import type { LlmProviderLimit } from "@/app/components/agent-studio/llm-api";

/** The saved numbers as a map: provider id to the tenant's token total. */
export const limitsMap = (providers: Pick<LlmProviderLimit, "provider_id" | "token_limit">[]): Record<string, number> =>
  Object.fromEntries(providers.map((p) => [p.provider_id, p.token_limit]));

/** The providers whose draft differs from what is saved, with the new number. A provider that is not saved (not given to the tenant) is never sent. */
export function changedLimits(saved: Record<string, number>, draft: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of Object.keys(saved)) {
    const next = draft[id];
    if (next !== undefined && next !== saved[id]) out[id] = next;
  }
  return out;
}

export const limitsDirty = (saved: Record<string, number>, draft: Record<string, number>): boolean => Object.keys(changedLimits(saved, draft)).length > 0;

/** The tenant's total across providers, from the draft. */
export const totalLimit = (draft: Record<string, number>, providerIds: string[]): number => providerIds.reduce((sum, id) => sum + (draft[id] ?? 0), 0);

/** How many providers have a number above zero. */
export const providersWithLimit = (draft: Record<string, number>, providerIds: string[]): number => providerIds.filter((id) => (draft[id] ?? 0) > 0).length;

/** A number the box may hold: a whole number, 0 or more. The most it takes is set per provider (maxFor): what is left of the provider's limit. */
export const validLimit = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;

/**
 * The most this tenant's box accepts: what the tenant already holds plus what is left of the provider's token limit (so what the other tenants
 * hold is respected). Zero while the provider has no token limit in Settings: nothing can be given.
 */
export function maxFor(p: Pick<LlmProviderLimit, "token_limit" | "account_limit" | "left">): number {
  if (p.account_limit == null || p.left == null) return 0;
  return Math.max(0, p.token_limit + p.left);
}

/** The amount one arrow moves: a hundredth of the box's size, in round steps, and 1 for a small box. */
export function stepFor(max: number): number {
  if (!Number.isFinite(max) || max < 1000) return 1;
  return 10 ** (Math.floor(Math.log10(max)) - 2);
}

/** The note under a provider: its limit, what is given, what is left. Without a limit in Settings it says so. */
export function poolNote(p: Pick<LlmProviderLimit, "account_limit" | "given_total" | "left">, format: (n: number) => string): string {
  if (p.account_limit == null || p.left == null) return "";
  return `${format(p.account_limit)} tokens in the account · ${format(p.given_total)} given · ${format(p.left)} left`;
}
