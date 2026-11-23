import { vendorsOf } from "@/app/components/agent-studio/permissions";
import type { TokenAllocations } from "@/app/components/tokens/types";
import { LLM_MODELS } from "./agent-studio";

// Frontend sample limits and usage, not live provider balances or billing data.
export const TOKEN_PROVIDERS = vendorsOf(LLM_MODELS);
export const MAX_PROVIDER_TOKENS = 10_000_000;
// Amount one arrow click adds or removes. [TO CONFIRM] with product.
export const TOKEN_STEP = 50_000;

/** Allocation of a provider on pay as you go: no monthly cap. Held as Infinity in the in-memory session state.
 *  [TO CONFIRM] how the server stores it: JSON turns Infinity into null, so use an explicit flag or null when the API exists. */
export const UNLIMITED_TOKENS = Number.POSITIVE_INFINITY;
export const isUnlimited = (value: number) => !Number.isFinite(value);

export const DEFAULT_TOKEN_ALLOCATIONS: TokenAllocations = Object.fromEntries(
  TOKEN_PROVIDERS.map(({ name }) => [name, 1_000_000])
);

export const SAMPLE_TOKEN_ALLOCATIONS: Record<string, TokenAllocations> = {
  "adm-1": { OpenAI: 1_000_000, Google: 750_000, Anthropic: 500_000 },
  "adm-2": { OpenAI: 750_000, Google: 500_000, Anthropic: 250_000 },
  "adm-3": { OpenAI: 250_000, Google: 250_000, Anthropic: 250_000 },
  "adm-4": { OpenAI: 2_000_000, Google: 1_000_000, Anthropic: 1_000_000 },
};

export const SAMPLE_TOKEN_USAGE: Record<string, Record<string, number>> = {
  "adm-1": { OpenAI: 320_000, Google: 187_500, Anthropic: 125_000 },
  "adm-2": { OpenAI: 210_000, Google: 95_000, Anthropic: 42_000 },
  "adm-3": { OpenAI: 45_000, Google: 30_000, Anthropic: 18_000 },
  "adm-4": { OpenAI: 780_000, Google: 420_000, Anthropic: 225_000 },
};
