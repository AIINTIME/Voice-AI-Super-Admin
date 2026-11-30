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

/** The most the box accepts and the amount one arrow moves. These are screen limits only; the database allows far more. */
export const MAX_LLM_TOKENS = 10_000_000;
export const LLM_TOKEN_STEP = 50_000;

/** A number the box may hold: a whole number from 0 to the maximum. */
export const validLimit = (value: number): boolean => Number.isSafeInteger(value) && value >= 0 && value <= MAX_LLM_TOKENS;
