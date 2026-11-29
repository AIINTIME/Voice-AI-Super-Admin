/**
 * The account balance of an STT or TTS provider, as the Super Admin types it: credits or minutes, how many, what was paid and in which
 * currency. Pure rules, shared by Settings > STT and Settings > TTS. Nothing is checked with the provider and nothing is deducted: it is a
 * note of what was added to the account, with the date it was last saved.
 *
 * The form always needs all four fields. The backend checks again (it also accepts a save without them for a provider that already has a
 * balance, but this form always sends what it shows).
 */

export type BalanceUnit = "credits" | "minutes";
export const BALANCE_CURRENCIES = ["USD", "INR", "AED", "BDT"] as const;
export type BalanceCurrency = (typeof BALANCE_CURRENCIES)[number];

export const BALANCE_UNITS: { value: BalanceUnit; id: string; label: string }[] = [
  { value: "credits", id: "superAdmin.balance.credits", label: "Credits" },
  { value: "minutes", id: "superAdmin.balance.minutes", label: "Minutes" },
];

interface Text {
  id: string;
  text: string;
}

/** The balance fields a provider reply carries. All five are null for a provider saved before balances existed. */
export interface ProviderBalance {
  balance_unit: string | null;
  /** A decimal as text, for example "5000.00", so no digit is lost. */
  balance_value: string | null;
  amount_paid: string | null;
  amount_currency: string | null;
  balance_updated_at: string | null;
}

/** What goes in the save request. The shape of BalanceInput in stt-api.ts and tts-api.ts. */
export interface BalanceBody {
  unit: BalanceUnit;
  value: string;
  amount_paid: string;
  currency: BalanceCurrency;
}

/** What the form shows: the choice and the typed text. An empty unit or currency means nothing is picked yet. */
export interface BalanceDraft {
  unit: BalanceUnit | "";
  value: string;
  paid: string;
  currency: BalanceCurrency | "";
}

/** Digits, then at most two decimals, at most 12 digits before the dot (the backend limit is 1,000,000,000,000). */
export const NUMBER_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;

export const blankBalance = (): BalanceDraft => ({ unit: "", value: "", paid: "", currency: "" });

const isUnit = (v: string | null | undefined): v is BalanceUnit => v === "credits" || v === "minutes";
const isCurrency = (v: string | null | undefined): v is BalanceCurrency => (BALANCE_CURRENCIES as readonly string[]).includes(v ?? "");

/** The form's starting point: what the provider holds, or an empty draft when it has no balance yet. */
export function balanceDraftOf(p: Partial<ProviderBalance> | null | undefined): BalanceDraft {
  if (!p || !isUnit(p.balance_unit) || !isCurrency(p.amount_currency) || p.balance_value == null || p.amount_paid == null) return blankBalance();
  return { unit: p.balance_unit, value: p.balance_value, paid: p.amount_paid, currency: p.amount_currency };
}

/** The first thing wrong with the balance, or null. */
export function balanceProblem(d: BalanceDraft): Text | null {
  if (!d.unit) return { id: "superAdmin.balance.needUnit", text: "Choose Credits or Minutes for the account balance." };
  const value = d.value.trim();
  if (!value) return { id: "superAdmin.balance.needValue", text: "Enter how many credits or minutes the account has." };
  if (!NUMBER_PATTERN.test(value)) return { id: "superAdmin.balance.badValue", text: "The credits or minutes use digits and a dot, with at most 2 decimals." };
  const paid = d.paid.trim();
  if (!paid) return { id: "superAdmin.balance.needPaid", text: "Enter the amount paid." };
  if (!NUMBER_PATTERN.test(paid)) return { id: "superAdmin.balance.badPaid", text: "The amount paid uses digits and a dot, with at most 2 decimals." };
  if (!d.currency) return { id: "superAdmin.balance.needCurrency", text: "Choose the currency of the amount paid." };
  return null;
}

/** The request body for a complete draft, or null when something is missing. */
export function balanceBodyOf(d: BalanceDraft): BalanceBody | null {
  if (balanceProblem(d)) return null;
  return { unit: d.unit as BalanceUnit, value: d.value.trim(), amount_paid: d.paid.trim(), currency: d.currency as BalanceCurrency };
}

const asCents = (text: string): number => Math.round(Number(text) * 100);

/** Does the draft differ from what the provider holds? Used to tell the Super Admin a balance change waits for Save. */
export function balanceChanged(p: Partial<ProviderBalance> | null | undefined, d: BalanceDraft): boolean {
  const stored = balanceDraftOf(p);
  if (!stored.unit) return d.unit !== "" || d.value.trim() !== "" || d.paid.trim() !== "" || d.currency !== "";
  return (
    stored.unit !== d.unit ||
    stored.currency !== d.currency ||
    asCents(stored.value) !== asCents(d.value.trim() || "NaN") ||
    asCents(stored.paid) !== asCents(d.paid.trim() || "NaN")
  );
}
