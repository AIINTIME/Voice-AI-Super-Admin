"use client";

import { useState, type ReactNode } from "react";
import { Activity, Bot, Building2, Calendar, CalendarCheck, CalendarClock, CalendarRange, ChartLine, CircleCheck, IndianRupee, Layers, MapPin, Phone, PhoneForwarded, Repeat, Trash2, Users } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { currentMonthToDateLabel, DateRangePicker } from "@/app/components/founder/date-range-picker";
import { Card, CardTitle, Segmented } from "@/app/components/founder/ui";
import { HealthInfo } from "@/app/components/founder/health-breakdown";
import { PlanConsumption } from "@/app/components/founder/plan-consumption";
import { TenantPicker } from "@/app/components/founder/tenant-picker";
import { Donut, TrendLine } from "@/app/components/founder/revenue-charts";
import { TopBar } from "@/app/components/layout/top-bar";
import { FOUNDER_CLIENT_PORTFOLIO_PATH } from "@/app/common/lib/routes";
import { FOUNDER_CRUMBS, FOUNDER_EXTRA_CRUMB, FounderBreadcrumb } from "@/app/components/super-admin-frame";
import { CLIENT_TENANTS } from "@/app/mockup-data/founder-clients";
import { REVENUE_DAILY } from "@/app/mockup-data/founder-revenue";

const SHAPE = REVENUE_DAILY.map((v) => v / REVENUE_DAILY[REVENUE_DAILY.length - 1]);

/** Five axis steps that cover the peak, in 1, 2 or 5 times a power of ten. */
function niceTicks(peak: number) {
  const raw = peak / 5;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw;
  return Array.from({ length: 6 }, (_, i) => Math.round(step * i * 100) / 100);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Whole days from today to a date written like "12 Mar 2027". Negative once the date has passed. */
function daysUntil(date: string) {
  const [d, m, y] = date.split(" ");
  const end = Date.UTC(Number(y), MONTHS.indexOf(m), Number(d));
  const now = new Date();
  return Math.round((end - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
}

const KPI_TONES = {
  violet: { tile: "bg-[#EFE6FD] text-[#8B5CF6]", glow: "from-[#F4EEFD] to-white" },
  blue: { tile: "bg-[#E2EDFD] text-[#4A83E8]", glow: "from-[#E8F0FD] to-white" },
  green: { tile: "bg-[#DFF4E8] text-[#1E9E5A]", glow: "from-[#E3F6EC] to-white" },
  orange: { tile: "bg-[#FDEBDD] text-[#F27B2B]", glow: "from-[#FDEFE4] to-white" },
  pink: { tile: "bg-[#FDE6EE] text-[#E8467C]", glow: "from-[#FDEAF1] to-white" },
} as const;

function Kpi({ tone, icon, label, value, unit, footer, info }: { tone: keyof typeof KPI_TONES; icon: ReactNode; label: string; value: string; unit?: string; footer?: ReactNode; /** An info button shown after the label. */ info?: ReactNode }) {
  const s = KPI_TONES[tone];
  return (
    <div className={cn("relative min-w-[200px] flex-1 basis-[200px] rounded-[20px] bg-gradient-to-br p-4 shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff] focus-within:z-40", s.glow)}>
      <div className="flex items-start gap-3">
        <span className={cn("flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-2xl shadow-[0_6px_16px_rgba(0,0,0,0.06)]", s.tile)}>{icon}</span>
        <div className="min-w-0">
          <div className={cn("text-[13.5px] text-ink-muted", !info && "truncate")}>{label}{info}</div>
          <p className="whitespace-nowrap font-display text-[24px] font-bold leading-tight tracking-[-0.02em] text-ink">
            {value}
            {unit && <span className="ml-1 text-[20px]">{unit}</span>}
          </p>
        </div>
      </div>
      {footer ? <div className="mt-2 flex justify-end">{footer}</div> : null}
    </div>
  );
}

const DETAIL_ROW = "grid grid-cols-[28px_1fr_auto] items-center gap-3 border-b border-[#EDF3EF] py-3 text-[14px] last:border-0";

/** Founder > Client Portfolio: the whole picture of one tenant. Sample data only; the date range does not change it yet. */
export default function FounderClientPortfolioPage() {
  const t = useT();
  const [tenantId, setTenantId] = useState(CLIENT_TENANTS[0].id);
  const [range, setRange] = useState<string>(currentMonthToDateLabel());
  const [metric, setMetric] = useState<"calls" | "tokens" | "revenue">("calls");
  const c = CLIENT_TENANTS.find((x) => x.id === tenantId) ?? CLIENT_TENANTS[0];

  const peak = c.peak[metric];
  const values = SHAPE.map((s) => Math.round(s * peak * 10) / 10);
  const ticks = niceTicks(peak);
  const unitFormat = (v: number) => {
    const n = Number.isInteger(v) ? String(v) : v.toFixed(1);
    if (v === 0) return metric === "revenue" ? "₹0" : "0";
    return metric === "revenue" ? `₹${n} K` : `${n} K`;
  };
  const totalAgents = c.agents.voice + c.agents.chat + c.agents.other;
  const utilization = (Math.round((c.activeAgents / totalAgents) * 1000) / 10).toFixed(1);
  const healthSegments = Array.from({ length: 7 }, (_, i) => Math.max(0, Math.min(1, (c.health / 100) * 7 - i)));

  return (
    <div className="sa-page flex min-h-0 flex-1 flex-col">
      <TopBar
        breadcrumb={<FounderBreadcrumb home={false} current={t(`founder.crumb.${FOUNDER_CLIENT_PORTFOLIO_PATH}`, FOUNDER_CRUMBS[FOUNDER_CLIENT_PORTFOLIO_PATH])} extra={FOUNDER_EXTRA_CRUMB[FOUNDER_CLIENT_PORTFOLIO_PATH]} />}
        title={t("founder.clientPortfolio.title", "Client Portfolio – Tenant View")}
        icon={<Building2 size={24} strokeWidth={2.2} className="text-[#1E9E5A]" />}
        rightClassName="w-full min-w-0 sm:w-auto sm:max-w-full"
        actions={
          <>
            <div className="glass-pill flex min-h-16 w-full min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-1.5 rounded-[2rem] py-1.5 pl-3 pr-2 sm:w-auto sm:pl-6">
              <span className="hidden text-[16px] font-bold text-ink sm:inline">{t("founder.clientPortfolio.tenant", "Tenant")}</span>
              <TenantPicker bare tenants={CLIENT_TENANTS} value={tenantId} onChange={setTenantId} label={t("founder.clientPortfolio.pickTenant", "Choose a tenant")} />
              <span className={cn("flex h-12 shrink-0 max-sm:w-auto max-sm:px-3 w-[120px] items-center justify-center gap-2 rounded-full text-[15px] font-bold", c.status === "Active" ? "bg-[#CDEFDB] text-[#1B7A47]" : "bg-[#FDEFC9] text-[#9A6A00]")}>
                <span className={cn("h-2.5 w-2.5 rounded-full", c.status === "Active" ? "bg-[#1E9E5A]" : "bg-[#D99A00]")} aria-hidden="true" />
                {c.status}
              </span>
            </div>
            <DateRangePicker className="h-14 min-w-[min(260px,100%)] text-[15px] font-bold" clearClassName="h-14 w-14" label={t("founder.revenueUsage.range", "Date range")} value={range} onChange={setRange} icon={<Calendar size={16} className="text-[#1E9E5A]" aria-hidden="true" />} />
          </>
        }
      />
      <div className="sa-scroll scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2.5 pb-4 pt-2.5 sm:px-4 sm:pt-4">
        <div className="flex flex-col gap-4">
          {/* KPI row */}
          <div className="flex flex-wrap gap-3">
            <Kpi tone="violet" icon={<Bot size={24} strokeWidth={1.9} />} label={t("founder.clientPortfolio.kpi.agents", "Total Agents")} value={String(totalAgents)} />
            <Kpi tone="green" icon={<Phone size={24} strokeWidth={1.9} />} label={t("founder.clientPortfolio.kpi.calls", "Total Calls")} value={c.calls} />
            <Kpi tone="orange" icon={<Layers size={24} strokeWidth={1.9} />} label={t("founder.clientPortfolio.kpi.ai", "AI Usage")} value={`${c.tokensM} M`} unit="tokens" />
            <Kpi tone="violet" icon={<IndianRupee size={24} strokeWidth={1.9} />} label={t("founder.clientPortfolio.kpi.revenue", "Revenue")} value={c.revenue} />
            <Kpi
              tone="pink"
              info={<HealthInfo score={c.health} previous={c.healthPrevious} breakdown={c.healthBreakdown} label={t("founder.clientPortfolio.kpi.healthInfo", "How the Health Score is worked out")} />}
              icon={<Activity size={24} strokeWidth={1.9} />}
              label={t("founder.clientPortfolio.kpi.health", "Health Score")}
              value={`${c.health}%`}
              footer={
                <div className="flex w-full gap-1" role="img" aria-label={`${c.health}%`}>
                  {healthSegments.map((f, i) => (
                    <span key={i} className="h-[14px] flex-1 overflow-hidden rounded-[3px] bg-[#E6EFEA]">
                      <span className="block h-full bg-[#1E9E5A]" style={{ width: `${f * 100}%` }} />
                    </span>
                  ))}
                </div>
              }
            />
          </div>

          {/* Usage trend + call volume */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.7fr_1fr]">
            <Card>
              <CardTitle
                action={
                  <Segmented
                    label={t("founder.clientPortfolio.trendView", "Trend view")}
                    value={metric}
                    onChange={setMetric}
                    options={[
                      { key: "calls", label: t("founder.revenueUsage.calls", "Calls") },
                      { key: "tokens", label: t("founder.revenueUsage.aiTokens", "AI Tokens") },
                      { key: "revenue", label: t("founder.revenueUsage.revenue", "Revenue") },
                    ]}
                  />
                }
              >
                {t("founder.revenueUsage.usageTrend", "Usage Trend")}
              </CardTitle>
              <TrendLine values={values} ticks={ticks} format={unitFormat} label={`${metric} per day for ${c.name}`} />
            </Card>
            <Card>
              <CardTitle>{t("founder.clientPortfolio.volume", "Call Volume by Type")}</CardTitle>
              <div className="flex flex-wrap items-center justify-center gap-6 py-4">
                <Donut slices={c.channels} total={c.calls} caption={t("founder.revenueUsage.totalCalls", "Total Calls")} />
                <ul className="flex min-w-[min(190px,100%)] flex-col gap-3.5">
                  {c.channels.map((ch) => (
                    <li key={ch.label} className="flex items-center gap-2.5 text-[14px] text-ink">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: ch.color }} aria-hidden="true" />
                      <span className="flex-1">{ch.label}</span>
                      <span className="font-semibold">{ch.share}%</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>
          </div>

          {/* Agents, plan, details */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Card>
              <CardTitle>{t("founder.clientPortfolio.agents", "Agent Performance Summary")}</CardTitle>
              <ul>
                {[
                  { icon: Bot, label: "Total Deployed Agents", value: String(totalAgents) },
                  { icon: ChartLine, label: "Active Agents (30 Days)", value: String(c.activeAgents) },
                  { icon: Trash2, label: "Deleted Agents", value: String(c.deletedAgents) },
                  { icon: Phone, label: "Calls Handled by AI", value: c.calls },
                  { icon: CircleCheck, label: "Call Success Rate", value: `${c.successRate}%` },
                  { icon: PhoneForwarded, label: "Calls Transferred to Human Agent", value: c.humanTransfers },
                ].map(({ icon: Icon, label, value }) => (
                  <li key={label} className="grid grid-cols-[28px_1fr_auto] items-center gap-3 border-b border-[#EDF3EF] py-3 text-[14px]">
                    <Icon size={18} className="text-[#1E9E5A]" aria-hidden="true" />
                    <span>{t(`founder.clientPortfolio.perf.${label}`, label)}</span>
                    <span className="font-semibold">{value}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex items-center justify-between rounded-xl bg-[#DDF3E7] px-4 py-3.5 text-[15px] font-bold text-ink">
                <span>{t("founder.clientPortfolio.utilization", "Agent Utilization")}</span>
                <span className="text-[#1B7A47]">{utilization}%</span>
              </div>
            </Card>
            <Card>
              <CardTitle>{t("founder.clientPortfolio.details", "Tenant Details")}</CardTitle>
              <dl>
                {[
                  { icon: Calendar, label: "Onboarded On", value: c.since },
                  { icon: CalendarCheck, label: "Subscription Date", value: c.subscribedOn },
                  { icon: CalendarClock, label: "Renewal Date", value: c.renewsOn },
                  {
                    icon: CalendarRange,
                    label: "Plan Period",
                    value: (() => {
                      const left = daysUntil(c.renewsOn);
                      return (
                        <span className="flex flex-col items-end leading-snug">
                          <span>{c.subscribedOn} to {c.renewsOn}</span>
                          <span className={cn("text-[12.5px] font-medium", left < 0 ? "text-[#C2410C]" : left <= 60 ? "text-[#B45309]" : "text-[#1B7A47]")}>
                            {left < 0 ? `Expired ${-left} days ago` : left === 0 ? "Ends today" : `${left} days left`}
                          </span>
                        </span>
                      );
                    })(),
                  },
                  { icon: Repeat, label: "Billing Cycle", value: c.billingCycle },
                  { icon: Users, label: "Plan Type", value: c.plan },
                  { icon: Layers, label: "Industry", value: c.industry },
                  { icon: MapPin, label: "Region", value: c.region },
                ].map(({ icon: Icon, label, value }) => (
                  <div key={label} className={DETAIL_ROW}>
                    <Icon size={18} className="text-ink-muted" aria-hidden="true" />
                    <dt className="text-ink-muted">{t(`founder.clientPortfolio.d.${label}`, label)}</dt>
                    <dd className="text-right font-semibold text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>

          <PlanConsumption
            tenant={c}
            totalAgents={totalAgents}
            labels={{
              title: t("founder.clientPortfolio.plan", "Plan & Consumption"),
              plan: t("founder.clientPortfolio.currentPlan", "Current Plan"),
              users: t("founder.clientPortfolio.licensedUsers", "Licensed Users"),
              seats: t("founder.clientPortfolio.agentSeats", "Agent Seats"),
              models: t("founder.clientPortfolio.modelUsage", "Model-wise Usage"),
              tts: t("founder.clientPortfolio.ttsUsage", "TTS-wise Usage"),
              stt: t("founder.clientPortfolio.sttUsage", "STT-wise Usage"),
              last30: t("founder.clientPortfolio.last30", "(Last 30 Days)"),
              overview: t("founder.clientPortfolio.consumption", "Consumption Overview"),
              llm: t("founder.clientPortfolio.totalLlm", "Total LLM Tokens"),
              ttsMin: t("founder.clientPortfolio.totalTts", "Total TTS Minutes"),
              sttMin: t("founder.clientPortfolio.totalStt", "Total STT Minutes"),
              topModel: t("founder.clientPortfolio.topModel", "Top Model"),
              topTts: t("founder.clientPortfolio.topTts", "Top TTS"),
              topStt: t("founder.clientPortfolio.topStt", "Top STT"),
            }}
          />
        </div>
      </div>
    </div>
  );
}
