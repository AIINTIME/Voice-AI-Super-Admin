"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronRight, House, Search } from "lucide-react";
import { AccountMenu } from "@/app/components/layout/account-menu";
import { RightDock } from "@/app/components/dashboard/right-dock";
import { LanguageMenu } from "@/app/components/layout/language-menu";
import { NotificationMenu } from "@/app/components/layout/notification-menu";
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
    <label className={cn("glass-pill flex h-[46px] min-w-[min(14rem,100%)] items-center gap-3 rounded-full px-4 text-ink-muted focus-within:ring-2 focus-within:ring-[#1E9E5A]/40", className ?? "flex-1")}>
      <Search size={18} strokeWidth={2} aria-hidden="true" className="shrink-0" />
      <input type="search" aria-label={t("founder.search", "Search")} placeholder={t("founder.search.placeholder", "Search tenants, agents, calls")} className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-muted" />
    </label>
  );
}

/** The Super Admin top bar: on the left the admin picker (instead of the admin dashboard's search box), or the page's own
 *  heading where PAGE_HEADINGS has one, then language, notifications and the account menu. The Dashboard has no admin in
 *  focus, so its left side is the search box. */
function SuperAdminTopBar() {
  const pathname = getSuperAdminPathname(usePathname(), useSearchParams().get("view"));
  const t = useT();
  const barRef = useRef<HTMLDivElement>(null);
  // The bar wraps to two rows on narrow windows, so its height changes. Publish it as --sa-topbar-h so a sticky page header
  // (TopBar sticky) can pin directly under it without a gap or an overlap.
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const root = document.documentElement;
    // floor: the header may tuck under the bar by a fraction of a pixel, never leave a seam.
    const publish = () => root.style.setProperty("--sa-topbar-h", `${Math.floor(bar.getBoundingClientRect().height)}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(bar);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--sa-topbar-h");
    };
  }, []);
  return (
    // sticky: the bar stays at the top of the window while the page scrolls under it. The negative top margin and the matching padding
    // give back the space of the frame's own padding, so the bar sits where it did and nothing shows above it once it sticks.
    // The soft background, fading out at its lower edge, keeps the cards that pass under it from showing through the search box.
    <div ref={barRef} className="sticky top-0 z-40 -mx-3 -mt-3 flex min-h-[62px] shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 bg-[linear-gradient(to_bottom,rgba(228,242,234,0.97)_calc(100%_-_12px),rgba(228,242,234,0)_100%)] px-3 pb-2.5 pt-3 backdrop-blur-md max-sm:-mx-2 max-sm:-mt-2 max-sm:px-2 max-sm:pt-2">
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
      <div className="relative ml-auto flex shrink-0 items-center gap-2.5">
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
