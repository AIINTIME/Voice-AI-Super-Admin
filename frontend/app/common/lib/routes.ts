/** Public Super Admin URLs. The shared page router renders the matching app/pages/ component. */
export const SUPER_ADMIN_PATH = "/super-admin";
export const SUPER_ADMIN_AGENT_STUDIO_PATH = "/super-admin/agent-studio";
export const SUPER_ADMIN_MANAGE_TENANTS_PATH = "/super-admin/manage-tenants";
export const SUPER_ADMIN_TOKENS_PATH = "/super-admin/tokens";
export const SUPER_ADMIN_MODULES_PATH = "/super-admin/modules";
export const SUPER_ADMIN_SETTINGS_PATH = "/super-admin/settings";
export const SUPER_ADMIN_TELEPHONY_PATH = "/super-admin/telephony";
export const SUPER_ADMIN_TENANT_TELEPHONY_PATH = "/super-admin/tenant-telephony";
export const SUPER_ADMIN_PROFILE_PATH = "/super-admin/profile";
export const FOUNDER_OVERVIEW_PATH = "/super-admin/founder";
export const SUPER_ADMIN_AI_CONSOLE_PATH = "/super-admin/ai-service-console";
export const SUPER_ADMIN_SUPPORT_TICKETS_PATH = "/super-admin/support-tickets";
export const SUPER_ADMIN_AUDIT_LOGS_PATH = "/super-admin/audit-logs";
export const SUPER_ADMIN_TENANT_ACTIVITY_PATH = "/super-admin/tenant-activity";
export const SUPER_ADMIN_PHONE_NUMBERS_PATH = "/super-admin/phone-numbers";
export const FOUNDER_REVENUE_PATH = "/super-admin/founder/revenue-usage";
export const FOUNDER_UNIT_ECONOMICS_PATH = "/super-admin/founder/unit-economics";
export const FOUNDER_CLIENT_PORTFOLIO_PATH = "/super-admin/founder/client-portfolio";
export const FOUNDER_PRODUCT_STRATEGY_PATH = "/super-admin/founder/product-strategy";
export const FOUNDER_RISKS_PATH = "/super-admin/founder/risks";

/** Every Founder page. They have no admin in focus, so the top bar has no admin picker on them. */
export const FOUNDER_PATHS = [FOUNDER_OVERVIEW_PATH, FOUNDER_REVENUE_PATH, FOUNDER_UNIT_ECONOMICS_PATH, FOUNDER_CLIENT_PORTFOLIO_PATH, FOUNDER_PRODUCT_STRATEGY_PATH, FOUNDER_RISKS_PATH];

const routeAliases: Record<string, string> = {
  "/dashboard": SUPER_ADMIN_PATH,
  "/agent-config": SUPER_ADMIN_AGENT_STUDIO_PATH,
  "/pages": SUPER_ADMIN_PATH,
  "/pages/agent-studio": SUPER_ADMIN_AGENT_STUDIO_PATH,
  "/pages/manage-tenants": SUPER_ADMIN_MANAGE_TENANTS_PATH,
  "/agent-studio": SUPER_ADMIN_AGENT_STUDIO_PATH,
  "/manage-tenants": SUPER_ADMIN_MANAGE_TENANTS_PATH,
  "/tokens": SUPER_ADMIN_TOKENS_PATH,
  "/modules": SUPER_ADMIN_MODULES_PATH,
  "/settings": SUPER_ADMIN_SETTINGS_PATH,
  "/telephony": SUPER_ADMIN_TELEPHONY_PATH,
  "/tenant-telephony": SUPER_ADMIN_TENANT_TELEPHONY_PATH,
  "/profile": SUPER_ADMIN_PROFILE_PATH,
  "/support-tickets": SUPER_ADMIN_SUPPORT_TICKETS_PATH,
  "/audit-logs": SUPER_ADMIN_AUDIT_LOGS_PATH,
  "/tenant-activity": SUPER_ADMIN_TENANT_ACTIVITY_PATH,
  "/phone-numbers": SUPER_ADMIN_PHONE_NUMBERS_PATH,
  "/ai-service-console": SUPER_ADMIN_AI_CONSOLE_PATH,
  "/founder-overview": FOUNDER_OVERVIEW_PATH,
  "/founder-revenue": FOUNDER_REVENUE_PATH,
  "/founder-unit-economics": FOUNDER_UNIT_ECONOMICS_PATH,
  "/founder-client-portfolio": FOUNDER_CLIENT_PORTFOLIO_PATH,
  "/founder-product-strategy": FOUNDER_PRODUCT_STRATEGY_PATH,
  "/founder-risks": FOUNDER_RISKS_PATH,
};

/** Use the same path on the prerendered server and in the browser after a rewrite. */
export function getSuperAdminPathname(pathname: string, view?: string | null): string {
  if (pathname === "/common") {
    return routeAliases[`/${view ?? "dashboard"}`] ?? pathname;
  }
  return routeAliases[pathname] ?? pathname;
}
