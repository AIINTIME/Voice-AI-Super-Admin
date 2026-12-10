"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { Calendar, ChartNoAxesColumn, Check, Plus } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { KpiBoard, type KpiVariant } from "@/app/components/dashboard/kpi-board";
import { KpiCard, type KpiView } from "@/app/components/dashboard/kpi-card";
import { useRightDockElement } from "@/app/components/dashboard/right-dock";
import { requestSidebarCollapse } from "@/app/components/dashboard/sidebar-collapse";
import { currentMonthToDateLabel, DateRangePicker } from "@/app/components/founder/date-range-picker";
import {
  REVENUE_CATALOG, getRevenueLayoutServerSnapshot, getRevenueLayoutSnapshot, parseRevenueLayout, saveRevenueLayout, subscribeRevenueLayout,
} from "@/app/components/founder/revenue-board";
import { CALL_CHANNELS, PLAN_COLOR, PLAN_NAMES, SERVICES } from "@/app/components/founder/revenue-labels";
import { buildSampleViews } from "@/app/components/founder/revenue-sample";
import { renderRevenueSampleWidget } from "@/app/components/founder/revenue-sample-widgets";
import { renderRevenueWidget } from "@/app/components/founder/revenue-widgets";
import { TopBar } from "@/app/components/layout/top-bar";
import { TENANT_DB_STATUS_LABEL, listTenants, type Tenant, type TenantDbStatus } from "@/app/components/tenants/tenant-api";
import "@/app/components/dashboard/dashboard.css";

// ---- zero state --------------------------------------------------------------------------------------
// There is no billing or usage API yet, so every card starts at zero. Each card keeps its own design and groups
// (plans, services, channels) so it fills in as soon as real data is connected. [TO CONFIRM]

const NO_COMPARISON: KpiView["delta"] = { dir: "up", pct: "—", good: true };
const zero = (label: string, color: string, display: string) => ({ label, value: 0, color, display });

const STATUS_COLOR: Record<TenantDbStatus, string> = { active: "#1E9E5A", onboarding: "#f59e0b", suspended: "#ef4444" };
const POLL_MS = 60_000;

/** One ready-to-draw KPI per catalogue entry. Active Tenants is the only live one (real tenants from the Super Admin API);
 *  `tenants` is null until the first answer arrives. Everything else is zero until billing and usage data exist. */
function buildViews(t: (key: string, fallback: string) => string, tenants: Tenant[] | null): Record<string, KpiView> {
  const label = (id: string) => {
    const l = REVENUE_CATALOG.meta[id].label;
    return t(l.key, l.fallback);
  };
  const noData = t("rev.kpi.noData", "No data yet");
  const make = (id: string, patch: Partial<KpiView> = {}): KpiView => ({
    key: id,
    label: label(id),
    icon: REVENUE_CATALOG.meta[id].icon,
    color: REVENUE_CATALOG.meta[id].color,
    design: REVENUE_CATALOG.meta[id].design,
    value: "0",
    delta: NO_COMPARISON,
    trend: [0, 0],
    hideFoot: true,
    ...patch,
  });

  return {
    totalRevenue: make("totalRevenue", { value: "₹0", hideFoot: false, caption: noData }),
    grossMargin: make("grossMargin", {
      value: "0%",
      hideFoot: false,
      caption: noData,
      segments: [zero(t("rev.kpi.margin", "Margin"), "#22a06b", "₹0"), zero(t("rev.kpi.cost", "Cost"), "#f59e0b", "₹0")],
    }),
    profitPerCall: make("profitPerCall", {
      value: "₹0",
      hideFoot: false,
      caption: noData,
      segments: [zero(t("rev.kpi.earned", "Revenue per call"), "#0ea5e9", "₹0"), zero(t("rev.kpi.spent", "Cost per call"), "#f59e0b", "₹0")],
    }),
    topTenant: make("topTenant", { value: "0%", hideFoot: false, caption: t("rev.kpi.topThreeNote", "of revenue comes from the top 3"), segments: [] }),
    revenuePerTenant: make("revenuePerTenant", {
      value: "₹0",
      hideFoot: false,
      caption: noData,
      segments: PLAN_NAMES.map((p) => zero(p === "Enterprise" ? "Ent." : p, PLAN_COLOR[p], "₹0")),
    }),
    activeTenants: make("activeTenants", {
      value: String((tenants ?? []).filter((x) => x.status === "active").length),
      loading: tenants === null,
      segments: (["active", "onboarding", "suspended"] as TenantDbStatus[]).map((st) => {
        const n = (tenants ?? []).filter((x) => x.status === st).length;
        return { label: TENANT_DB_STATUS_LABEL[st], value: n, color: STATUS_COLOR[st], display: String(n) };
      }),
    }),
    totalCalls: make("totalCalls", { segments: CALL_CHANNELS.map((c) => zero(c.label, c.color, "0%")) }),
    llmUsage: make("llmUsage", { value: "0 M" }),
    serviceCost: make("serviceCost", { value: "₹0", segments: SERVICES.map((c) => zero(c.label, c.color, "₹0")) }),
    tokensSaved: make("tokensSaved", {
      value: "0 M",
      hideFoot: false,
      caption: noData,
      segments: [zero(t("rev.kpi.withoutCache", "No cache"), "#94a3b8", "0 M"), zero(t("rev.kpi.actualUse", "Actual"), "#2f9a6a", "0 M")],
    }),
    costSaved: make("costSaved", { value: "₹0", hideFoot: false, caption: noData }),
    cacheHit: make("cacheHit", {
      value: "0%",
      hideFoot: false,
      caption: noData,
      segments: [zero(t("rev.kpi.fromCache", "From cache"), "#0ea5e9", "0%"), zero(t("rev.kpi.toModel", "Sent to model"), "#cbd5e1", "0%")],
    }),
  };
}

/** Founder > Revenue & Usage. The same customisable board as the Dashboard. There is no billing or usage API yet, so every card
 *  and widget shows a zero state; the date range does not change anything yet. The layout is saved in this browser only. */
export default function FounderRevenuePage() {
  const t = useT();
  const [range, setRange] = useState<string>(currentMonthToDateLabel());
  const [editing, setEditing] = useState(false);
  const dock = useRightDockElement();
  const savedLayout = useSyncExternalStore(subscribeRevenueLayout, getRevenueLayoutSnapshot, getRevenueLayoutServerSnapshot);
  const layoutReady = savedLayout !== undefined;
  const layout = useMemo(() => parseRevenueLayout(savedLayout), [savedLayout]);

  // While the Add KPI panel is open the sidebar folds to its icon rail; it springs back when the panel closes.
  useEffect(() => {
    if (!editing) return undefined;
    return requestSidebarCollapse();
  }, [editing]);

  // Real tenants for the Active Tenants card, refreshed every minute. If the call fails the card reads zero.
  const [tenants, setTenants] = useState<Tenant[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      listTenants()
        .then((res) => { if (!cancelled) setTenants(res); })
        .catch(() => { if (!cancelled) setTenants((prev) => prev ?? []); });
    };
    load();
    const interval = setInterval(load, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);
  const views = useMemo(() => buildViews(t, tenants), [t, tenants]);
  // The Add KPI panel previews each card with sample numbers so people can see what they are adding. They never reach the page.
  const sampleViews = useMemo(() => buildSampleViews(t), [t]);
  const labelOf = (id: string) => {
    const l = REVENUE_CATALOG.meta[id].label;
    return t(l.key, l.fallback);
  };
  const describeOf = (id: string) => {
    const d = REVENUE_CATALOG.meta[id].description;
    return t(d.key, d.fallback);
  };

  const renderItem = (id: string, variant: KpiVariant): ReactNode => {
    if (REVENUE_CATALOG.meta[id]?.zone === "widget") return variant === "preview" ? renderRevenueSampleWidget(id, t) : renderRevenueWidget(id, t);
    const view = variant === "preview" ? sampleViews[id] : views[id];
    if (!view) return null;
    return (
      <KpiCard
        kpi={view}
        label={labelOf(id)}
        vsYesterday={t("rev.kpi.vsPrevious", "vs previous 30 days")}
        rangeTotal={t("rev.kpi.rangeTotal", "Selected range total")}
        plain={variant !== "grid"}
      />
    );
  };

  return (
    <div className="sa-page flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("founder.revenueUsage.title", "Revenue & Usage")}
        subtitle={t("founder.revenueUsage.subtitle", "Track revenue performance, product usage and business growth across all tenants.")}
        icon={<ChartNoAxesColumn size={24} strokeWidth={2.2} className="text-[#1E9E5A]" />}
        rightClassName="max-sm:w-full max-sm:flex-nowrap sm:max-w-full sm:shrink-0"
        actions={
          <>
            <DateRangePicker rootClassName="min-w-0 flex-1 sm:flex-none" className="max-sm:w-full max-sm:min-w-0 max-sm:px-3" label={t("founder.revenueUsage.range", "Date range")} value={range} onChange={setRange} icon={<Calendar size={16} className="text-[#1E9E5A]" aria-hidden="true" />} />
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              aria-expanded={editing}
              aria-haspopup="dialog"
              className="inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-gradient-to-br from-[#297b55] via-[#2b9561] to-[#2db46e] px-5 text-[14px] font-semibold text-white shadow-[0_8px_18px_rgba(41,123,85,0.35)] transition hover:brightness-110 active:scale-[0.98]"
            >
              {editing ? <Check size={17} strokeWidth={2.6} /> : <Plus size={17} />}
              {editing ? t("sadash.doneKpi", "Done") : t("sadash.addKpi", "Add KPI")}
            </button>
          </>
        }
      />

      <div className={`dashboard-page sa-scroll scrollbar-thin min-h-0 flex-1 overflow-y-auto p-2.5 sm:p-[18px]${editing ? " kpi-editing" : ""}`}>
        {layoutReady && (
          // dash-fit: the board's columns follow this box's width (dashboard.css), as on the Dashboard.
          <div className="dash-fit mx-auto w-full max-w-[2400px]">
            <KpiBoard
              catalog={REVENUE_CATALOG}
              layout={layout}
              onChange={saveRevenueLayout}
              editing={editing}
              dock={dock}
              onClose={() => setEditing(false)}
              labelOf={labelOf}
              describeOf={describeOf}
              renderCard={renderItem}
              t={t}
            />
          </div>
        )}
      </div>
    </div>
  );
}
