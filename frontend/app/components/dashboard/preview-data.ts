// Preview-only data for the large widgets in the Add KPI panel, so a preview shows a full, lively card.
// None of this reaches the dashboard itself: widgets on the page use real data or an empty state.

import type { AlertItem, FunnelStage, RecentTicket, ShareItem, TenantRank, TrendChartData } from "@/app/components/dashboard/widgets";

const DAY_LABELS = [
  { day: "Dec 1", weekday: "Tue" }, { day: "Dec 2", weekday: "Wed" }, { day: "Dec 3", weekday: "Thu" }, { day: "Dec 4", weekday: "Fri" },
  { day: "Dec 5", weekday: "Sat" }, { day: "Dec 6", weekday: "Sun" }, { day: "Dec 7", weekday: "Mon" },
];

export const PREVIEW_CHART: TrendChartData = {
  labels: DAY_LABELS,
  series: [
    { key: "tickets", label: "New Tickets", color: "#8b5cf6", values: [2, 4, 6, 5, 7, 6, 9] },
    { key: "closed", label: "Closed Tickets", color: "#1f9a72", values: [1, 2, 4, 3, 5, 5, 6] },
    { key: "urgent", label: "Urgent Tickets", color: "#ef4444", values: [0, 1, 0, 2, 1, 1, 2] },
  ],
  yMax: 10,
  yTicks: [0, 2, 4, 6, 8, 10],
};

export const PREVIEW_FUNNEL: FunnelStage[] = [
  { label: "Registered", value: 126, color: "#2c9764", color2: "#33b877" },
  { label: "Verified", value: 119, color: "#22c55e", color2: "#4ade80" },
  { label: "Active", value: 104, color: "#8b5cf6", color2: "#a78bfa" },
  { label: "Active with Login Set", value: 98, color: "#f59e0b", color2: "#fbbf24" },
];

export const PREVIEW_MIX: ShareItem[] = [
  { key: "bug", label: "Bug", pct: 34, count: 34 },
  { key: "billing", label: "Billing", pct: 22, count: 22 },
  { key: "agent-quality", label: "Agent Quality", pct: 18, count: 18 },
  { key: "feature-request", label: "Feature Request", pct: 16, count: 16 },
  { key: "general", label: "General", pct: 10, count: 10 },
];

export const PREVIEW_TOP_TENANTS: TenantRank[] = [
  { id: "p1", name: "Ambuja Cements", tickets: 14, open: 4 },
  { id: "p2", name: "Shriram Housing", tickets: 11, open: 3 },
  { id: "p3", name: "Demo Studio", tickets: 9, open: 2 },
  { id: "p4", name: "Tuff Engineering", tickets: 6, open: 1 },
  { id: "p5", name: "Vertex Digital", tickets: 4, open: 1 },
];

const NOW = Date.now();
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();

export const PREVIEW_ALERTS: AlertItem[] = [
  { id: "p-1", kind: "ticket", severity: "High", title: "Urgent ticket #HH-0041", detail: "Ambuja Cements: Calls dropping after greeting", time: ago(12) },
  { id: "p-2", kind: "ticket", severity: "Medium", title: "High priority ticket #HH-0038", detail: "Shriram Housing: Invoice shows wrong amount", time: ago(95) },
  { id: "p-3", kind: "verify", severity: "Medium", title: "Verification pending", detail: "Vertex Digital is waiting for approval", time: ago(60 * 30) },
  { id: "p-4", kind: "inactive", severity: "Low", title: "Tenant is inactive", detail: "Demo Studio cannot log in", time: ago(60 * 72) },
];

export const PREVIEW_RECENT: RecentTicket[] = [
  { id: "HH-0041", tenantName: "Ambuja Cements", title: "Calls dropping after greeting", categoryKey: "bug", category: "Bug", priority: "urgent", priorityLabel: "Urgent", status: "open", statusLabel: "Open", createdAt: ago(12) },
  { id: "HH-0040", tenantName: "Shriram Housing", title: "Invoice shows wrong amount", categoryKey: "billing", category: "Billing", priority: "high", priorityLabel: "High", status: "in-progress", statusLabel: "In Progress", createdAt: ago(95) },
  { id: "HH-0039", tenantName: "Demo Studio", title: "Add Tamil voice option", categoryKey: "feature-request", category: "Feature Request", priority: "medium", priorityLabel: "Medium", status: "waiting-on-client", statusLabel: "Waiting on Client", createdAt: ago(60 * 5) },
  { id: "HH-0037", tenantName: "Tuff Engineering", title: "Agent repeats the same answer", categoryKey: "agent-quality", category: "Agent Quality", priority: "medium", priorityLabel: "Medium", status: "resolved", statusLabel: "Resolved", createdAt: ago(60 * 26) },
  { id: "HH-0035", tenantName: "Vertex Digital", title: "How do I export call logs?", categoryKey: "general", category: "General", priority: "low", priorityLabel: "Low", status: "closed", statusLabel: "Closed", createdAt: ago(60 * 50) },
];
