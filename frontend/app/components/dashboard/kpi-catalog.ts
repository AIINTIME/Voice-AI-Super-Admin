// Every KPI a Super Admin can place on the Dashboard.
//
// Two separate things, on purpose:
//  - the Add KPI panel shows each KPI with SAMPLE numbers (KPI_PREVIEW_SAMPLES) so people can see what it looks like;
//  - a KPI placed on the page shows REAL data when it is in LIVE_KPI_IDS, and a blank zero state otherwise.
// Sample numbers never reach the page itself.
// Live data today: tenants (GET /api/tenants) and support tickets (GET /api/support/tickets). Revenue and platform usage
// have no API yet, so those KPIs start as a zero state. [TO CONFIRM] with product: the source of billing and usage data.

export type KpiCategory = string;

/** How a small KPI card is drawn. The preview in the panel uses the same design. */
export type KpiDesign =
  | "classic" | "bars" | "ring" | "dark" | "gauge" | "calendar" | "solid" | "progress" | "avatars" | "alert" | "chips" | "spotlight"
  | "composition" | "stack" | "roster"
  // Revenue & Usage: money and usage shapes
  | "area" | "split" | "versus" | "podium" | "columns" | "donut";

/** "kpi" = a small card in the KPI row; "widget" = a large chart or table in the area below it. */
import { fetchLayout, putLayout, signedInAs, type RemoteLayout } from "@/app/components/dashboard/layout-sync";

export type DashboardZone = "kpi" | "widget";

export interface KpiMeta {
  id: string;
  icon: string;
  color: string;
  category: KpiCategory;
  zone: DashboardZone;
  design?: KpiDesign;
  /** Widgets only: share of a row this widget takes by default (percent). */
  basisPct?: number;
  /** Widgets only: takes a full row once the page is narrower than 1360px. */
  fullWhenNarrow?: boolean;
  /** Widgets only: the fixed size in px on a wide screen (1210px of board or more). Every card keeps it wherever it is placed. A board whose widgets have none stays fluid. */
  size?: { w: number; h: number };
  label: { key: string; fallback: string };
  description: { key: string; fallback: string };
}

export const KPI_CATEGORIES: { id: KpiCategory; key: string; fallback: string }[] = [
  { id: "tenants", key: "sadash.kpiCat.tenants", fallback: "Tenants" },
  { id: "support", key: "sadash.kpiCat.support", fallback: "Support" },
  { id: "business", key: "sadash.kpiCat.business", fallback: "Business" },
  { id: "operations", key: "sadash.kpiCat.operations", fallback: "Operations" },
];

export const KPI_CATALOG: KpiMeta[] = [
  {
    id: "totalTenants", icon: "Building2", color: "#2f9a6a", category: "tenants", zone: "kpi", design: "composition",
    label: { key: "sadash.kpi.totalTenants", fallback: "Total Tenants" },
    description: { key: "sadash.kpiDesc.totalTenants", fallback: "Companies registered on the platform." },
  },
  {
    id: "activeTenants", icon: "UserCheck", color: "#22c55e", category: "tenants", zone: "kpi", design: "bars",
    label: { key: "sadash.kpi.activeTenants", fallback: "Active Tenants" },
    description: { key: "sadash.kpiDesc.activeTenants", fallback: "Tenants whose users can log in." },
  },
  {
    id: "activationRate", icon: "Percent", color: "#0ea5e9", category: "tenants", zone: "kpi", design: "ring",
    label: { key: "sadash.kpi.activationRate", fallback: "Activation Rate" },
    description: { key: "sadash.kpiDesc.activationRate", fallback: "Share of tenants that are active." },
  },
  {
    id: "newSignups", icon: "UserPlus", color: "#f59e0b", category: "tenants", zone: "kpi", design: "calendar",
    label: { key: "sadash.kpi.newSignups", fallback: "New Tenants" },
    description: { key: "sadash.kpiDesc.newSignups", fallback: "Tenants registered in the selected period." },
  },
  {
    id: "inactiveTenants", icon: "PowerOff", color: "#ef4444", category: "tenants", zone: "kpi", design: "roster",
    label: { key: "sadash.kpi.inactiveTenants", fallback: "Inactive Tenants" },
    description: { key: "sadash.kpiDesc.inactiveTenants", fallback: "Tenants that cannot log in right now." },
  },
  {
    id: "openTickets", icon: "LifeBuoy", color: "#8b5cf6", category: "support", zone: "kpi", design: "stack",
    label: { key: "sadash.kpi.openTickets", fallback: "Open Tickets" },
    description: { key: "sadash.kpiDesc.openTickets", fallback: "Support tickets not yet resolved or closed." },
  },
  {
    id: "urgentTickets", icon: "TriangleAlert", color: "#ef4444", category: "support", zone: "kpi", design: "alert",
    label: { key: "sadash.kpi.urgentTickets", fallback: "Urgent Tickets" },
    description: { key: "sadash.kpiDesc.urgentTickets", fallback: "Open tickets marked urgent." },
  },
  {
    id: "resolutionRate", icon: "Target", color: "#a855f7", category: "support", zone: "kpi", design: "gauge",
    label: { key: "sadash.kpi.resolutionRate", fallback: "Resolution Rate" },
    description: { key: "sadash.kpiDesc.resolutionRate", fallback: "Share of tickets resolved or closed." },
  },
  {
    id: "topTicketTenant", icon: "Trophy", color: "#f59e0b", category: "support", zone: "kpi", design: "spotlight",
    label: { key: "sadash.kpi.topTicketTenant", fallback: "Most Tickets" },
    description: { key: "sadash.kpiDesc.topTicketTenant", fallback: "Tenant that raised the most tickets." },
  },
  {
    id: "ticketCategories", icon: "Tags", color: "#6366f1", category: "support", zone: "kpi", design: "chips",
    label: { key: "sadash.kpi.ticketCategories", fallback: "Ticket Categories" },
    description: { key: "sadash.kpiDesc.ticketCategories", fallback: "Kinds of issue tenants are raising." },
  },
  {
    id: "revenue", icon: "IndianRupee", color: "#2f9a6a", category: "business", zone: "kpi", design: "solid",
    label: { key: "sadash.kpi.revenue", fallback: "Platform Revenue" },
    description: { key: "sadash.kpiDesc.revenue", fallback: "Revenue billed to tenants." },
  },
  {
    id: "platformCalls", icon: "Phone", color: "#0ea5e9", category: "business", zone: "kpi", design: "bars",
    label: { key: "sadash.kpi.platformCalls", fallback: "Platform Calls" },
    description: { key: "sadash.kpiDesc.platformCalls", fallback: "Calls handled across all tenants." },
  },
  {
    id: "llmTokens", icon: "Waves", color: "#ec4899", category: "business", zone: "kpi", design: "classic",
    label: { key: "sadash.kpi.llmTokens", fallback: "LLM Token Usage" },
    description: { key: "sadash.kpiDesc.llmTokens", fallback: "Tokens used across all tenants." },
  },
  {
    id: "pendingVerification", icon: "ShieldCheck", color: "#14b8a6", category: "operations", zone: "kpi", design: "roster",
    label: { key: "sadash.kpi.pendingVerification", fallback: "Pending Verification" },
    description: { key: "sadash.kpiDesc.pendingVerification", fallback: "Tenants waiting for your approval." },
  },
  // ---- large widgets ----
  {
    id: "growthChart", icon: "Filter", color: "#2f9a6a", category: "support", zone: "widget", size: { w: 1210, h: 380 }, basisPct: 43.24, fullWhenNarrow: true,
    label: { key: "sadash.chart.title", fallback: "Ticket Activity" },
    description: { key: "sadash.chart.sub", fallback: "Tickets raised, urgent and closed over the selected period" },
  },
  {
    id: "funnel", icon: "Filter", color: "#2f9a6a", category: "tenants", zone: "widget", size: { w: 482, h: 300 }, basisPct: 32.43,
    label: { key: "sadash.funnel.title", fallback: "Tenant Onboarding Funnel" },
    description: { key: "sadash.funnel.sub", fallback: "From registration to a tenant with a live login" },
  },
  {
    id: "ticketMix", icon: "Filter", color: "#2f9a6a", category: "support", zone: "widget", size: { w: 360, h: 300 }, basisPct: 24.32,
    label: { key: "sadash.mix.title", fallback: "Tickets by Category" },
    description: { key: "sadash.mix.sub", fallback: "Share of tickets by category" },
  },
  {
    id: "recentTickets", icon: "Filter", color: "#2f9a6a", category: "support", zone: "widget", size: { w: 860, h: 468 }, basisPct: 54.65, fullWhenNarrow: true,
    label: { key: "sadash.recent.title", fallback: "Recent Support Tickets" },
    description: { key: "sadash.recent.sub", fallback: "Latest tickets raised by tenants" },
  },
  {
    id: "topTenants", icon: "Filter", color: "#2f9a6a", category: "support", zone: "widget", size: { w: 340, h: 300 }, basisPct: 23.26,
    label: { key: "sadash.top.title", fallback: "Tenants by Ticket Volume" },
    description: { key: "sadash.top.desc", fallback: "Tenants ranked by tickets raised or still open" },
  },
  {
    id: "alerts", icon: "Filter", color: "#2f9a6a", category: "operations", zone: "widget", size: { w: 336, h: 468 }, basisPct: 22.09,
    label: { key: "sadash.alerts.title", fallback: "Alerts & Exceptions" },
    description: { key: "sadash.alerts.sub", fallback: "Issues across tenants that need your attention." },
  },
];

/** KPIs wired to real data. Every other KPI starts as a zero state when added. */
export const LIVE_KPI_IDS: ReadonlySet<string> = new Set([
  "totalTenants", "activeTenants", "activationRate", "newSignups", "inactiveTenants",
  "openTickets", "urgentTickets", "resolutionRate", "topTicketTenant", "ticketCategories", "pendingVerification",
]);

interface PreviewSample {
  value: string;
  delta: { dir: "up" | "down"; pct: string; good: boolean };
  trend: number[];
  caption?: { key: string; fallback: string; params?: Record<string, string | number> };
  noSpark?: boolean;
  textValue?: boolean;
  chips?: string[];
  segments?: { label: string; value: number; color: string }[];
  people?: string[];
}

const STATUS_SEGMENTS = [
  { label: "Active", value: 104, color: "#22c55e" },
  { label: "Verifying", value: 4, color: "#f59e0b" },
  { label: "Inactive", value: 7, color: "#ef4444" },
];
const PRIORITY_SEGMENTS = [
  { label: "Urgent", value: 3, color: "#ef4444" },
  { label: "High", value: 5, color: "#f59e0b" },
  { label: "Medium", value: 9, color: "#8b5cf6" },
  { label: "Low", value: 6, color: "#94a3b8" },
];

const up = (pct: string) => ({ dir: "up" as const, pct, good: true });

/** SAMPLE data for the Add KPI panel previews only. Not real, not shown on the dashboard. */
export const KPI_PREVIEW_SAMPLES: Record<string, PreviewSample> = {
  totalTenants: {
    value: "115", delta: up("0%"), trend: [0, 0], noSpark: true, segments: STATUS_SEGMENTS,
    caption: { key: "sadash.kpi.newInRange", fallback: "{n} new in this period", params: { n: 9 } },
  },
  activeTenants: { value: "104", delta: up("5%"), trend: [3, 3.6, 3.2, 4.6, 4.2, 5.4, 5.8, 7.2] },
  activationRate: { value: "82.5%", delta: up("3%"), trend: [4.6, 4.9, 4.7, 5.2, 5, 5.5, 5.4, 6.1] },
  newSignups: { value: "9", delta: up("12%"), trend: [4, 3.2, 4.6, 3.8, 5.2, 4.4, 5, 6] },
  inactiveTenants: {
    value: "7", delta: up("0%"), trend: [0, 0], noSpark: true, people: ["Demo Studio", "Tuff Engineering", "Vertex Digital", "Shriram Housing", "Ambuja Cements"],
    caption: { key: "sadash.kpi.cannotLogin", fallback: "Cannot log in right now" },
  },
  openTickets: {
    value: "23", delta: up("0%"), trend: [0, 0], noSpark: true, segments: PRIORITY_SEGMENTS,
    caption: { key: "sadash.kpi.byPriority", fallback: "By priority" },
  },
  urgentTickets: {
    value: "3", delta: up("0%"), trend: [0, 0], noSpark: true,
    caption: { key: "sadash.kpi.urgentHigh", fallback: "{n} high priority", params: { n: 5 } },
  },
  resolutionRate: { value: "76.4%", delta: up("6%"), trend: [3.2, 3.5, 3.4, 4, 3.8, 4.4, 4.3, 5.2] },
  topTicketTenant: {
    value: "Ambuja Cements", delta: up("0%"), trend: [0, 0], noSpark: true, textValue: true,
    caption: { key: "sadash.kpi.topTicketCount", fallback: "{n} tickets", params: { n: 14 } },
  },
  ticketCategories: {
    value: "5", delta: up("0%"), trend: [0, 0], noSpark: true,
    caption: { key: "sadash.kpi.categoriesCaption", fallback: "Categories in use" },
    chips: ["Bug", "Billing", "Feature Request", "Agent Quality", "General"],
  },
  revenue: { value: "₹ 42.6 L", delta: up("18%"), trend: [2.5, 3.4, 3, 4.2, 3.6, 5, 4.6, 7.2] },
  platformCalls: { value: "4.28 L", delta: up("22%"), trend: [3, 3.6, 3.2, 4.6, 4.2, 5.4, 5.8, 7.2] },
  llmTokens: { value: "18.4 M", delta: up("28%"), trend: [3, 4.2, 3.6, 5, 4.4, 5.6, 5.2, 7.4] },
  pendingVerification: {
    value: "4", delta: up("0%"), trend: [0, 0], noSpark: true, people: ["Vertex Digital", "Tuff Engineering", "Demo Studio", "Shriram Housing"],
    caption: { key: "sadash.kpi.pendingCaption", fallback: "Waiting for approval" },
  },
};

export const KPI_META: Record<string, KpiMeta> = Object.fromEntries(KPI_CATALOG.map((m) => [m.id, m]));

/** What a Super Admin sees until they customise the page: six cards and six widgets. */
export const DEFAULT_KPI_IDS = ["totalTenants", "activeTenants", "newSignups", "openTickets", "urgentTickets", "activationRate"];
export const DEFAULT_WIDGET_IDS = ["growthChart", "funnel", "ticketMix", "recentTickets", "topTenants", "alerts"];

export interface DashboardLayout {
  kpis: string[];
  widgets: string[];
  /** Every card in one order, so a small KPI card can sit between large charts (the phone board). Optional: without it, KPIs come first, then charts. */
  order?: string[];
}

export const DEFAULT_LAYOUT: DashboardLayout = { kpis: DEFAULT_KPI_IDS, widgets: DEFAULT_WIDGET_IDS };

/** What a board (the Dashboard, Revenue & Usage) needs to know about its items. */
export interface BoardCatalog {
  items: KpiMeta[];
  categories: { id: string; key: string; fallback: string }[];
  meta: Record<string, KpiMeta>;
}

// ---- persistence (on the server per person, with a copy in this browser) --------------------------------------
// The layout belongs to the signed-in person, so it is kept on the server (sa_ui_preference) and every device shows the same cards. The browser
// keeps a copy so the page opens at once and still works offline. On every page open, tab focus and return to the tab, the server's copy is
// read and, when it differs, replaces the copy. A change made here is sent to the server a moment after it is made.
// An external store, so a page can read it with useSyncExternalStore: the server render sees `undefined` ("not read yet") and the client then swaps
// in the saved layout without a hydration mismatch. A device with no copy also reads `undefined` until the server has answered once (or failed), so
// the default cards never flash before the person's own. One store per board, each with its own storage key and its own name on the server.

const PUSH_DELAY_MS = 700; // wait for a burst of edits (dragging cards) to finish before sending
const RETRY_MS = 10_000; // a save that failed is tried again
const PULL_GAP_MS = 5_000; // do not ask the server again within this time
const ANSWER_WAIT_MS = 6_000; // how long a device with no copy waits for the first answer before it shows the defaults

export function createLayoutStore(storageKey: string, meta: Record<string, KpiMeta>, defaults: DashboardLayout, remoteName?: string) {
  const listeners = new Set<() => void>();
  let memoryRaw: string | null = null; // fallback when localStorage is blocked (private mode, policy)
  const ownerKey = `${storageKey}.owner`;
  // Sync state. `edits` counts changes made here; `sent` is the count the server has. They differ while a change is waiting to go.
  let answered = !remoteName; // the server has answered (or failed) once
  let edits = 0;
  let sent = 0;
  let pushing = false;
  let pulling = false;
  let lastPull = 0;
  let timer: number | undefined;

  const notify = () => listeners.forEach((l) => l());

  const readLocal = (): string | null => {
    try {
      const current = window.localStorage.getItem(storageKey);
      if (current) return current;
    } catch {
      // fall through to the in-memory copy
    }
    return memoryRaw;
  };
  const writeLocal = (raw: string): void => {
    memoryRaw = raw;
    try {
      window.localStorage.setItem(storageKey, raw);
    } catch {
      // keep the in-memory copy
    }
  };
  const clearLocal = (): void => {
    memoryRaw = null;
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // nothing to remove
    }
  };
  const readOwner = (): string | null => {
    try {
      return window.localStorage.getItem(ownerKey);
    } catch {
      return null;
    }
  };
  const writeOwner = (who: string | null): void => {
    if (!who) return;
    try {
      window.localStorage.setItem(ownerKey, who);
    } catch {
      // the owner mark is only a safeguard
    }
  };

  const cleanIds = (value: unknown, zone: DashboardZone, fallback: string[]): string[] => {
    if (!Array.isArray(value)) return fallback;
    const seen = new Set<string>();
    return value.filter((id): id is string => typeof id === "string" && meta[id]?.zone === zone && !seen.has(id) && !!seen.add(id));
  };

  const parse = (raw: string | null | undefined): DashboardLayout => {
    if (!raw) return defaults;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return defaults;
      const obj = parsed as { kpis?: unknown; widgets?: unknown; order?: unknown };
      const base = { kpis: cleanIds(obj.kpis, "kpi", defaults.kpis), widgets: cleanIds(obj.widgets, "widget", defaults.widgets) };
      const order = Array.isArray(obj.order) ? obj.order.filter((id): id is string => typeof id === "string" && !!meta[id]) : undefined;
      return order ? { ...base, order } : base;
    } catch {
      return defaults;
    }
  };

  /** One text for one layout, whatever the key order or an empty `order`, so two copies of the same layout compare equal. */
  const same = (a: string | null, b: string | null): boolean => !!a && !!b && JSON.stringify(parse(a)) === JSON.stringify(parse(b));
  const wire = (layout: DashboardLayout): RemoteLayout => ({ kpis: layout.kpis, widgets: layout.widgets, ...(layout.order ? { order: layout.order } : {}) });

  const getSnapshot = (): string | null | undefined => readLocal() ?? (answered ? null : undefined);
  const getServerSnapshot = (): undefined => undefined;

  /** Sends the latest change. A change made while sending goes in the next round. */
  const flush = async (keepalive = false): Promise<void> => {
    if (!remoteName || pushing || edits === sent) return;
    window.clearTimeout(timer);
    pushing = true;
    const sending = edits;
    try {
      await putLayout(remoteName, wire(parse(readLocal())), keepalive);
      sent = sending;
    } catch {
      timer = window.setTimeout(() => void flush(), RETRY_MS); // offline or signed out: keep the change and try again
      return;
    } finally {
      pushing = false;
    }
    if (edits !== sent) timer = window.setTimeout(() => void flush(), 0);
  };

  /** Reads the server's copy. Never replaces a change that has not been sent. */
  const pull = async (): Promise<void> => {
    if (!remoteName || pulling) return;
    if (edits !== sent) return void flush();
    if (answered && Date.now() - lastPull < PULL_GAP_MS) return;
    pulling = true;
    lastPull = Date.now();
    try {
      const who = signedInAs();
      const answer = await Promise.race([
        fetchLayout(remoteName),
        new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("no answer")), ANSWER_WAIT_MS)),
      ]);
      if (edits !== sent) return; // changed here while waiting: that change wins and goes next
      const local = readLocal();
      const owner = readOwner();
      const other = !!who && !!owner && owner !== who; // the copy in this browser is another person's
      if (answer.value) {
        const raw = JSON.stringify(wire(parse(JSON.stringify(answer.value))));
        if (!same(local, raw) || other) writeLocal(raw);
      } else if (local && other) {
        clearLocal(); // another person's layout must not become this person's
      } else if (local && remoteName && !same(local, JSON.stringify(defaults))) {
        await putLayout(remoteName, wire(parse(local))); // first time on the server: this device's layout becomes the person's
      }
      writeOwner(who);
    } catch {
      // offline, signed out, or the server has no such table yet: keep what this device has
    } finally {
      pulling = false;
      answered = true;
      notify();
    }
  };

  const subscribe = (onChange: () => void): (() => void) => {
    listeners.add(onChange);
    const onStorage = (e: StorageEvent) => {
      if (e.key === storageKey) onChange();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void pull();
    };
    const onLeave = () => void flush(true);
    window.addEventListener("storage", onStorage);
    if (remoteName) {
      window.addEventListener("focus", onVisible);
      window.addEventListener("pagehide", onLeave);
      document.addEventListener("visibilitychange", onVisible);
      void pull();
    }
    return () => {
      listeners.delete(onChange);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("pagehide", onLeave);
      document.removeEventListener("visibilitychange", onVisible);
    };
  };

  const save = (layout: DashboardLayout): void => {
    writeLocal(JSON.stringify(layout));
    writeOwner(signedInAs());
    notify();
    if (!remoteName) return;
    edits += 1;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void flush(), PUSH_DELAY_MS);
  };

  return { subscribe, getSnapshot, getServerSnapshot, parse, save };
}

const dashboardStore = createLayoutStore("hihello.superadmin.dashboard.layout.v1", KPI_META, DEFAULT_LAYOUT, "dashboard-layout");
export const subscribeLayout = dashboardStore.subscribe;
export const getLayoutSnapshot = dashboardStore.getSnapshot;
export const getLayoutServerSnapshot = dashboardStore.getServerSnapshot;
export const parseLayout = dashboardStore.parse;
export const saveLayout = dashboardStore.save;

export const DASHBOARD_CATALOG: BoardCatalog = { items: KPI_CATALOG, categories: KPI_CATEGORIES, meta: KPI_META };
