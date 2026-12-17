/**
 * Sample data for Tenant Telephony. No backend yet: the carrier totals, the numbers and the per-tenant limits below are made up.
 *
 * The rule the screen shows is the real one, so the later backend can copy it: each carrier has a total of concurrent calls (later
 * read from sa_telephony_providers.concurrent_calls) and the amounts given to all tenants never add up to more than that total.
 * Everything here is a pure function with no imports, so the test can run it.
 */

export interface MockCarrier {
  key: string;
  name: string;
  /** The carrier's total of concurrent calls, shared by every tenant. */
  pool: number;
}

export const MOCK_CARRIERS: MockCarrier[] = [
  { key: "twilio", name: "Twilio", pool: 20 },
  { key: "vobiz", name: "Vobiz", pool: 10 },
  { key: "avoxi", name: "AVOXI", pool: 6 },
  { key: "telnyx", name: "Telnyx", pool: 15 },
];

/** Calls already given to tenants that are not in the list (other accounts), so the pool is never empty on a fresh screen. */
export const MOCK_BACKGROUND_GIVEN: Record<string, number> = { twilio: 2, vobiz: 1, avoxi: 0, telnyx: 2 };

/** What a tenant would like by default, before the pool is checked. Varies a little with the tenant id. */
const BASE_WISH: Record<string, number> = { twilio: 5, vobiz: 3, avoxi: 2, telnyx: 4 };

export type Allocation = Record<string, number>;
export type Allocations = Record<string, Allocation>;

function hashOf(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

/** Calls given to the tenants in `allocations`, plus the ones given outside the list. */
export function givenTotal(carrierKey: string, allocations: Allocations): number {
  let sum = MOCK_BACKGROUND_GIVEN[carrierKey] ?? 0;
  for (const tenantId of Object.keys(allocations)) sum += allocations[tenantId][carrierKey] ?? 0;
  return sum;
}

/** Calls given to everyone except this tenant. */
export function givenToOthers(carrierKey: string, tenantId: string, allocations: Allocations): number {
  return givenTotal(carrierKey, allocations) - (allocations[tenantId]?.[carrierKey] ?? 0);
}

/** The most this tenant can be given on this carrier: the pool minus what everyone else has. Never below 0. */
export function maxFor(carrier: MockCarrier, tenantId: string, allocations: Allocations): number {
  return Math.max(0, carrier.pool - givenToOthers(carrier.key, tenantId, allocations));
}

/** Calls left in the pool, if this tenant holds `value`. */
export function freeAfter(carrier: MockCarrier, tenantId: string, allocations: Allocations, value: number): number {
  return carrier.pool - givenToOthers(carrier.key, tenantId, allocations) - value;
}

/** Why a typed value is not allowed, or null when it is. 0 is allowed: the tenant gets no calls on that carrier. */
export function problemWith(carrier: MockCarrier, tenantId: string, allocations: Allocations, text: string): "empty" | "whole" | "pool" | null {
  const typed = text.trim();
  if (typed === "") return "empty";
  if (!/^\d+$/.test(typed)) return "whole";
  return Number(typed) > maxFor(carrier, tenantId, allocations) ? "pool" : null;
}

/** First amounts for the real tenants, handed out in list order. Each one is capped by what is left, so the pool always holds. */
export function seedAllocations(tenantIds: string[]): Allocations {
  const allocations: Allocations = {};
  for (const id of tenantIds) {
    const row: Allocation = {};
    for (const carrier of MOCK_CARRIERS) {
      const wish = BASE_WISH[carrier.key] + (hashOf(id + carrier.key) % 3) - 1;
      const left = Math.max(0, carrier.pool - givenTotal(carrier.key, allocations));
      row[carrier.key] = Math.max(0, Math.min(wish, left));
    }
    allocations[id] = row;
  }
  return allocations;
}

const NUMBER_BANK: Record<string, string[]> = {
  twilio: ["+91 98765 43210", "+91 98765 43211", "+91 98765 43212", "+91 22 4000 1101"],
  vobiz: ["+91 80 4567 8900", "+91 80 4567 8901"],
  avoxi: ["+971 4 555 0101", "+971 4 555 0102"],
  telnyx: ["+1 415 555 0142", "+1 415 555 0143", "+1 415 555 0144"],
};

/** The numbers a tenant holds on a carrier. A tenant can have several, or none ("No numbers yet" on the screen). */
export function numbersFor(carrierKey: string, tenantId: string): string[] {
  const bank = NUMBER_BANK[carrierKey] ?? [];
  const count = hashOf(tenantId + carrierKey + "n") % (bank.length + 1);
  return bank.slice(0, count);
}
