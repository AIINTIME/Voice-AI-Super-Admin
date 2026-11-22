import type { LinkedNumber } from "@/super-admin/components/linked-numbers/types";

/** The phone numbers linked to each admin's account, by admin id (ids are in ./admins.ts). Manage Tenants shows them in a tenant's profile.
 *  Made-up numbers. The Super Admin sees them masked: country flag and code, then "xxxxxx". Never the full number. */
export const LINKED_NUMBERS: Record<string, LinkedNumber[]> = {
  "adm-1": [
    { id: "n-1a", number: "+919000000001", status: "active" },
    { id: "n-1b", number: "+14155550101", status: "active" },
    { id: "n-1c", number: "+919000000002", status: "inactive" },
  ],
  "adm-2": [
    { id: "n-2a", number: "+919000000003", status: "active" },
    { id: "n-2b", number: "+971500000001", status: "active" },
  ],
  "adm-3": [{ id: "n-3a", number: "+8801700000001", status: "active" }],
  "adm-4": [
    { id: "n-4a", number: "+442071230001", status: "active" },
    { id: "n-4b", number: "+6561230001", status: "active" },
    { id: "n-4c", number: "+919000000004", status: "active" },
  ],
  "adm-5": [],
};
