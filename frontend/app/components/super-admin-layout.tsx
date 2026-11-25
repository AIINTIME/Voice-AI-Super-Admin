"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { SuperAdminProvider } from "@/app/components/context/super-admin-context";
import { SuperAdminFrame } from "@/app/components/super-admin-frame";
import { SuperAdminSidebar } from "@/app/components/super-admin-sidebar";

let refreshInFlight: Promise<boolean> | null = null;

/** The Super Admin dashboard: the glass shell with its own sidebar and top bar (an admin picker instead of search).
 *  The provider holds the picked admin and every unsaved or saved edit, so they survive moving between pages. */
export function SuperAdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const accessTokenKey = "hi_hello_access_token";
    const activityKey = "hi_hello_last_activity";
    const refreshKey = "hi_hello_last_refresh";
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8008";

    const logout = () => {
      setAuthReady(false);
      sessionStorage.removeItem(accessTokenKey);
      sessionStorage.removeItem(activityKey);
      sessionStorage.removeItem(refreshKey);
      void fetch(`${apiUrl}/api/auth/logout`, { method: "POST", credentials: "include" }).catch(() => undefined);
      router.replace("/login");
    };

    const markActivity = () => sessionStorage.setItem(activityKey, String(Date.now()));
    const refreshSession = async () => {
      const token = sessionStorage.getItem(accessTokenKey);
      if (!token) return logout();
      const lastActivity = Number(sessionStorage.getItem(activityKey) || 0);
      if (!lastActivity || Date.now() - lastActivity >= 15 * 60 * 1000) return logout();
      // A valid token plus recent activity is enough to show the page. Login just issued the token.
      setAuthReady(true);
      const lastRefresh = Number(sessionStorage.getItem(refreshKey) || sessionStorage.getItem(activityKey) || 0);
      if (Date.now() - lastRefresh < 7 * 60 * 1000) return;
      // The refresh cookie is single-use. Share one in-flight request so Strict Mode or timers never send it twice.
      refreshInFlight ??= fetch(`${apiUrl}/api/auth/refresh`, { method: "POST", credentials: "include" })
        .then(async (response) => {
          if (!response.ok) return false;
          const body = await response.json();
          sessionStorage.setItem(accessTokenKey, body.access_token);
          sessionStorage.setItem(refreshKey, String(Date.now()));
          return true;
        })
        .catch(() => false)
        .finally(() => { refreshInFlight = null; });
      if (!(await refreshInFlight)) logout();
    };

    const events = ["click", "keydown", "mousemove", "scroll", "touchstart"];
    events.forEach((eventName) => window.addEventListener(eventName, markActivity, { passive: true }));
    const interval = window.setInterval(refreshSession, 30_000);
    void refreshSession();
    return () => {
      window.clearInterval(interval);
      events.forEach((eventName) => window.removeEventListener(eventName, markActivity));
    };
  }, [router]);


  // Always render children so Next.js can validate the page segment. Hide the shell until the session is confirmed.
  return (
    <div hidden={!authReady}>
      <SuperAdminProvider>
        <div className="relative flex h-screen w-screen overflow-hidden font-sans">
          <div className="aurora" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </div>
          <SuperAdminSidebar />
          <SuperAdminFrame>{children}</SuperAdminFrame>
        </div>
      </SuperAdminProvider>
    </div>
  );
}
