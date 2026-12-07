/** The profile as GET /api/profile returns it (table sa_profile). */
export interface SaProfile {
  full_name: string;
  email: string;
  phone_number: string;
  role: string;
  org_name: string;
  org_id: string;
  /** A date, YYYY-MM-DD. Null until the first save creates the row. */
  account_created_on: string | null;
}

/** Sent after sign in and after Edit Details is saved. Anything showing the profile listens and fetches it again from the backend. */
export const PROFILE_REFRESH_EVENT = "sa-profile-updated";

export function requestProfileRefresh(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(PROFILE_REFRESH_EVENT));
}
