"use client";

import type { ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Building2, type LucideIcon } from "lucide-react";
import { AccountMenu } from "@/app/components/layout/account-menu";
import { LanguageMenu } from "@/app/components/layout/language-menu";
import { NotificationMenu } from "@/app/components/layout/notification-menu";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { getSuperAdminPathname, SUPER_ADMIN_MANAGE_TENANTS_PATH, SUPER_ADMIN_PATH } from "@/app/common/lib/routes";
import { AdminSwitcher } from "@/app/components/admin-switcher";

/** Pages that show their own heading (icon, title and a one-line description) on the left of the top bar, in place of the
 *  admin picker. Manage Tenants lists every tenant, so there is no single admin in focus. */
const PAGE_HEADINGS: Record<string, { icon: LucideIcon; titleKey: string; title: string; subtitleKey: string; subtitle: string }> = {
  [SUPER_ADMIN_MANAGE_TENANTS_PATH]: {
    icon: Building2,
    titleKey: "superAdmin.tenants.title",
    title: "Manage Tenants",
    subtitleKey: "superAdmin.tenants.subtitle",
    subtitle: "Every tenant on the platform. Set its status, view its profile, or create a new tenant.",
  },
};

function PageHeading({ icon: Icon, title, subtitle }: { icon: LucideIcon; title: string; subtitle: string }) {
  return (
    // The same size as the admin picker bar it stands in for (it fills the space up to the language pill, 52px high, 16px
    // corners), in the language selector's glass. One line: on a narrow screen the description is cut, the title is not.
    <div className="glass-pill flex min-h-[52px] min-w-0 flex-1 items-center gap-3 rounded-2xl py-1.5 pl-4 pr-3">
      <Icon size={24} strokeWidth={2} className="shrink-0 text-accent-violet-500" aria-hidden="true" />
      <h1 className="shrink-0 whitespace-nowrap font-display text-[17px] font-bold tracking-[-0.01em] text-ink">{title}</h1>
      <span className="h-5 w-px shrink-0 bg-ink/15" aria-hidden="true" />
      <p title={subtitle} className="min-w-0 truncate text-[13.5px] text-ink-muted">
        {subtitle}
      </p>
    </div>
  );
}

/** The Super Admin top bar: on the left the admin picker (instead of the admin dashboard's search box), or the page's own
 *  heading where PAGE_HEADINGS has one, then language, notifications and the account menu. The left side is empty on the
 *  Super Admin's own Dashboard, which has no admin in focus. */
function SuperAdminTopBar() {
  const pathname = getSuperAdminPathname(usePathname(), useSearchParams().get("view"));
  const t = useT();
  const heading = PAGE_HEADINGS[pathname];
  return (
    <div className="flex min-h-[62px] shrink-0 items-center justify-between gap-3 pb-2.5 pr-0.5">
      {pathname === SUPER_ADMIN_PATH ? (
        <span />
      ) : heading ? (
        <PageHeading icon={heading.icon} title={t(heading.titleKey, heading.title)} subtitle={t(heading.subtitleKey, heading.subtitle)} />
      ) : (
        <AdminSwitcher />
      )}
      <div className="flex shrink-0 items-center gap-2.5">
        <LanguageMenu />
        <NotificationMenu />
        <span className="hidden h-7 w-px bg-accent-violet-500/20 lg:block" aria-hidden="true" />
        <AccountMenu />
      </div>
    </div>
  );
}

/** The area right of the Super Admin sidebar: its top bar, then the rounded glass content shell (same shell as AppFrame). Dialogs centre on it (data-modal-area). */
export function SuperAdminFrame({ children }: { children: ReactNode }) {
  return (
    <main data-modal-area className="relative z-10 flex h-screen min-w-0 flex-1 flex-col p-3 pl-3.5">
      <SuperAdminTopBar />
      <div className="glass-shell relative flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
    </main>
  );
}
