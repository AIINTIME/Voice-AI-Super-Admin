/** A phone number linked to an admin's account. Sample data only. The Super Admin UI never shows the full number: it goes
 *  through maskNumber(), which keeps the country flag and code and hides the rest. */
export interface LinkedNumber {
  id: string;
  /** Full number in international format, for example "+919000000001". Never render this directly. */
  number: string;
  /** Only active numbers are listed to the Super Admin. */
  status: "active" | "inactive";
}
