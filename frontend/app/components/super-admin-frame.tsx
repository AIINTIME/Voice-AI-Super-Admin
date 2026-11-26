"use client";

import type { ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Building2, ChevronRight, House, Search, type LucideIcon } from "lucide-react";
import { AccountMenu } from "@/app/components/layout/account-menu";
import { LanguageMenu } from "@/app/components/layout/language-menu";
import { NotificationMenu } from "@/app/components/layout/notification-menu";
import { cn } from "@/app/common/lib/utils";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { FOUNDER_CLIENT_PORTFOLIO_PATH, FOUNDER_OVERVIEW_PATH, FOUNDER_PATHS, FOUNDER_PRODUCT_STRATEGY_PATH, FOUNDER_REVENUE_PATH, FOUNDER_RISKS_PATH, FOUNDER_UNIT_ECONOMICS_PATH, getSuperAdminPathname, SUPER_ADMIN_MANAGE_TENANTS_PATH, SUPER_ADMIN_PATH } from "@/app/common/lib/routes";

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

export const FOUNDER_CRUMBS: Record<string, string> = {
  [FOUNDER_OVERVIEW_PATH]: "Founder Overview",
  [FOUNDER_REVENUE_PATH]: "Revenue & Usage",
  [FOUNDER_UNIT_ECONOMICS_PATH]: "Unit Economics & Targets",
  [FOUNDER_CLIENT_PORTFOLIO_PATH]: "Client Portfolio",
  [FOUNDER_PRODUCT_STRATEGY_PATH]: "Product & Strategy",
  [FOUNDER_RISKS_PATH]: "Risks & Watchlist",
};

/** Pages with a deeper trail than Founders > page. */
export const FOUNDER_EXTRA_CRUMB: Record<string, string> = { [FOUNDER_CLIENT_PORTFOLIO_PATH]: "Tenant Portfolio" };

export function FounderBreadcrumb({ current, extra, home = true }: { current: string; extra?: string; /** Show the home icon before "Founders". */ home?: boolean }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-2.5 pl-2 text-[14px] text-ink-muted">
      {home && <House size={17} strokeWidth={1.9} aria-hidden="true" />}
      <span>Founders</span>
      <ChevronRight size={14} aria-hidden="true" />
      {extra ? (
        <>
          <span className="text-[#1E9E5A]">{current}</span>
          <ChevronRight size={14} aria-hidden="true" />
          <span aria-current="page" className="font-semibold text-ink">{extra}</span>
        </>
      ) : (
        <span aria-current="page" className="font-semibold text-ink">{current}</span>
      )}
    </nav>
  );
}

/** The full-width search box in the top bar. Sample only: it does not search anything yet. */
function TopSearch({ className }: { className?: string }) {
  const t = useT();
  return (
    <label className={cn("glass-pill flex h-[46px] min-w-0 items-center gap-3 rounded-full px-4 text-ink-muted focus-within:ring-2 focus-within:ring-[#1E9E5A]/40", className ?? "flex-1")}>
      <Search size={18} strokeWidth={2} aria-hidden="true" className="shrink-0" />
      <input type="search" aria-label={t("founder.search", "Search")} placeholder={t("founder.search.placeholder", "Search tenants, agents, calls")} className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-muted" />
    </label>
  );
}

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
      ) : pathname === FOUNDER_CLIENT_PORTFOLIO_PATH ? (
        // The trail for this page sits inside the page header; the top bar holds a full-width search.
        <TopSearch />
      ) : FOUNDER_PATHS.includes(pathname) ? (
        <FounderBreadcrumb current={t(`founder.crumb.${pathname}`, FOUNDER_CRUMBS[pathname])} extra={FOUNDER_EXTRA_CRUMB[pathname]} />
      ) : heading ? (
        <>
          <PageHeading icon={heading.icon} title={t(heading.titleKey, heading.title)} subtitle={t(heading.subtitleKey, heading.subtitle)} />
          <TopSearch className="w-[340px] max-w-[40%] shrink" />
        </>
      ) : (
        // The tenant picker sits in the page header (TopBar center); the top bar holds the search.
        <TopSearch />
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
    <main data-modal-area className="relative z-10 flex min-h-screen min-w-0 flex-1 flex-col p-3 pl-3.5">
      <SuperAdminTopBar />
      <div className="glass-shell relative flex flex-1 flex-col">{children}</div>
    </main>
  );
}
