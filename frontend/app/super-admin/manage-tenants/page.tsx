import type { Metadata } from "next";
import { SuperAdminTenants } from "@/super-admin/pages/super-admin-tenants";

export const metadata: Metadata = { title: "Manage Tenants | Super Admin" };

/** Super Admin Manage Tenants: the list of tenants, the same as the admin picker in the top bar. Frontend design only, no backend calls. */
export default function SuperAdminManageTenantsPage() {
  return <SuperAdminTenants />;
}
