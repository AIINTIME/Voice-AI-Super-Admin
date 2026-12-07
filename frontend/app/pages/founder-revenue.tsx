"use client";

import { useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  Boxes,
  Calendar,
  ChartNoAxesColumn,
  Coins,
  Database,
  Info,
  Phone,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
  Waves,
  Zap,
} from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { currentMonthToDateLabel, DateRangePicker } from "@/app/components/founder/date-range-picker";
import { Card, CardTitle, FilterSelect, Segmented } from "@/app/components/founder/ui";
import { ComparisonBandChart, Donut, HalfDonut, MilestoneAreaChart, StackedBars, TrendLine } from "@/app/components/founder/revenue-usage-charts";
import { TopBar } from "@/app/components/layout/top-bar";
import {
  CALLS_DAILY,
  CHANNELS,
  CLIENT_TOKEN_SAVINGS,
  CLIENT_TOKEN_SAVINGS_TOTAL,
  COST_SAVING_TREND,
  KPIS,
  PLAN_TIERS,
  REVENUE_DAILY,
  SERVICE_COST,
  SERVICE_COST_TOTAL,
  TENANT_FILTERS,
  TOKEN_CONSUMPTION,
  TOKEN_SAVINGS_KPIS,
  TOP_TENANTS,
  USAGE_TREND,
} from "@/app/mockup-data/founder-revenue";

const KPI_STYLE = {
  green: { tile: "bg-[#E3F6EC] text-[#1E9E5A]", glow: "from-white to-[#DDF3E7]" },
  violet: { tile: "bg-[#F0E8FD] text-[#8B5CF6]", glow: "from-white to-[#EFE8FB]" },
  blue: { tile: "bg-[#E4EEFD] text-[#4A83E8]", glow: "from-white to-[#E9F1FD]" },
  orange: { tile: "bg-[#FDEBDD] text-[#F27B2B]", glow: "from-white to-[#FDEFE4]" },
} as const;

const KPI_ICON: Record<string, typeof Wallet> = {
  revenue: Wallet,
  tenants: Users,
  calls: Phone,
  llm: Waves,
  tokensSaved: Database,
  costSaved: Coins,
  cacheHit: Zap,
  requestsAvoided: Boxes,
};

const PLAN_STYLE: Record<string, string> = {
  Enterprise: "bg-[#D4EEDF] text-[#1F6B47]",
  Business: "bg-[#DDE8FB] text-[#2C4F9E]",
  Professional: "bg-[#DDE8FB] text-[#2C4F9E]",
  Pro: "bg-[#EBDDFB] text-[#6B3FB3]",
};

const PLAN_TIER_BAR: Record<string, string> = {
  Enterprise: "#1E9E5A",
  Growth: "#6C9BF2",
  Starter: "#C4A2F5",
  Pilot: "#FBAE45",
};

const fmtK = (v: number) => (v === 0 ? "0" : `${v} K`);
const fmtM = (v: number) => (v === 0 ? "0" : `${v} M`);
const fmtL = (v: number) => (v === 0 ? "₹0" : Number.isInteger(v) ? `₹${v} L` : `₹${v.toFixed(2)} L`);

/** Founder > Revenue & Usage. Sample data only (app/mockup-data/founder-revenue.ts); the filters do not change it yet. */
export default function FounderRevenuePage() {
  const t = useT();
  const [range, setRange] = useState<string>(currentMonthToDateLabel());
  const [tenant, setTenant] = useState<string>("All Tenants");
  const [trend, setTrend] = useState<"revenue" | "usage">("revenue");
  const [usageMetric, setUsageMetric] = useState<"calls" | "minutes" | "tokens">("calls");
  const usage = USAGE_TREND[usageMetric];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("founder.revenueUsage.title", "Revenue & Usage")}
        subtitle={t("founder.revenueUsage.subtitle", "Track revenue performance, product usage and business growth across all tenants.")}
        icon={<ChartNoAxesColumn size={24} strokeWidth={2.2} className="text-[#1E9E5A]" />}
        actions={
          <>
            <DateRangePicker label={t("founder.revenueUsage.range", "Date range")} value={range} onChange={setRange} icon={<Calendar size={16} className="text-[#1E9E5A]" aria-hidden="true" />} />
            <FilterSelect label={t("founder.revenueUsage.tenants", "Tenants")} value={tenant} onChange={setTenant} options={TENANT_FILTERS} />
          </>
        }
      />
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-4">
        <div className="flex flex-col gap-4">
          {/* KPI row */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {KPIS.map((k) => {
              const s = KPI_STYLE[k.tone];
              const Icon = KPI_ICON[k.id];
              return (
                <div key={k.id} className={cn("rounded-[22px] bg-gradient-to-b p-5 shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]", s.glow)}>
                  <div className="flex items-center gap-4">
                    <span className={cn("flex h-[56px] w-[56px] shrink-0 items-center justify-center rounded-2xl shadow-[0_6px_16px_rgba(0,0,0,0.06)]", s.tile)}>
                      <Icon size={26} strokeWidth={1.9} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 text-[14px] text-ink-muted">
                        {t(`founder.revenueUsage.kpi.${k.id}`, k.label)}
                        <Info size={13} strokeWidth={1.8} aria-hidden="true" />
                      </p>
                      <div className="flex items-center justify-between gap-2">
                        <p className="whitespace-nowrap font-display text-[26px] font-bold leading-tight tracking-[-0.02em] text-ink">
                          {k.value}
                          {k.unit && <span className="ml-1.5 text-[22px]">{k.unit}</span>}
                        </p>
                        <span className="flex shrink-0 items-center gap-1 rounded-full bg-[#CDEFDB] px-2.5 py-1 text-[12.5px] font-semibold text-[#1B7A47]">
                          <TrendingUp size={12} aria-hidden="true" />
                          {k.delta}
                        </span>
                      </div>
                    </div>
                  </div>
                  <p className="mt-2 text-right text-[13px] text-ink-muted">{t("founder.revenueUsage.vsPrevious", "vs previous 30 days")}</p>
                </div>
              );
            })}
          </div>

          {/* Revenue trend — full width for a clear, prominent read */}
          <Card>
            <CardTitle
              action={
                <Segmented
                  label={t("founder.revenueUsage.trendView", "Trend view")}
                  value={trend}
                  onChange={setTrend}
                  options={[
                    { key: "revenue", label: t("founder.revenueUsage.revenue", "Revenue") },
                    { key: "usage", label: t("founder.revenueUsage.usage", "Usage") },
                  ]}
                />
              }
            >
              {t("founder.revenueUsage.revenueTrend", "Revenue Trend")}
            </CardTitle>
            {trend === "revenue" ? (
              <TrendLine values={REVENUE_DAILY} ticks={[0, 10, 20, 30, 40, 50]} format={fmtL} label="Revenue per day, last 30 days" />
            ) : (
              <TrendLine values={CALLS_DAILY} ticks={[0, 30, 60, 90, 120, 150]} format={fmtK} label="Calls per day, last 30 days" />
            )}
          </Card>

          {/* Channel donut, service cost donut, plan tiers */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            <Card>
              <CardTitle>{t("founder.revenueUsage.byChannel", "Usage by Channel")}</CardTitle>
              <div className="flex flex-col items-center justify-center gap-5 py-2">
                <Donut slices={CHANNELS} total="4.28 L" caption={t("founder.revenueUsage.totalCalls", "Total Calls")} />
                <ul className="flex w-full flex-col gap-3">
                  {CHANNELS.map((c) => (
                    <li key={c.label} className="flex items-center gap-2.5 text-[13.5px] text-ink">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} aria-hidden="true" />
                      <span className="flex-1 truncate">{c.label}</span>
                      <span className="font-semibold">{c.share}%</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>
            <Card>
              <CardTitle>{t("founder.revenueUsage.serviceCost", "Service Cost Breakdown")}</CardTitle>
              <div className="flex flex-col items-center justify-center gap-2 py-2">
                <HalfDonut slices={SERVICE_COST} total={SERVICE_COST_TOTAL} caption={t("founder.revenueUsage.totalCost", "Total Cost")} />
                <ul className="flex w-full flex-col gap-3">
                  {SERVICE_COST.map((c) => (
                    <li key={c.label} className="flex items-center gap-2.5 text-[13.5px] text-ink">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} aria-hidden="true" />
                      <span className="flex-1 truncate">{c.label}</span>
                      <span className="font-semibold">{c.share}%</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>
            <Card>
              <CardTitle>{t("founder.revenueUsage.planTier", "Revenue by Plan Tier")}</CardTitle>
              <p className="-mt-2 mb-3 text-[12.5px] text-ink-muted">{t("founder.revenueUsage.planTierNote", "Tenant counts only. No names.")}</p>
              <ul className="flex flex-col gap-4">
                {PLAN_TIERS.map((p) => (
                  <li key={p.plan}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[14px] font-semibold text-ink">
                        {p.plan} <span className="font-normal text-ink-muted">· {p.tenants} tenants</span>
                      </span>
                      <span className="shrink-0 font-display text-[15px] font-bold text-ink">{p.revenue}</span>
                    </div>
                    <div className="mt-2 h-[7px] overflow-hidden rounded-full bg-[#E9F1EC]" role="progressbar" aria-label={p.plan} aria-valuenow={p.shareOfRevenue} aria-valuemin={0} aria-valuemax={100}>
                      <div className="h-full rounded-full" style={{ width: `${p.shareOfRevenue}%`, backgroundColor: PLAN_TIER_BAR[p.plan] }} />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[12.5px] text-ink-muted">
                      <span>{p.shareOfRevenue}% of revenue</span>
                      <span className="font-semibold text-[#1B7A47]">{p.delta} vs previous</span>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          {/* Top tenants + usage trend */}
          <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
            <Card>
              <CardTitle
                action={
                  <button type="button" className="flex items-center gap-1.5 text-[14px] font-semibold text-[#1E9E5A] hover:underline">
                    {t("founder.revenueUsage.viewAll", "View All")}
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                }
              >
                {t("founder.revenueUsage.topTenants", "Top Tenants by Revenue")}
              </CardTitle>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-[13.5px] text-ink">
                  <thead>
                    <tr className="bg-[#F1F6F3] text-[12.5px] font-semibold text-ink">
                      <th className="rounded-l-lg px-3 py-2.5">{t("founder.revenueUsage.col.tenant", "Tenant")}</th>
                      <th className="px-3 py-2.5">{t("founder.revenueUsage.col.plan", "Plan")}</th>
                      <th className="px-3 py-2.5 text-right">{t("founder.revenueUsage.col.revenue", "Revenue (Last 30 Days)")}</th>
                      <th className="px-3 py-2.5 text-right">{t("founder.revenueUsage.col.usage", "Usage (Calls)")}</th>
                      <th className="rounded-r-lg px-3 py-2.5 text-right">{t("founder.revenueUsage.col.change", "Change")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {TOP_TENANTS.map((row) => (
                      <tr key={row.name} className="border-b border-[#E9F1EC] last:border-0">
                        <td className="px-3 py-3">
                          <span className="flex items-center gap-2.5 font-medium">
                            <span className="flex h-6 w-6 items-center justify-center rounded-full text-[9.5px] font-bold text-white" style={{ background: row.color }} aria-hidden="true">
                              {row.initials}
                            </span>
                            {row.name}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <span className={cn("rounded-full px-3 py-1 text-[12px] font-semibold", PLAN_STYLE[row.plan])}>{row.plan}</span>
                        </td>
                        <td className="px-3 py-3 text-right font-semibold">{row.revenue}</td>
                        <td className="px-3 py-3 text-right">{row.usage}</td>
                        <td className="px-3 py-3 text-right">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#DDF3E7] px-2.5 py-1 text-[12px] font-semibold text-[#1B7A47]">
                            <TrendingUp size={11} aria-hidden="true" />
                            {row.change}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            <Card>
              <CardTitle
                action={
                  <Segmented
                    label={t("founder.revenueUsage.usageMetric", "Usage metric")}
                    value={usageMetric}
                    onChange={setUsageMetric}
                    options={[
                      { key: "calls", label: t("founder.revenueUsage.calls", "Calls") },
                      { key: "minutes", label: t("founder.revenueUsage.minutes", "Minutes") },
                      { key: "tokens", label: t("founder.revenueUsage.aiTokens", "AI Tokens") },
                    ]}
                  />
                }
              >
                {t("founder.revenueUsage.usageTrend", "Usage Trend")}
              </CardTitle>
              <StackedBars inbound={usage.inbound} outbound={usage.outbound} max={usage.max} label={`${usageMetric} per day, last 30 days`} />
              <ul className="mt-2 flex justify-center gap-8 text-[13.5px] text-ink">
                <li className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-[3px] bg-[#1E9E5A]" aria-hidden="true" />
                  {usage.legend[0]}
                </li>
                <li className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-[3px] bg-[#86E3B4]" aria-hidden="true" />
                  {usage.legend[1]}
                </li>
              </ul>
            </Card>
          </div>

          {/* AI Token Optimization & Cost Savings */}
          <Card>
            <div className="mb-4 flex items-start gap-3.5">
              <span className="flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-2xl bg-gradient-to-b from-[#E3F6EC] to-[#CDEFDB] text-[#1E9E5A] shadow-[0_6px_16px_rgba(0,0,0,0.06)]">
                <Sparkles size={22} strokeWidth={1.9} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-[18px] font-bold tracking-[-0.01em] text-ink">
                  {t("founder.revenueUsage.tokenOpt.title", "AI Token Optimization & Cost Savings")}
                </h2>
                <p className="mt-0.5 text-[13.5px] text-ink-muted">
                  {t("founder.revenueUsage.tokenOpt.subtitle", "Smarter responses through intelligent caching — lower token usage, lower cost and higher profitability.")}
                </p>
              </div>
            </div>

            {/* Stat tiles */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {TOKEN_SAVINGS_KPIS.map((k) => {
                const s = KPI_STYLE[k.tone];
                const Icon = KPI_ICON[k.id];
                return (
                  <div key={k.id} className="rounded-2xl border border-[#E3EEE7] bg-white p-4 shadow-[0_2px_8px_rgba(41,123,85,0.05)]">
                    <div className="flex items-center gap-3">
                      <span className={cn("flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl", s.tile)}>
                        <Icon size={20} strokeWidth={1.9} aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] text-ink-muted">{t(`founder.revenueUsage.tokenOpt.kpi.${k.id}`, k.label)}</p>
                        <p className="font-display text-[22px] font-bold leading-tight tracking-[-0.02em] text-ink">{k.value}</p>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      {"note" in k && k.note ? <span className="truncate text-[12px] text-ink-muted">{k.note}</span> : <span />}
                      {"delta" in k && k.delta && (
                        <span className="flex shrink-0 items-center gap-1 rounded-full bg-[#CDEFDB] px-2.5 py-1 text-[12px] font-semibold text-[#1B7A47]">
                          <TrendingUp size={11} aria-hidden="true" />
                          {k.delta}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Token consumption — full width so the two series and their labels stay legible */}
            <div className="mt-4 rounded-2xl border border-[#E3EEE7] bg-white p-4 shadow-[0_2px_8px_rgba(41,123,85,0.05)]">
              <CardTitle>{t("founder.revenueUsage.tokenOpt.consumption", "Token Consumption : Actual vs Without Caching")}</CardTitle>
              <div className="grid gap-5 lg:grid-cols-[1fr_260px] lg:items-center">
                <div>
                  <ComparisonBandChart
                    baseline={{ values: TOKEN_CONSUMPTION.withoutCaching, color: "#8FB9A0", badge: fmtM(TOKEN_CONSUMPTION.withoutCaching.at(-1)!) }}
                    actual={{ values: TOKEN_CONSUMPTION.actual, color: "#1E9E5A", badge: fmtM(TOKEN_CONSUMPTION.actual.at(-1)!) }}
                    ticks={[0, 6, 12, 18, 24, 30]}
                    format={fmtM}
                    label="Daily token consumption, actual vs without caching"
                  />
                  <ul className="mt-2 flex flex-wrap justify-center gap-6 text-[13px] text-ink">
                    <li className="flex items-center gap-2">
                      <svg width="16" height="8" aria-hidden="true"><line x1="0" y1="4" x2="16" y2="4" stroke="#8FB9A0" strokeWidth="2.2" strokeDasharray="4 3" strokeLinecap="round" /></svg>
                      {t("founder.revenueUsage.tokenOpt.withoutCaching", "Without Caching (Estimated)")}
                    </li>
                    <li className="flex items-center gap-2">
                      <svg width="16" height="8" aria-hidden="true"><line x1="0" y1="4" x2="16" y2="4" stroke="#1E9E5A" strokeWidth="2.6" strokeLinecap="round" /></svg>
                      {t("founder.revenueUsage.tokenOpt.actual", "Actual Consumption")}
                    </li>
                  </ul>
                </div>
                <div className="flex items-center gap-3 rounded-xl bg-[#EDF7F1] px-4 py-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#CDEFDB] text-[#1B7A47]">
                    <ArrowDownRight size={20} strokeWidth={2} aria-hidden="true" />
                  </span>
                  <p className="text-[13px] leading-tight text-ink">
                    <span className="block font-display text-[19px] font-bold text-[#1B7A47]">{TOKEN_CONSUMPTION.lowerPercent}</span>
                    {t("founder.revenueUsage.tokenOpt.lowerNote", "Lower token usage due to caching")}
                  </p>
                </div>
              </div>
            </div>

            {/* Cost-saving trend + client-wise savings */}
            <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
              <div className="rounded-2xl border border-[#E3EEE7] bg-white p-4 shadow-[0_2px_8px_rgba(41,123,85,0.05)]">
                <CardTitle>{t("founder.revenueUsage.tokenOpt.costTrend", "Cost-Saving Trend")}</CardTitle>
                <MilestoneAreaChart values={COST_SAVING_TREND} ticks={[0, 0.4, 0.8, 1.2, 1.6]} format={fmtL} label="Cumulative cost saved per day" />
              </div>

              <div className="rounded-2xl border border-[#E3EEE7] bg-white p-4 shadow-[0_2px_8px_rgba(41,123,85,0.05)]">
                <CardTitle
                  action={
                    <button type="button" className="flex items-center gap-1.5 text-[13.5px] font-semibold text-[#1E9E5A] hover:underline">
                      {t("founder.revenueUsage.viewAll", "View All")}
                      <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  }
                >
                  {t("founder.revenueUsage.tokenOpt.clientSavings", "Client-wise Token Savings (Top 3)")}
                </CardTitle>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[280px] text-left text-[13px] text-ink">
                    <thead>
                      <tr className="bg-[#F1F6F3] text-[11.5px] font-semibold text-ink">
                        <th className="rounded-l-lg px-2.5 py-2">{t("founder.revenueUsage.col.tenant", "Tenant")}</th>
                        <th className="px-2.5 py-2 text-right">{t("founder.revenueUsage.tokenOpt.col.tokens", "Tokens Saved")}</th>
                        <th className="px-2.5 py-2 text-right">{t("founder.revenueUsage.tokenOpt.col.cost", "Cost Saved")}</th>
                        <th className="rounded-r-lg px-2.5 py-2 text-right">{t("founder.revenueUsage.tokenOpt.col.cacheHit", "Cache Hit")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {CLIENT_TOKEN_SAVINGS.map((row) => (
                        <tr key={row.name} className="border-b border-[#E9F1EC]">
                          <td className="px-2.5 py-2.5 font-medium">{row.name}</td>
                          <td className="px-2.5 py-2.5 text-right">{row.tokensSaved}</td>
                          <td className="px-2.5 py-2.5 text-right">{row.costSaved}</td>
                          <td className="px-2.5 py-2.5">
                            <div className="flex items-center justify-end gap-2">
                              <span className="h-[6px] w-10 overflow-hidden rounded-full bg-[#E9F1EC]" role="progressbar" aria-label={`${row.name} cache hit`} aria-valuenow={row.cacheHit} aria-valuemin={0} aria-valuemax={100}>
                                <span className="block h-full rounded-full bg-[#1E9E5A]" style={{ width: `${row.cacheHit}%` }} />
                              </span>
                              <span className="w-10 shrink-0 text-right font-semibold">{row.cacheHit}%</span>
                            </div>
                          </td>
                        </tr>
                      ))}
                      <tr className="font-bold text-ink">
                        <td className="rounded-l-lg bg-[#EDF7F1] px-2.5 py-2.5">{CLIENT_TOKEN_SAVINGS_TOTAL.name}</td>
                        <td className="bg-[#EDF7F1] px-2.5 py-2.5 text-right">{CLIENT_TOKEN_SAVINGS_TOTAL.tokensSaved}</td>
                        <td className="bg-[#EDF7F1] px-2.5 py-2.5 text-right">{CLIENT_TOKEN_SAVINGS_TOTAL.costSaved}</td>
                        <td className="rounded-r-lg bg-[#EDF7F1] px-2.5 py-2.5 text-right">{CLIENT_TOKEN_SAVINGS_TOTAL.cacheHit}%</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
