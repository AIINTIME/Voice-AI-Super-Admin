"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronRight, ChevronsRight, House, Search } from "lucide-react";
import { AccountMenu } from "@/app/components/layout/account-menu";
import { RightDock } from "@/app/components/dashboard/right-dock";
import { LanguageMenu } from "@/app/components/layout/language-menu";
import { NotificationMenu } from "@/app/components/layout/notification-menu";
import { toggleMobileNav, useMobileNavOpen } from "@/app/components/layout/mobile-nav";
import { DRAWER_QUERY, useMediaQuery } from "@/app/common/lib/use-media-query";
import { cn } from "@/app/common/lib/utils";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { FOUNDER_CLIENT_PORTFOLIO_PATH, FOUNDER_OVERVIEW_PATH, FOUNDER_PATHS, FOUNDER_PRODUCT_STRATEGY_PATH, FOUNDER_REVENUE_PATH, FOUNDER_RISKS_PATH, FOUNDER_UNIT_ECONOMICS_PATH, getSuperAdminPathname, SUPER_ADMIN_PATH } from "@/app/common/lib/routes";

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
    <nav aria-label="Breadcrumb" className={cn("flex min-w-0 flex-1 items-center gap-x-2.5 gap-y-1 pl-2 text-[14px] text-ink-muted max-sm:gap-x-1.5 max-sm:pl-1 max-sm:text-[13px]", home ? "max-sm:flex-nowrap" : "flex-wrap")}>
      {/* In the top bar on a phone the trail stays on one row: the last name shortens with an ellipsis, and under 420px the home icon stands in for "Founders". */}
      {home && <House size={17} strokeWidth={1.9} aria-hidden="true" className="shrink-0" />}
      <span className={cn(home && "max-xs:hidden", "max-sm:shrink-0")}>Founders</span>
      <ChevronRight size={14} aria-hidden="true" className="shrink-0" />
      {extra ? (
        <>
          <span className="text-[#1E9E5A]">{current}</span>
          <ChevronRight size={14} aria-hidden="true" className="shrink-0" />
          <span aria-current="page" className="font-semibold text-ink">{extra}</span>
        </>
      ) : (
        <span aria-current="page" title={current} className="min-w-0 font-semibold text-ink max-sm:truncate">{current}</span>
      )}
    </nav>
  );
}

/** The full-width search box in the top bar. Sample only: it does not search anything yet. */
function TopSearch({ className }: { className?: string }) {
  const t = useT();
  // On a phone the box shares its row with the menu button and three controls, so the hint shortens to one word.
  const phone = useMediaQuery("(max-width: 479.98px)");
  return (
    <label className={cn("glass-pill flex h-10 min-w-0 items-center gap-2.5 rounded-full px-3.5 text-ink-muted focus-within:ring-2 focus-within:ring-[#1E9E5A]/40 sm:h-[46px] sm:gap-3 sm:px-4", className ?? "flex-1")}>
      <Search size={18} strokeWidth={2} aria-hidden="true" className="shrink-0" />
      <input type="search" aria-label={t("founder.search", "Search")} placeholder={phone ? t("founder.search", "Search") : t("founder.search.placeholder", "Search tenants, agents, calls")} className="min-w-0 flex-1 text-ellipsis bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-muted" />
    </label>
  );
}

/** The Super Admin top bar: on the left the admin picker (instead of the admin dashboard's search box), or the page's own
 *  heading where PAGE_HEADINGS has one, then language, notifications and the account menu. The Dashboard has no admin in
 *  focus, so its left side is the search box. */
function SuperAdminTopBar() {
  const pathname = getSuperAdminPathname(usePathname(), useSearchParams().get("view"));
  const t = useT();
  const drawerMode = useMediaQuery(DRAWER_QUERY);
  const navOpen = useMobileNavOpen();
  return (
    // Every page scrolls inside its own content area (.sa-page), so nothing ever scrolls under this bar and it needs no background of its own.
    <div className="relative z-40 -mx-3 -mt-3 flex min-h-[62px] shrink-0 items-center gap-2 px-3 pb-2.5 pt-3 sm:gap-3 max-sm:-mx-2 max-sm:-mt-2 max-sm:min-h-[52px] max-sm:px-2 max-sm:pt-2">
      {/* Below lg the sidebar is a drawer: this button opens it (the same » as the sidebar's own toggle). */}
      {drawerMode && (
        <button
          type="button"
          onClick={toggleMobileNav}
          className="sidebar-toggle !h-10 !w-10 max-sm:!h-9 max-sm:!w-9"
          aria-label={t("sidebar.open", "Open menu")}
          aria-expanded={navOpen}
          aria-controls="sa-sidebar"
          title={t("sidebar.open", "Open menu")}
        >
          <ChevronsRight size={18} strokeWidth={2.2} />
        </button>
      )}
      {pathname === SUPER_ADMIN_PATH ? (
        // The Dashboard has no admin in focus, so the top bar holds just the search.
        <TopSearch />
      ) : pathname === FOUNDER_CLIENT_PORTFOLIO_PATH ? (
        // The trail for this page sits inside the page header; the top bar holds a full-width search.
        <TopSearch />
      ) : pathname === FOUNDER_REVENUE_PATH ? (
        // Revenue & Usage has no trail; the top bar holds just the search.
        <TopSearch />
      ) : FOUNDER_PATHS.includes(pathname) ? (
        <FounderBreadcrumb current={t(`founder.crumb.${pathname}`, FOUNDER_CRUMBS[pathname])} extra={FOUNDER_EXTRA_CRUMB[pathname]} />
      ) : (
        // The tenant picker sits in the page header (TopBar center); the top bar holds the search.
        <TopSearch />
      )}
      <div className="relative ml-auto flex shrink-0 items-center gap-1 sm:gap-2.5">
        {/* relative: below sm the three menus open from this block, not from their own small buttons, so they stay inside the window. */}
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
  const mainRef = useRef<HTMLElement>(null);
  // The Dashboard's Add KPI panel becomes a bottom sheet on small screens. It is fixed to the window, so it needs to know where this
  // area starts (right of the sidebar) to stay clear of the sidebar. Published as --sa-main-left; it follows the sidebar opening or closing.
  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty("--sa-main-left", `${Math.round(main.getBoundingClientRect().left)}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(main);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--sa-main-left");
    };
  }, []);
  return (
    <main ref={mainRef} data-modal-area className="relative z-10 flex min-h-screen min-w-0 flex-1 flex-col p-3 pl-3.5 max-sm:p-2 max-sm:pl-2.5">
      <SuperAdminTopBar />
      {/* The right-hand slot (the Dashboard's Add KPI panel) sits beside the shell, under the top bar, so the top bar keeps its full width. Empty, it takes no space. */}
      <div className="flex min-h-0 flex-1">
        <div className="glass-shell relative flex min-w-0 flex-1 flex-col">{children}</div>
        <RightDock />
      </div>
    </main>
  );
}
