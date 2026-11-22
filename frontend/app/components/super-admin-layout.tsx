import { SuperAdminProvider } from "@/app/components/context/super-admin-context";
import { SuperAdminFrame } from "@/app/components/super-admin-frame";
import { SuperAdminSidebar } from "@/app/components/super-admin-sidebar";

/** The Super Admin dashboard: the glass shell with its own sidebar and top bar (an admin picker instead of search).
 *  The provider holds the picked admin and every unsaved or saved edit, so they survive moving between pages.
 *  There is no login gate yet: add one here when sign-in exists. app/common/layout.tsx mounts this shared shell once. */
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
