/**
 * The "Token limit" field of the Add and Edit LLM form, as plain functions with no React and no imports, so a test can run them under Node.
 *
 * The limit is ONE whole number of tokens for the provider, shared by all its models and by all tenants together. It is typed by hand
 * (commas and spaces are fine). A new provider needs it. An existing one may leave it as it is.
 */

export type TokenLimitProblem = "empty" | "format" | "big";

export type TokenLimitParse = { ok: true; value: number } | { ok: false; problem: TokenLimitProblem };

/** Reads what was typed: digits only. Commas and spaces are ignored. A dot is not accepted (it would be a decimal). */
export function parseTokenLimit(text: string): TokenLimitParse {
  const cleaned = text.replace(/[\s,]/g, "");
  if (cleaned === "") return { ok: false, problem: "empty" };
  if (!/^\d+$/.test(cleaned)) return { ok: false, problem: "format" };
  const value = Number(cleaned);
  // The screen handles whole numbers up to 2^53. The database allows far more.
  if (!Number.isSafeInteger(value)) return { ok: false, problem: "big" };
  return { ok: true, value };
}

/** The text box content for a saved limit: the plain number, or empty when none is set. */
export const limitText = (limit: number | null | undefined): string => (limit === null || limit === undefined ? "" : String(limit));

/**
 * What is wrong with the typed limit, or null. `required` is true when adding a provider. An empty box on an edit is fine: the limit stays as it is.
 */
export function tokenLimitProblem(text: string, required: boolean): TokenLimitProblem | null {
  const parsed = parseTokenLimit(text);
  if (parsed.ok) return null;
  if (parsed.problem === "empty") return required ? "empty" : null;
  return parsed.problem;
}

/** The number to send when ADDING a provider, or undefined when the box is empty. */
export function tokenLimitForNew(text: string): number | undefined {
  const parsed = parseTokenLimit(text);
  return parsed.ok ? parsed.value : undefined;
}

/** The number to send when EDITING, or undefined when nothing changed (empty box, or the same number as saved). */
export function tokenLimitForEdit(text: string, saved: number | null): number | undefined {
  const parsed = parseTokenLimit(text);
  if (!parsed.ok || parsed.value === saved) return undefined;
  return parsed.value;
}

/** The number shown with thousands marks, for a hint such as "Saved: 10,000,000 tokens". */
export const formatLimit = (value: number, locale = "en-IN"): string => value.toLocaleString(locale);
