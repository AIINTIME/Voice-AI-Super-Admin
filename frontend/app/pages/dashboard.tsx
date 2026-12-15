"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { Calendar, Check, ChartLine, Filter, LifeBuoy, Plus, TriangleAlert } from "lucide-react";
import { useLanguage } from "@/app/common/lib/i18n/language-provider";
import { SUPER_ADMIN_SUPPORT_TICKETS_PATH } from "@/app/common/lib/routes";
import { cn } from "@/app/common/lib/utils";
import { GeminiSpark } from "@/app/components/dashboard/gemini-spark";
import { KpiBoard, type KpiVariant } from "@/app/components/dashboard/kpi-board";
import { KpiCard, type KpiView } from "@/app/components/dashboard/kpi-card";
import {
  DASHBOARD_CATALOG, KPI_META, KPI_PREVIEW_SAMPLES, LIVE_KPI_IDS, getLayoutServerSnapshot, getLayoutSnapshot, parseLayout, saveLayout, subscribeLayout,
} from "@/app/components/dashboard/kpi-catalog";
import { useRightDockElement } from "@/app/components/dashboard/right-dock";
import { requestSidebarCollapse } from "@/app/components/dashboard/sidebar-collapse";
import {
  AlertsCard, CardHead, Funnel, RecentTicketsCard, ShareList, TopTenants, TrendChart, fmt, formatCount, niceScale,
  type AlertItem, type FunnelStage, type RecentTicket, type ShareItem, type TenantRank, type TFn, type TrendChartData,
} from "@/app/components/dashboard/widgets";
import {
  PREVIEW_ALERTS, PREVIEW_CHART, PREVIEW_FUNNEL, PREVIEW_MIX, PREVIEW_RECENT, PREVIEW_TOP_TENANTS,
} from "@/app/components/dashboard/preview-data";
import { TopBar } from "@/app/components/layout/top-bar";
import { DateRangePicker } from "@/app/components/founder/date-range-picker";
import { PRIORITY_LABEL, STATUS_LABEL, categoryKey, categoryLabel, listTickets, type TicketRow } from "@/app/components/support/ticket-api";
import { listTenants, type Tenant } from "@/app/components/tenants/tenant-api";
import "@/app/components/dashboard/dashboard.css";

const POLL_MS = 60_000;
const DAY = 86_400_000;
const NO_COMPARISON_DELTA: KpiView["delta"] = { dir: "up", pct: "—", good: true };

// ---- the date range --------------------------------------------------------------------------------

/** The filter starts on "All Time" (no range). The picker offers quick ranges, any start and end day, a month or a year; its clear button returns here. */
const ALL_TIME = "All Time";
interface DayRange { start: Date; end: Date }

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const dateOf = (iso: string | null | undefined): Date | null => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};
/** Whole days from `d` to `today` (0 = today). */
const daysAgo = (d: Date, today: Date) => Math.round((today.getTime() - startOfDay(d).getTime()) / DAY);

type Granularity = "day" | "week" | "month";
interface Buckets {
  gran: Granularity;
  starts: Date[];
  indexOf: (d: Date) => number;
}

/** Splits the last `days` days into columns: days up to a month, weeks up to four months, months beyond that. */
function buildBuckets(days: number, today: Date): Buckets {
  if (days <= 31) {
    const starts = Array.from({ length: days }, (_, i) => addDays(today, -(days - 1 - i)));
    return { gran: "day", starts, indexOf: (d) => { const i = days - 1 - daysAgo(d, today); return i >= 0 && i < days ? i : -1; } };
  }
  if (days <= 120) {
    const n = Math.ceil(days / 7);
    const starts = Array.from({ length: n }, (_, i) => addDays(today, -((n - i) * 7 - 1)));
    return { gran: "week", starts, indexOf: (d) => { const diff = daysAgo(d, today); return diff < 0 || diff >= n * 7 ? -1 : n - 1 - Math.floor(diff / 7); } };
  }
  const first = addDays(today, -(days - 1));
  const base = first.getFullYear() * 12 + first.getMonth();
  const n = today.getFullYear() * 12 + today.getMonth() - base + 1;
  const starts = Array.from({ length: n }, (_, i) => new Date(first.getFullYear(), first.getMonth() + i, 1));
  return { gran: "month", starts, indexOf: (d) => { const i = d.getFullYear() * 12 + d.getMonth() - base; return i >= 0 && i < n ? i : -1; } };
}

const countPerBucket = (dates: (Date | null)[], b: Buckets): number[] => {
  const out = new Array<number>(b.starts.length).fill(0);
  for (const d of dates) {
    if (!d) continue;
    const i = b.indexOf(d);
    if (i >= 0) out[i] += 1;
  }
  return out;
};

/** Running total: everything that existed before the first column, plus each column's additions. */
const cumulative = (perBucket: number[], before: number): number[] => {
  let sum = before;
  return perBucket.map((n) => (sum += n));
};

function pctDelta(now: number, before: number): KpiView["delta"] {
  if (before === 0) return now > 0 ? { dir: "up", pct: "new", good: true } : { dir: "up", pct: "0%", good: true };
  const change = ((now - before) / before) * 100;
  return { dir: change >= 0 ? "up" : "down", pct: `${Math.abs(Math.round(change))}%`, good: change >= 0 };
}

const percent = (num: number, den: number) => (den > 0 ? (num / den) * 100 : 0);
const fmtRate = (n: number) => `${Math.round(n * 10) / 10}%`;

const isOpen = (x: TicketRow) => x.status !== "resolved" && x.status !== "closed";
const isResolved = (x: TicketRow) => x.status === "resolved" || x.status === "closed";

const PRIORITY_COLOR = { urgent: "#ef4444", high: "#f59e0b", medium: "#8b5cf6", low: "#94a3b8" } as const;

const FUNNEL_COLORS = [
  { color: "#2c9764", color2: "#33b877" },
  { color: "#22c55e", color2: "#4ade80" },
  { color: "#8b5cf6", color2: "#a78bfa" },
  { color: "#f59e0b", color2: "#fbbf24" },
];
const FUNNEL_LABELS = [
  { key: "sadash.funnel.registered", fallback: "Registered" },
  { key: "sadash.funnel.verified", fallback: "Verified" },
  { key: "sadash.funnel.active", fallback: "Active" },
  { key: "sadash.funnel.ready", fallback: "Active with Login Set" },
];

/** Super Admin Dashboard: customisable KPI cards and widgets (the same board as the Hi and Hello app's Dashboard), with the
 *  Super Admin's own measures. Tenants and support tickets are real data from the Super Admin API; revenue and platform
 *  usage have no API yet and show a zero state. The layout is saved in this browser only. */
export default function DashboardPage() {
  const { locale, t } = useLanguage();
  const [tenants, setTenants] = useState<Tenant[] | null>(null);
  const [tickets, setTickets] = useState<TicketRow[] | null>(null);
  const [tenantsFailed, setTenantsFailed] = useState(false);
  const [ticketsFailed, setTicketsFailed] = useState(false);
  const [rangeLabel, setRangeLabel] = useState(ALL_TIME);
  const [range, setRange] = useState<DayRange | null>(null); // null = all time
  const [editing, setEditing] = useState(false);
  // The Add KPI panel lives in the shell's right-hand slot, outside this page's card (like the sidebar on the left).
  const dock = useRightDockElement();
  // The layout is saved in this browser. `undefined` = not read yet (server render), so nothing flashes.
  const savedLayout = useSyncExternalStore(subscribeLayout, getLayoutSnapshot, getLayoutServerSnapshot);
  const layoutReady = savedLayout !== undefined;
  const layout = useMemo(() => parseLayout(savedLayout), [savedLayout]);

  // While the Add KPI panel is open the sidebar folds to its icon rail; it springs back when the panel closes.
  useEffect(() => {
    if (!editing) return undefined;
    return requestSidebarCollapse();
  }, [editing]);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      listTenants()
        .then((res) => { if (!cancelled) { setTenants(res); setTenantsFailed(false); } })
        .catch(() => { if (!cancelled) setTenantsFailed(true); });
      listTickets()
        .then((res) => { if (!cancelled) { setTickets(res); setTicketsFailed(false); } })
        .catch(() => { if (!cancelled) setTicketsFailed(true); });
    };
    load();
    const interval = setInterval(load, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  const tenantsLoading = tenants === null && !tenantsFailed;
  const ticketsLoading = tickets === null && !ticketsFailed;
  const scopedTenants = useMemo(() => tenants ?? [], [tenants]);
  const scopedTickets = useMemo(() => tickets ?? [], [tickets]);

  // ---- numbers ---------------------------------------------------------------------------------------
  const todayMs = startOfDay(new Date()).getTime();
  const today = useMemo(() => new Date(todayMs), [todayMs]);
  const stats = useMemo(() => {
    const created = scopedTenants.map((x) => dateOf(x.created_at));
    const ticketDates = scopedTickets.map((x) => dateOf(x.date_created));
    const earliest = [...created, ...ticketDates].filter((d): d is Date => d !== null).reduce<Date | null>((min, d) => (!min || d < min ? d : min), null);
    // A chosen range counts its days from the first to the last (both included) and ends on its last day; all time runs from the first record to today.
    const anchor = range ? range.end : today;
    const days = range ? Math.max(1, Math.round((range.end.getTime() - range.start.getTime()) / DAY) + 1) : Math.max(7, earliest ? daysAgo(earliest, today) + 1 : 7);
    const b = buildBuckets(days, anchor);
    const windowStart = b.starts[0];
    const windowEnd = addDays(anchor, 1);
    const prevStart = addDays(windowStart, -days);
    const inWindow = (d: Date | null) => d !== null && d >= windowStart && d < windowEnd;
    const inPrev = (d: Date | null) => d !== null && d >= prevStart && d < windowStart;
    const beforeWindow = (list: Tenant[]) => list.filter((x) => { const d = dateOf(x.created_at); return !d || d < windowStart; }).length;

    const active = scopedTenants.filter((x) => x.status === "active");
    const inactive = scopedTenants.filter((x) => x.status === "suspended");
    const pending = scopedTenants.filter((x) => x.status === "onboarding");
    const signupsPer = countPerBucket(created, b);
    const open = scopedTickets.filter(isOpen);
    const byTenant = new Map<string, TenantRank>();
    for (const x of scopedTickets) {
      const row = byTenant.get(x.tenant_id) ?? { id: x.tenant_id, name: x.tenant_name, tickets: 0, open: 0 };
      row.tickets += 1;
      if (isOpen(x)) row.open += 1;
      byTenant.set(x.tenant_id, row);
    }
    const byCategory = new Map<string, number>();
    for (const x of scopedTickets) byCategory.set(categoryKey(x.category), (byCategory.get(categoryKey(x.category)) ?? 0) + 1);
    return {
      b, days, active, inactive, pending,
      signupsInRange: created.filter(inWindow).length,
      signupsPrev: created.filter(inPrev).length,
      signupsPer,
      totalTrend: cumulative(signupsPer, beforeWindow(scopedTenants)),
      activeTrend: cumulative(countPerBucket(active.map((x) => dateOf(x.created_at)), b), beforeWindow(active)),
      inactiveTrend: cumulative(countPerBucket(inactive.map((x) => dateOf(x.created_at)), b), beforeWindow(inactive)),
      ticketsPer: countPerBucket(ticketDates, b),
      closedPer: countPerBucket(scopedTickets.filter(isResolved).map((x) => dateOf(x.date_created)), b),
      urgentPer: countPerBucket(scopedTickets.filter((x) => x.priority === "urgent").map((x) => dateOf(x.date_created)), b),
      ticketsInRange: ticketDates.filter(inWindow).length,
      open,
      urgentOpen: open.filter((x) => x.priority === "urgent").length,
      highOpen: open.filter((x) => x.priority === "high").length,
      resolved: scopedTickets.filter(isResolved).length,
      ranks: [...byTenant.values()],
      categories: [...byCategory.entries()].sort((a, c) => c[1] - a[1]),
    };
  }, [scopedTenants, scopedTickets, range, today]);

  const kpiLabel = (id: string): string => {
    const label = KPI_META[id].label;
    return t(label.key, label.fallback);
  };
  const kpiDescription = (id: string): string => {
    const d = KPI_META[id].description;
    return t(d.key, d.fallback);
  };

  const total = scopedTenants.length;
  const ranked = [...stats.ranks].sort((a, b) => b.tickets - a.tickets)[0];

  // One ready-to-draw KPI per catalogue entry; the board shows the ones the Super Admin placed on the page.
  const makeView = (id: string, patch: Partial<KpiView> = {}): KpiView => ({
    key: id,
    label: kpiLabel(id),
    icon: KPI_META[id].icon,
    color: KPI_META[id].color,
    design: KPI_META[id].design,
    value: "—",
    delta: NO_COMPARISON_DELTA,
    trend: [0, 0],
    ...patch,
  });
  const live: Record<string, KpiView> = {
    totalTenants: makeView("totalTenants", {
      value: formatCount(total),
      caption: fmt(t("sadash.kpi.newInRange", "{n} new in this period"), { n: formatCount(stats.signupsInRange) }),
      segments: [
        { label: t("sadash.status.active", "Active"), value: stats.active.length, color: "#22c55e" },
        { label: t("sadash.status.verifying", "Verifying"), value: stats.pending.length, color: "#f59e0b" },
        { label: t("sadash.status.inactive", "Inactive"), value: stats.inactive.length, color: "#ef4444" },
      ],
      noSpark: true,
      loading: tenantsLoading,
    }),
    activeTenants: makeView("activeTenants", {
      value: formatCount(stats.active.length),
      caption: fmt(t("sadash.kpi.shareOfAll", "{pct} of all tenants"), { pct: fmtRate(percent(stats.active.length, total)) }),
      trend: stats.activeTrend,
      loading: tenantsLoading,
    }),
    activationRate: makeView("activationRate", {
      value: fmtRate(percent(stats.active.length, total)),
      caption: fmt(t("sadash.kpi.activeOfTotal", "{a} of {n} tenants"), { a: formatCount(stats.active.length), n: formatCount(total) }),
      loading: tenantsLoading,
    }),
    newSignups: makeView("newSignups", {
      value: formatCount(stats.signupsInRange),
      delta: range === null ? NO_COMPARISON_DELTA : pctDelta(stats.signupsInRange, stats.signupsPrev),
      trend: stats.signupsPer,
      loading: tenantsLoading,
    }),
    inactiveTenants: makeView("inactiveTenants", {
      value: formatCount(stats.inactive.length),
      caption: stats.inactive.length > 0 ? t("sadash.kpi.cannotLogin", "Cannot log in right now") : t("sadash.kpi.allCanLogin", "Every tenant can log in"),
      people: stats.inactive.map((x) => x.name),
      noSpark: true,
      loading: tenantsLoading,
    }),
    openTickets: makeView("openTickets", {
      value: formatCount(stats.open.length),
      caption: fmt(t("sadash.kpi.raisedInRange", "{n} raised in this period"), { n: formatCount(stats.ticketsInRange) }),
      segments: (["urgent", "high", "medium", "low"] as const).map((p) => ({
        label: PRIORITY_LABEL[p], value: stats.open.filter((x) => x.priority === p).length, color: PRIORITY_COLOR[p],
      })),
      noSpark: true,
      loading: ticketsLoading,
    }),
    urgentTickets: makeView("urgentTickets", {
      value: formatCount(stats.urgentOpen),
      caption: stats.highOpen > 0 ? fmt(t("sadash.kpi.urgentHigh", "{n} high priority"), { n: formatCount(stats.highOpen) }) : t("sadash.kpi.noHigh", "No high priority tickets"),
      noSpark: true,
      loading: ticketsLoading,
    }),
    resolutionRate: makeView("resolutionRate", {
      value: fmtRate(percent(stats.resolved, scopedTickets.length)),
      caption: fmt(t("sadash.kpi.resolvedOf", "{a} of {n} tickets"), { a: formatCount(stats.resolved), n: formatCount(scopedTickets.length) }),
      loading: ticketsLoading,
    }),
    topTicketTenant: makeView("topTicketTenant", {
      value: ranked ? ranked.name : "—",
      caption: ranked ? fmt(t("sadash.kpi.topTicketCount", "{n} tickets"), { n: formatCount(ranked.tickets) }) : t("sadash.kpi.noTickets", "No tickets yet"),
      noSpark: true,
      textValue: true,
      loading: ticketsLoading,
    }),
    ticketCategories: makeView("ticketCategories", {
      value: formatCount(stats.categories.length),
      caption: t("sadash.kpi.categoriesCaption", "Categories in use"),
      chips: stats.categories.map(([key]) => categoryLabel(key)),
      noSpark: true,
      loading: ticketsLoading,
    }),
    pendingVerification: makeView("pendingVerification", {
      value: formatCount(stats.pending.length),
      caption: stats.pending.length > 0 ? t("sadash.kpi.pendingCaption", "Waiting for approval") : t("sadash.kpi.nothingWaiting", "Nothing waiting"),
      people: stats.pending.map((x) => x.name),
      noSpark: true,
      loading: tenantsLoading,
    }),
  };
  // What a KPI shows when it is added but has no live data behind it yet: a blank zero state.
  const noData = t("sadash.kpi.noData", "No data yet");
  const zeroPatch: Record<string, Partial<KpiView>> = {
    revenue: { value: "₹ 0", caption: noData },
    platformCalls: { value: "0", caption: noData },
    llmTokens: { value: "0", caption: noData },
  };
  const kpiViews: Record<string, KpiView> = Object.fromEntries(
    Object.keys(KPI_META).filter((id) => KPI_META[id].zone === "kpi").map((id) => [id, LIVE_KPI_IDS.has(id) ? live[id] : makeView(id, zeroPatch[id])])
  );

  // The Add KPI panel previews every KPI with SAMPLE numbers, so people can see what they are adding. These never reach the page.
  const previewView = (id: string): KpiView => {
    const sample = KPI_PREVIEW_SAMPLES[id];
    return makeView(id, {
      value: sample.value,
      delta: sample.delta,
      trend: sample.trend,
      noSpark: sample.noSpark,
      textValue: sample.textValue,
      chips: sample.chips,
      segments: sample.segments,
      people: sample.people,
      caption: sample.caption ? fmt(t(sample.caption.key, sample.caption.fallback), sample.caption.params) : undefined,
    });
  };

  const renderKpiCard = (id: string, variant: KpiVariant) => {
    const view = variant === "preview" ? previewView(id) : kpiViews[id];
    if (!view) return null;
    return (
      <KpiCard
        kpi={view}
        label={kpiLabel(id)}
        vsYesterday={t("sadash.kpi.vsPrevious", "vs. previous period")}
        rangeTotal={t("sadash.kpi.rangeTotal", "Selected range total")}
        plain={variant !== "grid"}
      />
    );
  };

  // ---- widgets ---------------------------------------------------------------------------------------
  const chartData = useMemo((): TrendChartData | null => {
    if (tenants === null && tickets === null) return null;
    let { starts } = stats.b;
    let series = [
      { key: "tickets", label: t("sadash.chart.tickets", "New Tickets"), color: "#8b5cf6", values: stats.ticketsPer },
      { key: "closed", label: t("sadash.chart.closed", "Closed Tickets"), color: "#1f9a72", values: stats.closedPer },
      { key: "urgent", label: t("sadash.chart.urgent", "Urgent Tickets"), color: "#ef4444", values: stats.urgentPer },
    ];
    // The chart's maths divides by (points - 1): a single column is padded with an empty one before it.
    if (starts.length === 1) {
      starts = [addDays(starts[0], -1), starts[0]];
      series = series.map((s) => ({ ...s, values: [0, ...s.values] }));
    }
    const labels = starts.map((d) => {
      const monthDay = d.toLocaleDateString(locale, { month: "short", day: "numeric" });
      if (stats.b.gran === "month") return { day: d.toLocaleDateString(locale, { month: "short" }), weekday: String(d.getFullYear()), full: d.toLocaleDateString(locale, { month: "long", year: "numeric" }) };
      if (stats.b.gran === "week") return { day: monthDay, weekday: "", full: fmt(t("sadash.chart.weekOf", "Week of {date}"), { date: monthDay }) };
      return { day: monthDay, weekday: d.toLocaleDateString(locale, { weekday: "short" }) };
    });
    const { yMax, yTicks } = niceScale(Math.max(1, ...series.flatMap((s) => s.values)));
    return { labels, series, yMax, yTicks };
  }, [stats, tenants, tickets, locale, t]);

  const funnelStages: FunnelStage[] = [
    total,
    scopedTenants.filter((x) => x.status !== "onboarding").length,
    stats.active.length,
    stats.active.filter((x) => x.has_password).length,
  ].map((value, i) => ({ label: FUNNEL_LABELS[i].fallback, value, ...FUNNEL_COLORS[i] }));

  const mixItems: ShareItem[] | null = ticketsLoading
    ? null
    : stats.categories.map(([key, count]) => ({ key, label: categoryLabel(key), count, pct: Math.round(percent(count, scopedTickets.length) * 10) / 10 }));

  const recentRows: RecentTicket[] | null = ticketsLoading
    ? null
    : [...scopedTickets]
        .sort((a, b) => (dateOf(b.date_created)?.getTime() ?? 0) - (dateOf(a.date_created)?.getTime() ?? 0))
        .slice(0, 5)
        .map((x) => ({
          id: x.ticket_id, tenantName: x.tenant_name, title: x.title, categoryKey: categoryKey(x.category), category: categoryLabel(x.category),
          priority: x.priority, priorityLabel: PRIORITY_LABEL[x.priority] ?? x.priority,
          status: x.status, statusLabel: STATUS_LABEL[x.status] ?? x.status, createdAt: x.date_created,
        }));

  const alerts: AlertItem[] | null = useMemo(() => {
    if (tenantsLoading || ticketsLoading) return null;
    const out: AlertItem[] = [];
    for (const x of scopedTickets.filter((tk) => isOpen(tk) && tk.priority === "urgent")) {
      out.push({ id: `u-${x.ticket_id}`, kind: "ticket", severity: "High", title: fmt(t("sadash.alert.urgent", "Urgent ticket #{id}"), { id: x.ticket_id }), detail: `${x.tenant_name}: ${x.title}`, time: x.date_created });
    }
    for (const x of scopedTickets.filter((tk) => isOpen(tk) && tk.priority === "high")) {
      out.push({ id: `h-${x.ticket_id}`, kind: "ticket", severity: "Medium", title: fmt(t("sadash.alert.high", "High priority ticket #{id}"), { id: x.ticket_id }), detail: `${x.tenant_name}: ${x.title}`, time: x.date_created });
    }
    for (const x of scopedTenants.filter((tn) => tn.status === "onboarding")) {
      const waitedDays = x.created_at ? daysAgo(new Date(x.created_at), today) : 0;
      out.push({ id: `v-${x.id}`, kind: "verify", severity: waitedDays >= 3 ? "Medium" : "Low", title: t("sadash.alert.verify", "Verification pending"), detail: fmt(t("sadash.alert.verifyDetail", "{name} is waiting for approval"), { name: x.name }), time: x.created_at ?? new Date().toISOString() });
    }
    for (const x of scopedTenants.filter((tn) => tn.status === "suspended")) {
      out.push({ id: `s-${x.id}`, kind: "inactive", severity: "Low", title: t("sadash.alert.inactive", "Tenant is inactive"), detail: fmt(t("sadash.alert.inactiveDetail", "{name} cannot log in"), { name: x.name }), time: x.created_at ?? new Date().toISOString() });
    }
    const rank = { High: 0, Medium: 1, Low: 2 } as const;
    return out.sort((a, b) => rank[a.severity] - rank[b.severity] || new Date(b.time).getTime() - new Date(a.time).getTime());
  }, [scopedTenants, scopedTickets, tenantsLoading, ticketsLoading, t, today]);

  const tenantRanks: TenantRank[] | null = ticketsLoading ? null : stats.ranks;

  // On the page the widgets use real data (or their own empty state); in the Add KPI panel they get sample data so the preview is a full card.
  const renderWidget = (id: string, variant: KpiVariant): ReactNode => {
    const preview = variant === "preview";
    const tt: TFn = t;
    switch (id) {
      case "growthChart": {
        const data = preview ? PREVIEW_CHART : chartData;
        const note = stats.b.gran === "week" ? t("sadash.chart.weekly", "Showing weekly totals") : stats.b.gran === "month" ? t("sadash.chart.monthly", "Showing monthly totals") : "";
        const sub = [t("sadash.chart.sub", "Tickets raised, urgent and closed over the selected period"), note].filter(Boolean).join(" · ");
        return (
          <div className="card card-pad lift">
            <CardHead icon={<ChartLine size={20} />} title={t("sadash.chart.title", "Ticket Activity")} sub={preview ? t("sadash.chart.sub", "Tickets raised, urgent and closed over the selected period") : sub} />
            {data ? (
              <TrendChart data={data} ariaLabel={t("sadash.chart.aria", "Ticket activity chart")} scrollHint={t("sadash.chart.scrollHint", "Swipe sideways to see earlier dates")} />
            ) : tenantsLoading || ticketsLoading ? (
              <div className="chart-wrap"><span className="skel skel-chart" aria-label={t("common.loading", "Loading…")} /></div>
            ) : (
              <p className="chart-error">{t("sadash.chart.error", "Couldn't load chart data.")}</p>
            )}
          </div>
        );
      }
      case "funnel":
        return (
          <div className="card card-pad lift">
            <CardHead icon={<Filter size={20} />} title={t("sadash.funnel.title", "Tenant Onboarding Funnel")} sub={t("sadash.funnel.sub", "From registration to a tenant with a live login")} />
            <Funnel t={tt} stages={preview ? PREVIEW_FUNNEL : funnelStages} labels={FUNNEL_LABELS} />
          </div>
        );
      case "ticketMix":
        return (
          <div className="card card-pad lift">
            <CardHead title={t("sadash.mix.title", "Tickets by Category")} sub={t("sadash.mix.sub", "Share of tickets by category")} />
            <ShareList items={preview ? PREVIEW_MIX : mixItems} emptyText={t("sadash.mix.empty", "No tickets yet.")} loadingText={t("common.loading", "Loading…")} />
          </div>
        );
      case "recentTickets":
        return <RecentTicketsCard rows={preview ? PREVIEW_RECENT : recentRows} viewAllHref={SUPER_ADMIN_SUPPORT_TICKETS_PATH} icon={<LifeBuoy size={20} />} t={tt} />;
      case "topTenants":
        return <TopTenants items={preview ? PREVIEW_TOP_TENANTS : tenantRanks} t={tt} />;
      case "alerts":
        return <AlertsCard alerts={preview ? PREVIEW_ALERTS : alerts} t={tt} />;
      default:
        return null;
    }
  };
  const renderItem = (id: string, variant: KpiVariant): ReactNode => (KPI_META[id]?.zone === "widget" ? renderWidget(id, variant) : renderKpiCard(id, variant));

  const loadFailed = tenantsFailed || ticketsFailed;

  return (
    <div className="sa-page flex min-h-0 flex-1 flex-col">
      <TopBar
        rightClassName="w-full flex-wrap sm:w-auto sm:max-w-full sm:shrink-0 sm:flex-nowrap"
        title={t("sadash.title", "Dashboard")}
        subtitle={t("sadash.subtitle", "Overview of tenants, support and platform health across Hi and Hello.")}
        icon={<GeminiSpark size={32} />}
        actions={
          <>
            <DateRangePicker
              label={t("sadash.date.label", "Date range")}
              value={rangeLabel}
              onChange={setRangeLabel}
              onRange={setRange}
              defaultValue={ALL_TIME}
              rootClassName="min-w-0 flex-1 sm:flex-none"
              className="max-sm:w-full max-sm:min-w-0 max-sm:px-3"
              icon={<Calendar size={16} className="text-[#1E9E5A]" aria-hidden="true" />}
            />
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              aria-expanded={editing}
              aria-haspopup="dialog"
              className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full max-sm:flex-1 max-sm:justify-center max-sm:px-3 bg-gradient-to-br from-[#297b55] via-[#2b9561] to-[#2db46e] px-5 text-[14px] font-semibold text-white shadow-[0_8px_18px_rgba(41,123,85,0.35)] transition hover:brightness-110 active:scale-[0.98]"
            >
              {editing ? <Check size={17} strokeWidth={2.6} /> : <Plus size={17} />}
              {editing ? t("sadash.doneKpi", "Done") : t("sadash.addKpi", "Add KPI")}
            </button>
          </>
        }
      />

      <div className={cn("dashboard-page sa-scroll scrollbar-thin min-h-0 flex-1 overflow-y-auto p-2.5 sm:p-[18px]", editing && "kpi-editing")}>
        {loadFailed && (
          <p role="alert" className="glass-pill mb-3 flex items-center gap-2 rounded-[14px] px-3.5 py-2.5 text-[13px] text-ink">
            <TriangleAlert size={15} className="shrink-0 text-amber-600" aria-hidden="true" />
            {t("sadash.loadFailed", "Some tenant or ticket data could not be loaded. Figures that depend on it may read zero.")}
          </p>
        )}
        {layoutReady && (
          <div className="dash-fit mx-auto w-full max-w-[2400px]">
            <KpiBoard
              catalog={DASHBOARD_CATALOG}
              layout={layout}
              onChange={saveLayout}
              editing={editing}
              dock={dock}
              onClose={() => setEditing(false)}
              labelOf={kpiLabel}
              describeOf={kpiDescription}
              renderCard={renderItem}
              t={t}
            />
          </div>
        )}
      </div>
    </div>
  );
}
