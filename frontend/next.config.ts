import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  // Dev only: allow opening the dev server from this LAN address so HMR and client JS load.
  allowedDevOrigins: ["192.168.1.10"],
  cacheComponents: true,
  partialPrefetching: true,
  // Unauthenticated visitors start at the login page. Temporary (307), so browsers do not cache it forever.
  async redirects() {
    return [{ source: "/", destination: "/login", permanent: false }];
  },
  // Preserve public and previous URLs through the shared page router.
  async rewrites() {
    return [
      { source: "/super-admin", destination: "/common?view=dashboard" },
      { source: "/super-admin/agent-studio", destination: "/common?view=agent-config" },
      { source: "/super-admin/manage-tenants", destination: "/common?view=manage-tenants" },
      { source: "/super-admin/tokens", destination: "/common?view=tokens" },
      { source: "/super-admin/modules", destination: "/common?view=modules" },
      { source: "/super-admin/settings", destination: "/common?view=settings" },
      { source: "/super-admin/telephony", destination: "/common?view=telephony" },
      { source: "/super-admin/tenant-telephony", destination: "/common?view=tenant-telephony" },
      { source: "/super-admin/profile", destination: "/common?view=profile" },
      { source: "/super-admin/ai-service-console", destination: "/common?view=ai-service-console" },
      { source: "/super-admin/support-tickets", destination: "/common?view=support-tickets" },
      { source: "/super-admin/audit-logs", destination: "/common?view=audit-logs" },
      { source: "/super-admin/tenant-activity", destination: "/common?view=tenant-activity" },
      { source: "/super-admin/founder", destination: "/common?view=founder-overview" },
      { source: "/super-admin/founder/revenue-usage", destination: "/common?view=founder-revenue" },
      { source: "/super-admin/founder/unit-economics", destination: "/common?view=founder-unit-economics" },
      { source: "/super-admin/founder/client-portfolio", destination: "/common?view=founder-client-portfolio" },
      { source: "/super-admin/founder/product-strategy", destination: "/common?view=founder-product-strategy" },
      { source: "/super-admin/founder/risks", destination: "/common?view=founder-risks" },
      { source: "/dashboard", destination: "/common?view=dashboard" },
      { source: "/agent-config", destination: "/common?view=agent-config" },
      { source: "/manage-tenants", destination: "/common?view=manage-tenants" },
      { source: "/tokens", destination: "/common?view=tokens" },
      { source: "/modules", destination: "/common?view=modules" },
      { source: "/settings", destination: "/common?view=settings" },
      { source: "/telephony", destination: "/common?view=telephony" },
      { source: "/tenant-telephony", destination: "/common?view=tenant-telephony" },
      { source: "/profile", destination: "/common?view=profile" },
      { source: "/support-tickets", destination: "/common?view=support-tickets" },
      { source: "/audit-logs", destination: "/common?view=audit-logs" },
      { source: "/tenant-activity", destination: "/common?view=tenant-activity" },
      { source: "/ai-service-console", destination: "/common?view=ai-service-console" },
      { source: "/agent-studio", destination: "/common?view=agent-config" },
      { source: "/pages", destination: "/common?view=dashboard" },
      { source: "/pages/agent-studio", destination: "/common?view=agent-config" },
      { source: "/pages/manage-tenants", destination: "/common?view=manage-tenants" },
    ];
  },
};

export default nextConfig;
