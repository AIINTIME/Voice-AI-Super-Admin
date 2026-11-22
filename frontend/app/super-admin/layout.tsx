import { SuperAdminLayout } from "@/super-admin/components/super-admin-layout";

/** Route file only: Next.js needs it here. The Super Admin shell lives in "super-admin/components/super-admin-layout.tsx". */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <SuperAdminLayout>{children}</SuperAdminLayout>;
}
