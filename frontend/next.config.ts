import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  // The Super Admin dashboard is the front page: "/" opens it. Temporary (307), so browsers do not cache it forever.
  async redirects() {
    return [{ source: "/", destination: "/super-admin", permanent: false }];
  },
  // Preserve public and previous URLs through the shared page router.
  async rewrites() {
    return [
      { source: "/super-admin", destination: "/common?view=dashboard" },
      { source: "/super-admin/agent-studio", destination: "/common?view=agent-config" },
      { source: "/super-admin/manage-tenants", destination: "/common?view=manage-tenants" },
      { source: "/super-admin/tokens", destination: "/common?view=tokens" },
      { source: "/super-admin/modules", destination: "/common?view=modules" },
      { source: "/dashboard", destination: "/common?view=dashboard" },
      { source: "/agent-config", destination: "/common?view=agent-config" },
      { source: "/manage-tenants", destination: "/common?view=manage-tenants" },
      { source: "/tokens", destination: "/common?view=tokens" },
      { source: "/modules", destination: "/common?view=modules" },
      { source: "/agent-studio", destination: "/common?view=agent-config" },
      { source: "/pages", destination: "/common?view=dashboard" },
      { source: "/pages/agent-studio", destination: "/common?view=agent-config" },
      { source: "/pages/manage-tenants", destination: "/common?view=manage-tenants" },
    ];
  },
};

export default nextConfig;
