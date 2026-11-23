/** Public Super Admin URLs. The shared page router renders the matching app/pages/ component. */
export const SUPER_ADMIN_PATH = "/super-admin";
export const SUPER_ADMIN_AGENT_STUDIO_PATH = "/super-admin/agent-studio";
export const SUPER_ADMIN_MANAGE_TENANTS_PATH = "/super-admin/manage-tenants";
export const SUPER_ADMIN_TOKENS_PATH = "/super-admin/tokens";
export const SUPER_ADMIN_MODULES_PATH = "/super-admin/modules";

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
};

/** Use the same path on the prerendered server and in the browser after a rewrite. */
export function getSuperAdminPathname(pathname: string, view?: string | null): string {
  if (pathname === "/common") {
    return routeAliases[`/${view ?? "dashboard"}`] ?? pathname;
  }
  return routeAliases[pathname] ?? pathname;
}
