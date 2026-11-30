// Frontend sample usage for the "Used this month" and "Available" cards of the Tokens page (LLMs, STT and TTS tabs).
// Not live data: the backend keeps no usage yet, so these numbers are made up. They only follow the tenant's allocation so the cards look
// coherent, and they never touch what is saved. [TO CONFIRM] with product: where real usage will come from (the SaaS application).

/** A steady number from 0 to 1 for a text, so the same tenant and provider always show the same sample. */
function steady(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 1000) / 1000;
}

/** Sample amount used this month by one tenant on one provider: between about 15% and 65% of what was given. Zero when nothing was given. */
export function sampleUsed(tenantId: string, providerId: string, given: number): number {
  if (!Number.isFinite(given) || given <= 0) return 0;
  const share = 0.15 + steady(`${tenantId}:${providerId}`) * 0.5;
  return Math.min(given, Math.round(given * share));
}
