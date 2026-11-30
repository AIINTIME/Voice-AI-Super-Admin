// Frontend sample data for the Profile page. Not linked to any account or server: nothing here is read from or saved to the backend.
// [TO CONFIRM] with product: where the real profile, photo and password change will come from.

export interface SampleProfile {
  fullName: string;
  email: string;
  phone: string;
  role: string;
  timezone: string;
  language: string;
  /** Sample date text, shown as is. */
  passwordChangedOn: string;
  twoFactorOn: boolean;
}

export const SAMPLE_PROFILE: SampleProfile = {
  fullName: "Super Admin",
  email: "super.admin@example.com",
  phone: "+91 98765 43210",
  role: "Super Admin",
  timezone: "Asia/Kolkata (IST)",
  language: "English",
  passwordChangedOn: "24 Nov 2026, 11:05 AM",
  twoFactorOn: false,
};

export const TIMEZONES = ["Asia/Kolkata (IST)", "Asia/Dhaka (BST)", "Asia/Dubai (GST)", "UTC"];

export interface SampleSession {
  id: string;
  device: string;
  place: string;
  lastActive: string;
  current: boolean;
}

export const SAMPLE_SESSIONS: SampleSession[] = [
  { id: "s-1", device: "Chrome on Windows", place: "Kolkata, India", lastActive: "Active now", current: true },
  { id: "s-2", device: "Safari on iPhone", place: "Kolkata, India", lastActive: "Yesterday, 6:42 PM", current: false },
  { id: "s-3", device: "Edge on Windows", place: "Dubai, UAE", lastActive: "24 Nov 2026, 11:05 AM", current: false },
];

/** Photo rules shown on the page and checked in the browser. */
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp"];

/** The rules a new password must pass. The page checks each one as you type. */
export const PASSWORD_MIN_LENGTH = 8;

/** The Account Information and Organisation cards. Sample text, shown as is. [TO CONFIRM] the real organisation, plan and dates. */
export const SAMPLE_ACCOUNT = {
  organisation: "Hi & Hello",
  organisationName: "Hi & Hello Interaction OS",
  organisationId: "HH-1001",
  plan: "Enterprise",
  memberSince: "24 Nov 2023",
  lastSignIn: "Yesterday, 6:42 PM",
  status: "Active",
};

export const LANGUAGES = ["English", "Hindi", "Bengali", "Arabic"];

export interface SampleActivity {
  id: string;
  title: string;
  place: string;
  when: string;
  recent: boolean;
}

export const SAMPLE_ACTIVITY: SampleActivity[] = [
  { id: "a-1", title: "Signed in from Chrome (Windows)", place: "Kolkata, India", when: "Now", recent: true },
  { id: "a-2", title: "Updated profile details", place: "Kolkata, India", when: "Yesterday, 6:42 PM", recent: false },
  { id: "a-3", title: "Changed password", place: "Dubai, UAE", when: "24 Nov 2026, 11:05 AM", recent: false },
];
