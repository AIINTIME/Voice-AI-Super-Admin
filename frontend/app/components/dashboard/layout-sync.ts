import { request } from "@/app/components/tenants/tenant-api";

/** What the server keeps for a board: the same lists the browser keeps. `order` is null when the board has no mixed order. */
export interface RemoteLayout {
  kpis: string[];
  widgets: string[];
  order?: string[] | null;
}

interface RemoteAnswer {
  name: string;
  value: RemoteLayout | null;
  updated_at: string | null;
}

/** The signed-in Super Admin's saved layout for a board (name: "dashboard-layout" or "revenue-layout"). `value` is null when they never saved one. */
export const fetchLayout = (name: string) => request<RemoteAnswer>(`/preferences/${name}`);

/** Saves the layout for the signed-in Super Admin. The newest save wins. keepalive lets a save started as the tab closes still finish. */
export const putLayout = (name: string, value: RemoteLayout, keepalive = false) =>
  request<RemoteAnswer>(`/preferences/${name}`, { method: "PUT", body: JSON.stringify({ value }), keepalive });

/** The sign-in email in the access token (its `sub`), or null. Used only to tell one person's saved layout from another's on a shared browser. Not a secret and not a check: the server decides who the caller is. */
export function signedInAs(): string | null {
  try {
    const token = window.sessionStorage.getItem("hi_hello_access_token");
    const body = token?.split(".")[1];
    if (!body) return null;
    const sub = (JSON.parse(window.atob(body.replace(/-/g, "+").replace(/_/g, "/"))) as { sub?: unknown }).sub;
    return typeof sub === "string" && sub ? sub.trim().toLowerCase() : null;
  } catch {
    return null;
  }
}
