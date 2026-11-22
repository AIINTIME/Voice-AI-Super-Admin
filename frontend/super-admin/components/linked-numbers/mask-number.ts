import { dialInfoFor, flagForIso } from "@/super-admin/lib/dial-codes";

/** What the Super Admin may see of a phone number: the country flag and the country code. Nothing else. */
export interface MaskedNumber {
  /** Flag emoji, or null when the country is not recognised. */
  flag: string | null;
  /** Country name for screen readers, or null when the country is not recognised. */
  country: string | null;
  /** Country code with its plus sign (for example "+91"), or null when the country is not recognised. */
  dialCode: string | null;
  /** The text to show: "+91 xxxxxx". */
  text: string;
}

/** Fixed mask. Always six characters, so it also hides how long the real number is. */
export const NUMBER_MASK = "xxxxxx";

/**
 * Masks a phone number for the Super Admin: country flag and country code, then "xxxxxx". The digits after the country
 * code are never returned, so a caller cannot show them by mistake. A number whose country is not recognised shows only
 * the mask.
 *
 * Frontend design only. When the backend exists, mask on the server too, so the full number never reaches this browser.
 */
export function maskNumber(number: string): MaskedNumber {
  const info = dialInfoFor(number);
  if (!info) return { flag: null, country: null, dialCode: null, text: NUMBER_MASK };

  let country: string | null = null;
  try {
    country = new Intl.DisplayNames(["en"], { type: "region" }).of(info.iso) ?? null;
  } catch {
    country = null;
  }
  const dialCode = `+${info.dialCode}`;
  return { flag: flagForIso(info.iso), country, dialCode, text: `${dialCode} ${NUMBER_MASK}` };
}
