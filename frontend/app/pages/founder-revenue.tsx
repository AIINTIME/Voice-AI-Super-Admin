"use client";

import { useState } from "react";
import { ArrowRight, Calendar, ChartNoAxesColumn, Info, Phone, TrendingUp, Users, Wallet, Waves } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { currentMonthToDateLabel, DateRangePicker } from "@/app/components/founder/date-range-picker";
import { Card, CardTitle, FilterSelect, Segmented } from "@/app/components/founder/ui";
import { Donut, StackedBars, TrendLine } from "@/app/components/founder/revenue-charts";
import { TopBar } from "@/app/components/layout/top-bar";
import { CALLS_DAILY, CHANNELS, KPIS, REVENUE_DAILY, TENANT_FILTERS, TOP_TENANTS, USAGE_TREND } from "@/app/mockup-data/founder-revenue";

const KPI_STYLE = {
  green: { icon: Wallet, tile: "bg-[#E3F6EC] text-[#1E9E5A]", glow: "from-white to-[#DDF3E7]" },
  violet: { icon: Users, tile: "bg-[#F0E8FD] text-[#8B5CF6]", glow: "from-white to-[#EFE8FB]" },
  blue: { icon: Phone, tile: "bg-[#E4EEFD] text-[#4A83E8]", glow: "from-white to-[#E9F1FD]" },
  orange: { icon: Waves, tile: "bg-[#FDEBDD] text-[#F27B2B]", glow: "from-white to-[#FDEFE4]" },
} as const;

const PLAN_STYLE: Record<string, string> = {
  Enterprise: "bg-[#D4EEDF] text-[#1F6B47]",
  Business: "bg-[#DDE8FB] text-[#2C4F9E]",
  Pro: "bg-[#EBDDFB] text-[#6B3FB3]",
};

const fmtK = (v: number) => (v === 0 ? "0" : `${v} K`);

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
              const Icon = s.icon;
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

          {/* Revenue trend + channel donut */}
          <div className="grid gap-4 xl:grid-cols-[1.75fr_1fr]">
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
                <TrendLine values={REVENUE_DAILY} ticks={[0, 10, 20, 30, 40, 50]} format={(v) => (v === 0 ? "₹0" : Number.isInteger(v) ? `₹${v} L` : `₹${v.toFixed(2)} L`)} label="Revenue per day, last 30 days" />
              ) : (
                <TrendLine values={CALLS_DAILY} ticks={[0, 30, 60, 90, 120, 150]} format={fmtK} label="Calls per day, last 30 days" />
              )}
            </Card>
            <Card>
              <CardTitle>{t("founder.revenueUsage.byChannel", "Usage by Channel")}</CardTitle>
              <div className="flex flex-wrap items-center justify-center gap-6 py-4">
                <Donut slices={CHANNELS} total="4.28 L" caption={t("founder.revenueUsage.totalCalls", "Total Calls")} />
                <ul className="flex min-w-[190px] flex-col gap-3.5">
                  {CHANNELS.map((c) => (
                    <li key={c.label} className="flex items-center gap-2.5 text-[14px] text-ink">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} aria-hidden="true" />
                      <span className="flex-1">{c.label}</span>
                      <span className="font-semibold">{c.share}%</span>
                    </li>
                  ))}
                </ul>
              </div>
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
        </div>
      </div>
    </div>
  );
}
