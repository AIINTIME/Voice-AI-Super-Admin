"use client";

import { useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Blocks, Bot, Building2, ChartNoAxesColumn, ChevronsLeft, ChevronsRight, Coins, Headset, LayoutDashboard, ScrollText, SlidersHorizontal, User } from "lucide-react";
import { FOUNDER_REVENUE_PATH, getSuperAdminPathname, SUPER_ADMIN_AGENT_STUDIO_PATH, SUPER_ADMIN_AUDIT_LOGS_PATH, SUPER_ADMIN_MODULES_PATH, SUPER_ADMIN_PATH, SUPER_ADMIN_PROFILE_PATH, SUPER_ADMIN_SETTINGS_PATH, SUPER_ADMIN_SUPPORT_TICKETS_PATH, SUPER_ADMIN_TOKENS_PATH } from "@/app/common/lib/routes";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { useSidebarCollapseRequested } from "@/app/components/dashboard/sidebar-collapse";
import { cn } from "@/app/common/lib/utils";

/** True below the lg breakpoint (1024px), where the sidebar starts as its icon rail so the page keeps the room. */
const COMPACT_QUERY = "(max-width: 1023.98px)";
function useCompactScreen(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(COMPACT_QUERY);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(COMPACT_QUERY).matches,
    () => false
  );
}

/** Sidebar of the Super Admin dashboard: same look as the app sidebar (shared glass and nav-item styles), its own short
 *  menu. Add entries here as the Super Admin pages are built. */
export function SuperAdminSidebar() {
  const pathname = getSuperAdminPathname(usePathname(), useSearchParams().get("view"));
  const t = useT();
  // null until the user presses the toggle: until then the sidebar follows the screen (rail below lg, full from lg up).
  const [userCollapsed, setCollapsed] = useState<boolean | null>(null);
  const compact = useCompactScreen();
  // The Dashboard folds the sidebar while its Add KPI panel is open; the sidebar then goes back to the user's own choice.
  const foldRequested = useSidebarCollapseRequested();
  const collapsed = (userCollapsed ?? compact) || foldRequested;
  const toggleLabel = collapsed ? t("sidebar.expand", "Expand sidebar") : t("sidebar.collapse", "Collapse");
  const sections = [
    {
      title: t("sidebar.section.overview", "Overview"),
      items: [{ label: t("sidebar.nav.dashboard", "Dashboard"), href: SUPER_ADMIN_PATH, icon: LayoutDashboard }],
    },
    {
      title: t("sidebar.section.founder", "Founders Section"),
      items: [
        { label: t("sidebar.nav.revenueUsage", "Revenue & Usage"), href: FOUNDER_REVENUE_PATH, icon: ChartNoAxesColumn },
      ],
    },
    {
      title: t("sidebar.section.permissionsAndAccessability", "Permissions and accessability"),
      items: [
        { label: t("sidebar.nav.manageTenants", "Manage Tenants"), href: `${SUPER_ADMIN_PATH}/manage-tenants`, icon: Building2 },
        { label: t("sidebar.nav.agentStudio", "Studio Controls"), href: SUPER_ADMIN_AGENT_STUDIO_PATH, icon: SlidersHorizontal },
        { label: t("sidebar.nav.tokens", "Credits and Usage"), href: SUPER_ADMIN_TOKENS_PATH, icon: Coins },
        { label: t("sidebar.nav.enableModules", "Enable Modules"), href: SUPER_ADMIN_MODULES_PATH, icon: Blocks },
      ],
    },
    {
      title: t("sidebar.section.platformSettings", "Platform Settings"),
      items: [
        { label: t("sidebar.nav.aiServiceConsole", "AI Service Console"), href: SUPER_ADMIN_SETTINGS_PATH, icon: Bot },
        { label: t("sidebar.nav.auditLogs", "Audit Logs"), href: SUPER_ADMIN_AUDIT_LOGS_PATH, icon: ScrollText },
        { label: t("sidebar.nav.profile", "Profile"), href: SUPER_ADMIN_PROFILE_PATH, icon: User },
      ],
    },
    {
      title: t("sidebar.section.operations", "Operations"),
      items: [{ label: t("sidebar.nav.supportTickets", "Support Tickets"), href: SUPER_ADMIN_SUPPORT_TICKETS_PATH, icon: Headset }],
    },
  ];
  // The Dashboard link is exact; Agent Config keeps itself highlighted on any page below it.
  const isActive = (href: string) => (href === SUPER_ADMIN_PATH ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));

  return (
    <aside
      className={cn(
        "glass-sidebar sticky top-3 z-20 my-3 ml-3 flex self-start h-[calc(100vh-24px)] shrink-0 flex-col px-3 pb-3 pt-4 transition-[width] duration-300 ease-soft",
        // On a phone the rail is narrower still, so the page keeps most of the width.
        collapsed ? "w-[76px] max-sm:ml-2 max-sm:w-[56px] max-sm:px-2" : "w-[252px]"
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
          onClick={() => setCollapsed(!collapsed)}
          className={cn("sidebar-toggle", collapsed && "!h-10 !w-10 max-sm:!h-9 max-sm:!w-9")}
          aria-label={toggleLabel}
          aria-expanded={!collapsed}
          title={toggleLabel}
        >
          {collapsed ? <ChevronsRight size={18} strokeWidth={2.2} /> : <ChevronsLeft size={18} strokeWidth={2.2} />}
        </button>
      </div>

      <nav className="scrollbar-none flex flex-1 flex-col gap-0.5 overflow-y-auto px-0.5 py-1">
        {sections.map((group) => (
          <div key={group.title} className="flex flex-col gap-0.5">
            {!collapsed && (
              <p className="px-3 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-muted">{group.title}</p>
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
                      className={cn("nav-item", collapsed && "justify-center !px-0 !py-[11px]", active && "is-active")}
                    >
                      <Icon size={19} strokeWidth={1.9} className={cn(active && "text-accent-violet-500")} />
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
  );
}
