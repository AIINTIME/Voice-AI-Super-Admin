// SAMPLE figures for the previews in the Add KPI panel of Revenue & Usage only. They show what a card will look like once data
// exists. They never reach the page itself, which stays at zero until real billing and usage data are connected. [TO CONFIRM]

import type { KpiView } from "@/app/components/dashboard/kpi-card";
import { PLAN_COLOR } from "@/app/components/founder/revenue-labels";
import { REVENUE_CATALOG } from "@/app/components/founder/revenue-board";
import {
  CHANNELS, COST_SAVING_TREND, PLAN_TIERS, REVENUE_DAILY, SERVICE_COST, SERVICE_COST_TOTAL, TOKEN_CONSUMPTION, TOP_TENANTS,
} from "@/app/mockup-data/founder-revenue";

export const lakh = (v: number) => `₹${v.toFixed(2)} L`;
export const rupees = (v: number) => (v >= 100000 ? lakh(v / 100000) : v >= 1000 ? `₹${(v / 1000).toFixed(1)} K` : `₹${v.toFixed(2)}`);
export const amountOf = (s: string): number => {
  const n = parseFloat(s.replace(/[^0-9.]/g, "")) || 0;
  return /L/.test(s) ? n * 100000 : /M/.test(s) ? n * 1000000 : /K/.test(s) ? n * 1000 : n;
};

export const REVENUE_TOTAL = 42.61; // lakh rupees
export const COST_TOTAL = parseFloat(SERVICE_COST_TOTAL.replace(/[^0-9.]/g, ""));
const CALLS_TOTAL = 4.28; // lakh calls
const TENANTS_TOTAL = PLAN_TIERS.reduce((sum, p) => sum + p.tenants, 0);
const MARGIN = REVENUE_TOTAL - COST_TOTAL;
const REVENUE_PER_CALL = REVENUE_TOTAL / CALLS_TOTAL;
const COST_PER_CALL = COST_TOTAL / CALLS_TOTAL;
const TOP_THREE = TOP_TENANTS.slice(0, 3);
const TOP_THREE_PCT = (TOP_THREE.reduce((sum, row) => sum + amountOf(row.revenue), 0) / (REVENUE_TOTAL * 100000)) * 100;
const CHANNEL_SHORT: Record<string, string> = { "Inbound Calls": "Inbound", "Outbound Calls": "Outbound", "Assist / Transfer": "Assist" };
const CALL_CHANNELS = CHANNELS.filter((c) => c.label in CHANNEL_SHORT);
const CALL_CHANNELS_TOTAL = CALL_CHANNELS.reduce((sum, c) => sum + c.share, 0);
const CACHE_HIT = 32.8;
const TOKENS_USED = 18.4; // million
const TOKENS_SAVED = 5.72;
const UP = (pct: string): KpiView["delta"] => ({ dir: "up", pct, good: true });
const NO_COMPARISON: KpiView["delta"] = { dir: "up", pct: "—", good: true };

/** One sample KPI per catalogue entry, for the panel previews. */
export function buildSampleViews(t: (key: string, fallback: string) => string): Record<string, KpiView> {
  const label = (id: string) => {
    const l = REVENUE_CATALOG.meta[id].label;
    return t(l.key, l.fallback);
  };
  const make = (id: string, patch: Partial<KpiView>): KpiView => ({
    key: id,
    label: label(id),
    icon: REVENUE_CATALOG.meta[id].icon,
    color: REVENUE_CATALOG.meta[id].color,
    design: REVENUE_CATALOG.meta[id].design,
    value: "—",
    delta: NO_COMPARISON,
    trend: [0, 0],
    ...patch,
  });
  const savedDaily = TOKEN_CONSUMPTION.withoutCaching.map((w, i) => w - TOKEN_CONSUMPTION.actual[i]);

  return {
    totalRevenue: make("totalRevenue", { value: lakh(REVENUE_TOTAL), delta: UP("18.4%"), trend: REVENUE_DAILY }),
    grossMargin: make("grossMargin", {
      value: `${((MARGIN / REVENUE_TOTAL) * 100).toFixed(1)}%`,
      delta: UP("2.1%"),
      trend: [],
      segments: [
        { label: t("rev.kpi.margin", "Margin"), value: MARGIN, color: "#22a06b", display: lakh(MARGIN) },
        { label: t("rev.kpi.cost", "Cost"), value: COST_TOTAL, color: "#f59e0b", display: lakh(COST_TOTAL) },
      ],
    }),
    profitPerCall: make("profitPerCall", {
      value: `₹${(REVENUE_PER_CALL - COST_PER_CALL).toFixed(2)}`,
      delta: UP("6.4%"),
      trend: [],
      segments: [
        { label: t("rev.kpi.earned", "Revenue per call"), value: REVENUE_PER_CALL, color: "#0ea5e9", display: `₹${REVENUE_PER_CALL.toFixed(2)}` },
        { label: t("rev.kpi.spent", "Cost per call"), value: COST_PER_CALL, color: "#f59e0b", display: `₹${COST_PER_CALL.toFixed(2)}` },
      ],
    }),
    topTenant: make("topTenant", {
      value: `${TOP_THREE_PCT.toFixed(1)}%`,
      caption: t("rev.kpi.topThreeNote", "of revenue comes from the top 3"),
      trend: [],
      segments: TOP_THREE.map((row) => ({ label: row.name, value: amountOf(row.revenue), color: row.color, display: row.revenue.replace(" ", "") })),
    }),
    revenuePerTenant: make("revenuePerTenant", {
      value: rupees((REVENUE_TOTAL * 100000) / TENANTS_TOTAL),
      delta: UP("11.0%"),
      trend: [],
      segments: PLAN_TIERS.map((p) => {
        const each = amountOf(p.revenue) / p.tenants;
        return { label: p.plan === "Enterprise" ? "Ent." : p.plan, value: each, color: PLAN_COLOR[p.plan], display: rupees(each) };
      }),
    }),
    activeTenants: make("activeTenants", {
      hideFoot: true,
      value: "96",
      trend: [],
      segments: [
        { label: "Active", value: 96, color: "#1E9E5A", display: "96" },
        { label: "On verification", value: 18, color: "#f59e0b", display: "18" },
        { label: "Inactive", value: 12, color: "#ef4444", display: "12" },
      ],
    }),
    totalCalls: make("totalCalls", {
      hideFoot: true,
      value: `${CALLS_TOTAL.toFixed(2)} L`,
      trend: [],
      segments: CALL_CHANNELS.map((c) => ({ label: CHANNEL_SHORT[c.label], value: c.share, color: c.color, display: `${Math.round((c.share / CALL_CHANNELS_TOTAL) * 100)}%` })),
    }),
    llmUsage: make("llmUsage", { hideFoot: true, value: `${TOKENS_USED} M`, trend: [...TOKEN_CONSUMPTION.actual] }),
    serviceCost: make("serviceCost", {
      hideFoot: true,
      value: lakh(COST_TOTAL),
      trend: [],
      segments: SERVICE_COST.map((c) => ({ label: c.label === "Telephony & SIP" ? "Telephony" : c.label === "Other Infra" ? "Other" : c.label, value: c.share, color: c.color, display: lakh((c.share / 100) * COST_TOTAL) })),
    }),
    tokensSaved: make("tokensSaved", {
      value: `${TOKENS_SAVED} M`,
      delta: UP("31.4%"),
      trend: savedDaily,
      segments: [
        { label: t("rev.kpi.withoutCache", "No cache"), value: TOKENS_USED + TOKENS_SAVED, color: "#94a3b8", display: `${(TOKENS_USED + TOKENS_SAVED).toFixed(1)} M` },
        { label: t("rev.kpi.actualUse", "Actual"), value: TOKENS_USED, color: "#2f9a6a", display: `${TOKENS_USED} M` },
      ],
    }),
    costSaved: make("costSaved", { value: lakh(COST_SAVING_TREND[COST_SAVING_TREND.length - 1]), delta: UP("29.7%"), trend: [...COST_SAVING_TREND] }),
    cacheHit: make("cacheHit", {
      value: `${CACHE_HIT}%`,
      delta: UP("3.1%"),
      trend: [],
      segments: [
        { label: t("rev.kpi.fromCache", "From cache"), value: CACHE_HIT, color: "#0ea5e9", display: `${CACHE_HIT}%` },
        { label: t("rev.kpi.toModel", "Sent to model"), value: 100 - CACHE_HIT, color: "#cbd5e1", display: `${(100 - CACHE_HIT).toFixed(1)}%` },
      ],
    }),
  };
}
