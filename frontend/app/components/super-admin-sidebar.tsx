"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Activity, Blocks, Bot, Briefcase, Building2, ChartNoAxesColumn, ChevronsLeft, ChevronsRight, Coins, Headset, LayoutDashboard, LayoutGrid, Phone, PhoneCall, ScrollText, SlidersHorizontal, User } from "lucide-react";
import { FOUNDER_CLIENT_PORTFOLIO_PATH, FOUNDER_OVERVIEW_PATH, FOUNDER_REVENUE_PATH, getSuperAdminPathname, SUPER_ADMIN_AGENT_STUDIO_PATH, SUPER_ADMIN_AUDIT_LOGS_PATH, SUPER_ADMIN_MODULES_PATH, SUPER_ADMIN_PATH, SUPER_ADMIN_PROFILE_PATH, SUPER_ADMIN_SETTINGS_PATH, SUPER_ADMIN_SUPPORT_TICKETS_PATH, SUPER_ADMIN_TELEPHONY_PATH, SUPER_ADMIN_TENANT_ACTIVITY_PATH, SUPER_ADMIN_TENANT_TELEPHONY_PATH, SUPER_ADMIN_TOKENS_PATH } from "@/app/common/lib/routes";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { useSidebarCollapseRequested } from "@/app/components/dashboard/sidebar-collapse";
import { cn } from "@/app/common/lib/utils";
import { DRAWER_QUERY, useMediaQuery } from "@/app/common/lib/use-media-query";
import { setMobileNavOpen, useMobileNavOpen } from "@/app/components/layout/mobile-nav";

/** Sidebar of the Super Admin dashboard: same look as the app sidebar (shared glass and nav-item styles), its own short
 *  menu. Add entries here as the Super Admin pages are built. */
export function SuperAdminSidebar() {
  const pathname = getSuperAdminPathname(usePathname(), useSearchParams().get("view"));
  const t = useT();
  // From lg up the sidebar sits beside the page, full or as an icon rail. Below lg it is a drawer: out of the page layout, opened by the
  // button in the top bar, so the page keeps the whole width on phones and tablets.
  const drawerMode = useMediaQuery(DRAWER_QUERY);
  const drawerOpen = useMobileNavOpen() && drawerMode;
  const [userCollapsed, setCollapsed] = useState(false);
  // The Dashboard folds the sidebar while its Add KPI panel is open; the sidebar then goes back to the user's own choice.
  const foldRequested = useSidebarCollapseRequested();
  const collapsed = !drawerMode && (userCollapsed || foldRequested);
  const toggleLabel = drawerMode ? t("sidebar.close", "Close menu") : collapsed ? t("sidebar.expand", "Expand sidebar") : t("sidebar.collapse", "Collapse");
  const asideRef = useRef<HTMLElement>(null);

  // The drawer closes on navigation and when the window grows past the breakpoint; Escape closes it; the page behind it does not scroll.
  useEffect(() => setMobileNavOpen(false), [pathname, drawerMode]);
  useEffect(() => {
    if (!drawerOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // After a frame: the drawer turns visible with its slide-in, and an element that is still hidden cannot take focus.
    const focusTimer = window.setTimeout(() => asideRef.current?.querySelector<HTMLElement>("a[aria-current='page'], a")?.focus(), 120);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMobileNavOpen(false);
    document.addEventListener("keydown", esc);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", esc);
      opener?.focus?.();
    };
  }, [drawerOpen]);
  const sections = [
    {
      title: t("sidebar.section.overview", "Overview"),
      items: [{ label: t("sidebar.nav.dashboard", "Dashboard"), href: SUPER_ADMIN_PATH, icon: LayoutDashboard }],
    },
    {
      title: t("sidebar.section.founder", "Founders Section"),
      items: [
        { label: t("sidebar.nav.founderOverview", "Founder Overview"), href: FOUNDER_OVERVIEW_PATH, icon: LayoutGrid },
        { label: t("sidebar.nav.revenueUsage", "Revenue & Usage"), href: FOUNDER_REVENUE_PATH, icon: ChartNoAxesColumn },
        { label: t("sidebar.nav.clientPortfolio", "Client Portfolio"), href: FOUNDER_CLIENT_PORTFOLIO_PATH, icon: Briefcase },
      ],
    },
    {
      title: t("sidebar.section.permissionsAndAccessability", "Permissions and accessability"),
      items: [
        { label: t("sidebar.nav.manageTenants", "Manage Tenants"), href: `${SUPER_ADMIN_PATH}/manage-tenants`, icon: Building2 },
        { label: t("sidebar.nav.agentStudio", "Studio Controls"), href: SUPER_ADMIN_AGENT_STUDIO_PATH, icon: SlidersHorizontal },
        { label: t("sidebar.nav.tenantTelephony", "Tenant Telephony"), href: SUPER_ADMIN_TENANT_TELEPHONY_PATH, icon: PhoneCall },
        { label: t("sidebar.nav.tokens", "Credits and Usage"), href: SUPER_ADMIN_TOKENS_PATH, icon: Coins },
        { label: t("sidebar.nav.enableModules", "Enable Modules"), href: SUPER_ADMIN_MODULES_PATH, icon: Blocks },
        { label: t("sidebar.nav.tenantActivity", "Tenants Activity"), href: SUPER_ADMIN_TENANT_ACTIVITY_PATH, icon: Activity },
      ],
    },
    {
      title: t("sidebar.section.platformSettings", "Platform Settings"),
      items: [
        { label: t("sidebar.nav.aiServiceConsole", "AI Service Console"), href: SUPER_ADMIN_SETTINGS_PATH, icon: Bot },
        { label: t("sidebar.nav.telephony", "Telephony"), href: SUPER_ADMIN_TELEPHONY_PATH, icon: Phone },
        { label: t("sidebar.nav.auditLogs", "Audit Logs"), href: SUPER_ADMIN_AUDIT_LOGS_PATH, icon: ScrollText },
        { label: t("sidebar.nav.profile", "Profile"), href: SUPER_ADMIN_PROFILE_PATH, icon: User },
      ],
    },
    {
      title: t("sidebar.section.operations", "Operations"),
      items: [
        { label: t("sidebar.nav.supportTickets", "Support Tickets"), href: SUPER_ADMIN_SUPPORT_TICKETS_PATH, icon: Headset },
      ],
    },
  ];
  // The Dashboard and Founder Overview links are exact (the other Founder pages sit below the Overview's path); Agent Config keeps itself highlighted on any page below it.
  const isActive = (href: string) => (href === SUPER_ADMIN_PATH || href === FOUNDER_OVERVIEW_PATH ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));

  return (
    <>
    {drawerMode && (
      <div
        aria-hidden="true"
        onClick={() => setMobileNavOpen(false)}
        className={cn("fixed inset-0 z-[55] bg-[#0f2a1d]/35 backdrop-blur-[2px] transition-opacity duration-300", drawerOpen ? "opacity-100" : "pointer-events-none opacity-0")}
      />
    )}
    <aside
      ref={asideRef}
      id="sa-sidebar"
      aria-label={t("sidebar.navLabel", "Main navigation")}
      inert={drawerMode && !drawerOpen}
      className={cn(
        "glass-sidebar flex shrink-0 flex-col px-3 pb-3 pt-4",
        drawerMode
          ? // Drawer: a full-height panel fixed to the left edge, rounded on the right only, over the page and never in the layout.
            // Top and bottom follow the phone safe areas so the logo and the last item are not hidden by a notch or the home bar.
            "fixed inset-y-0 left-0 z-[60] w-[min(288px,calc(100vw-48px))] !rounded-l-none !rounded-r-[28px] !border-l-0 !bg-[linear-gradient(172deg,rgba(255,255,255,0.99),rgba(240,249,244,0.97))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pt-[max(1rem,env(safe-area-inset-top))] shadow-[0_0_48px_rgba(15,42,29,0.22)] transition-[transform,visibility] duration-300 ease-soft " +
            (drawerOpen ? "visible translate-x-0" : "invisible -translate-x-[calc(100%+48px)]")
          : cn("sticky top-3 z-20 my-3 ml-3 h-[calc(100vh-24px)] self-start transition-[width] duration-300 ease-soft", collapsed ? "w-[76px]" : "w-[252px]")
      )}
    >
      <div className={cn("flex min-h-[56px] shrink-0 items-center justify-between gap-1.5 px-1 pb-4", collapsed && "justify-center pb-3")}>
        {!collapsed && (
          <div className="relative h-12 w-[166px] shrink-0">
            <Image src="/hi-and-hello-logos/hi-hello-logo-nav.png" alt="Hi & Hello" fill sizes="166px" className="object-contain object-left" priority />
          </div>
        )}
        <button
          type="button"
          onClick={() => (drawerMode ? setMobileNavOpen(false) : setCollapsed(!collapsed))}
          className={cn("sidebar-toggle", collapsed && "!h-10 !w-10")}
          aria-label={toggleLabel}
          aria-expanded={drawerMode ? drawerOpen : !collapsed}
          aria-controls="sa-sidebar"
          title={toggleLabel}
        >
          {collapsed ? <ChevronsRight size={18} strokeWidth={2.2} /> : <ChevronsLeft size={18} strokeWidth={2.2} />}
        </button>
      </div>

      <nav className="scrollbar-none flex flex-1 flex-col gap-0.5 overflow-y-auto px-0.5 py-1">
        {sections.map((group) => (
          <div key={group.title} className="flex flex-col gap-0.5">
            {!collapsed && (
              <p className={cn("px-3 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-muted", drawerMode && "pt-3.5 text-[10px] tracking-[0.14em] text-[#2f7f5b]")}>{group.title}</p>
            )}
            <ul className="flex flex-col gap-0.5">
              {group.items.map(({ label, href, icon: Icon }) => {
                const active = isActive(href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      title={collapsed ? label : undefined}
                      aria-label={label}
                      aria-current={active ? "page" : undefined}
                      className={cn("nav-item", collapsed && "justify-center !px-0 !py-[11px]", drawerMode && "!rounded-xl !py-[10px] !text-[13.5px]", drawerMode && active && "!shadow-[0_4px_12px_rgba(41,123,85,0.14),inset_0_1px_0_#fff]", active && "is-active")}
                    >
                      <Icon size={drawerMode ? 18 : 19} strokeWidth={1.9} className={cn(active && "text-accent-violet-500")} />
                      {!collapsed && <span className="flex-1 truncate">{label}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
    </>
  );
}
