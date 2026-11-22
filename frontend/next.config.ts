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
};

export default nextConfig;
