import { request } from "@/app/components/tenants/tenant-api";
import type { TenantDbStatus } from "@/app/components/tenants/tenant-api";

/** Support tickets as the Super Admin API returns them. Tenant admins raise the tickets in the Hi and Hello app. */

export type TicketStatus = "open" | "in-progress" | "waiting-on-client" | "resolved" | "closed";
export type TicketPriority = "urgent" | "high" | "medium" | "low";

export const STATUSES: TicketStatus[] = ["open", "in-progress", "waiting-on-client", "resolved", "closed"];
export const PRIORITIES: TicketPriority[] = ["urgent", "high", "medium", "low"];
export const STATUS_LABEL: Record<TicketStatus, string> = {
  open: "Open", "in-progress": "In Progress", "waiting-on-client": "Waiting on Client", resolved: "Resolved", closed: "Closed",
};
export const PRIORITY_LABEL: Record<TicketPriority, string> = { urgent: "Urgent", high: "High", medium: "Medium", low: "Low" };

/** The categories the tickets table allows, in the order the filter lists them. The tenant app uses the same five. */
export const CATEGORIES = ["bug", "billing", "feature-request", "agent-quality", "general"] as const;
export const CATEGORY_LABEL: Record<(typeof CATEGORIES)[number], string> = {
  bug: "Bug", billing: "Billing", "feature-request": "Feature Request", "agent-quality": "Agent Quality", general: "General",
};

/** The category word in the form the list compares it: lower case, with hyphens. */
export const categoryKey = (c: string | null | undefined): string => (c ?? "").trim().toLowerCase().replace(/[\s_]+/g, "-");

/** "Feature Request" for "feature-request". A word this screen does not know is shown in title case. An empty value shows a dash. */
export const categoryLabel = (c: string | null | undefined): string => {
  const key = categoryKey(c);
  if (key in CATEGORY_LABEL) return CATEGORY_LABEL[key as keyof typeof CATEGORY_LABEL];
  const s = key.replace(/-/g, " ");
  return s ? s.replace(/\b\w/g, (m) => m.toUpperCase()) : "-";
};

/** One line of the list. */
export interface TicketRow {
  /** For example HH-0023. The page adds the # when it shows it. */
  ticket_id: string;
  tenant_id: string;
  tenant_name: string;
  tenant_status: TenantDbStatus;
  title: string;
  status: TicketStatus;
  priority: TicketPriority;
  /** The tenant app sets it, for example "bug" or "agent-quality". It can hold any word. */
  category: string;
  /** ISO time. */
  date_created: string;
  attachment_count: number;
  message_count: number;
}

export interface TicketFile {
  kind: "image" | "file" | null;
  file_name: string | null;
  content_type: string | null;
  size: number | null;
  /** A link that works for 15 minutes. Null when it could not be made. */
  url: string | null;
}

export interface ChatMessage {
  seq: number | null;
  sender: "tenant" | "support" | null;
  /** ISO time. */
  at: string | null;
  text: string;
  /** True when the stored message could not be decrypted. */
  unreadable: boolean;
}

/** One step of the status history. The first step is the ticket being raised (previous is null). */
export interface StatusStep {
  status: string;
  previous: string | null;
  by: string | null;
  by_type: "tenant" | "support" | null;
  /** ISO time. */
  at: string;
}

export interface TicketDetail extends TicketRow {
  description: string;
  files: TicketFile[];
  chat: ChatMessage[];
  history: StatusStep[];
}

const base = (id: string) => `/support/tickets/${encodeURIComponent(id)}`;

export const listTickets = () => request<TicketRow[]>("/support/tickets");
export const getTicket = (id: string) => request<TicketDetail>(base(id));
export const changeTicket = (id: string, change: { status?: TicketStatus; priority?: TicketPriority }) =>
  request<TicketDetail>(base(id), { method: "PATCH", body: JSON.stringify(change) });
export const sendChat = (id: string, text: string) => request<TicketDetail>(`${base(id)}/chat`, { method: "POST", body: JSON.stringify({ text }) });

/** "2h later" for the gap between two steps. Under a minute shows "Just after". */
export function formatGap(fromIso: string, toIso: string): string {
  const ms = Date.parse(toIso) - Date.parse(fromIso);
  if (!Number.isFinite(ms) || ms < 0) return "";
  const m = Math.floor(ms / 60_000);
  if (m < 1) return "Just after";
  if (m < 60) return `${m}m later`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h later`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d}d ${h % 24}h later` : `${d}d later`;
}

/** "4.2 KB" for a size in bytes. */
export function formatSize(bytes: number | null): string {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** A day as yyyy-mm-dd in local time, to compare with the date filter. */
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** "2 Dec 2026, 10:15 AM" in the viewer's time zone. */
export function formatWhen(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

/** "10:15 AM" for a chat bubble. */
export function formatClock(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true }).toUpperCase();
}
