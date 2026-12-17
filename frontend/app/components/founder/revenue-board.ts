// The board behind Founder > Revenue & Usage: its KPI cards and widgets, the Add KPI panel's categories and the saved layout.
// No billing or usage API exists yet, so every card and widget on this page shows a zero state (see revenue-views in the page).
// [TO CONFIRM] Connect real billing and usage data when the backend exists.

import { createLayoutStore, type BoardCatalog, type DashboardLayout, type KpiMeta } from "@/app/components/dashboard/kpi-catalog";

const CATEGORIES: BoardCatalog["categories"] = [
  { id: "revenue", key: "rev.cat.revenue", fallback: "Revenue" },
  { id: "usage", key: "rev.cat.usage", fallback: "Usage" },
  { id: "cost", key: "rev.cat.cost", fallback: "Cost & Savings" },
  { id: "tenants", key: "rev.cat.tenants", fallback: "Tenants" },
];

const kpi = (id: string, icon: string, color: string, category: string, design: KpiMeta["design"], label: string, description: string): KpiMeta => ({
  id, icon, color, category, zone: "kpi", design, label: { key: `rev.kpi.${id}`, fallback: label }, description: { key: `rev.kpiDesc.${id}`, fallback: description },
});

const widget = (id: string, category: string, label: string, description: string, basisPct: number, fullWhenNarrow = false): KpiMeta => ({
  id, icon: "Filter", color: "#2f9a6a", category, zone: "widget", basisPct, fullWhenNarrow,
  label: { key: `rev.widget.${id}`, fallback: label }, description: { key: `rev.widgetDesc.${id}`, fallback: description },
});

const ITEMS: KpiMeta[] = [
  // Revenue
  kpi("totalRevenue", "IndianRupee", "#2f9a6a", "revenue", "area", "Total Billings", "Amount billed to tenants, with the day-by-day trend."),
  kpi("grossMargin", "Percent", "#22a06b", "revenue", "split", "Gross Margin", "Revenue split into margin kept and the cost of running the services."),
  kpi("profitPerCall", "Coins", "#0ea5e9", "revenue", "versus", "Profit per Call", "What one call earns against what it costs to run."),
  kpi("topTenant", "Trophy", "#f59e0b", "revenue", "podium", "Top Tenants", "The three tenants that bring in the most revenue."),
  kpi("revenuePerTenant", "Wallet", "#8b5cf6", "revenue", "columns", "Revenue per Tenant", "Average revenue per tenant, for each plan tier."),
  // Tenants
  kpi("activeTenants", "Users", "#8b5cf6", "tenants", "donut", "Active Tenants", "Tenants that can log in, with the full split by status."),
  // Usage
  kpi("totalCalls", "Phone", "#0ea5e9", "usage", "donut", "Total Calls", "Calls handled across all tenants, split by channel."),
  kpi("llmUsage", "Waves", "#8b5cf6", "usage", "area", "LLM Usage (Tokens)", "Tokens used across all tenants, with the daily trend."),
  // Cost & Savings
  kpi("serviceCost", "Receipt", "#ef4444", "cost", "split", "Service Cost", "What running the platform costs, split by service."),
  kpi("tokensSaved", "Database", "#2f9a6a", "cost", "versus", "Tokens Saved", "Tokens used against tokens that would be used without caching."),
  kpi("costSaved", "Coins", "#f59e0b", "cost", "area", "Cost Saved", "Money saved by caching, building up day by day."),
  kpi("cacheHit", "Zap", "#0ea5e9", "cost", "split", "Cache Hit Rate", "Questions answered from the cache against those sent to the model."),
  // ---- large widgets ----
  widget("revenueWaterfall", "revenue", "Where Each Rupee Goes", "Revenue, what each service takes, and the margin left", 66.67, true),
  widget("planMatrix", "revenue", "Plan Tier Matrix", "Tenants against revenue per tenant, sized by revenue", 33.33),
  widget("revenueHeatmap", "revenue", "Daily Revenue Heatmap", "Which days earn the most, week by week", 66.67, true),
  widget("concentration", "tenants", "Revenue Concentration", "Top tenants and the share of revenue they add up to", 33.33),
  widget("tenantGrowth", "tenants", "Tenant Growth Ranking", "Revenue growth against the previous 30 days", 33.33),
  widget("callDirection", "usage", "Inbound vs Outbound", "Share of calls by direction, week by week", 33.33),
  widget("cacheByClient", "cost", "Cache Hit by Client", "How often each tenant's questions are answered from the cache", 33.33),
  widget("tokensSavedDaily", "cost", "Daily Tokens Saved", "Tokens the cache saved each day, with the average", 100, true),
];

const META: Record<string, KpiMeta> = Object.fromEntries(ITEMS.map((m) => [m.id, m]));

export const REVENUE_CATALOG: BoardCatalog = { items: ITEMS, categories: CATEGORIES, meta: META };

/** The page starts with six KPI cards and no widgets; the rest wait in the Add KPI panel. */
export const REVENUE_DEFAULT_LAYOUT: DashboardLayout = {
  kpis: ["totalRevenue", "grossMargin", "activeTenants", "totalCalls", "llmUsage", "serviceCost"],
  widgets: [],
};

const store = createLayoutStore("hihello.superadmin.revenue.layout.v4", META, REVENUE_DEFAULT_LAYOUT, "revenue-layout");
export const subscribeRevenueLayout = store.subscribe;
export const getRevenueLayoutSnapshot = store.getSnapshot;
export const getRevenueLayoutServerSnapshot = store.getServerSnapshot;
export const parseRevenueLayout = store.parse;
export const saveRevenueLayout = store.save;
