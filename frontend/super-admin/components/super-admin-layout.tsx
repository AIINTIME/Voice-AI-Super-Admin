import { SuperAdminProvider } from "@/super-admin/components/context/super-admin-context";
import { SuperAdminFrame } from "@/super-admin/components/super-admin-frame";
import { SuperAdminSidebar } from "@/super-admin/components/super-admin-sidebar";

/** The Super Admin dashboard: the glass shell with its own sidebar and top bar (an admin picker instead of search).
 *  The provider holds the picked admin and every unsaved or saved edit, so they survive moving between pages.
 *  There is no login gate yet: add one here when sign-in exists. The route file app/super-admin/layout.tsx only renders this. */
export function SuperAdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <SuperAdminProvider>
      <div className="relative flex h-screen w-screen overflow-hidden font-sans">
        <div className="aurora" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>
        <SuperAdminSidebar />
        <SuperAdminFrame>{children}</SuperAdminFrame>
      </div>
    </SuperAdminProvider>
  );
}
