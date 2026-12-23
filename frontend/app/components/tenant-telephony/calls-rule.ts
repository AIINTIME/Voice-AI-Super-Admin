/**
 * The rule for the Allowed concurrent calls box, as pure functions (no imports, so the test can run them). The server holds the same
 * rule (backend/app/modules/tenant_telephony/service.py) and has the last word: this only gives the answer before Done is pressed.
 *
 * A tenant can be given a whole number from 0 up to the carrier's total minus what the other tenants hold. 0 means no calls.
 */

export type CallsProblem = "empty" | "whole" | "pool";

/** Why a typed value is not allowed, or null when it is. `max` is the most this tenant can be given on the carrier. */
export function problemWith(text: string, max: number): CallsProblem | null {
  const typed = text.trim();
  if (typed === "") return "empty";
  if (!/^\d+$/.test(typed)) return "whole";
  return Number(typed) > max ? "pool" : null;
}

/** Calls left in the carrier's pool if this tenant holds `value`. */
export function freeAfter(pool: number, givenToOthers: number, value: number): number {
  return pool - givenToOthers - value;
}
