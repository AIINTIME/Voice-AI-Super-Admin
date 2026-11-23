/** Monthly token limit for each LLM provider, scoped to one tenant. Infinity means pay as you go (no cap). */
export type TokenAllocations = Record<string, number>;
