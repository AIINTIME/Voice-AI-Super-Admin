"use client";

import { useState, type ReactNode } from "react";
import { Calendar, CalendarDays, CircleCheck, Coins, Database, Layers, Package, Percent, PiggyBank, Target, Timer, Users, Wallet, type LucideIcon } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { DateRangePicker } from "@/app/components/founder/date-range-picker";
import { Donut } from "@/app/components/founder/revenue-charts";
import { LineChart, Sparkline } from "@/app/components/founder/ue-charts";
import { Card, CardTitle } from "@/app/components/founder/ui";
import { TopBar } from "@/app/components/layout/top-bar";
import {
  CAC, COST_BREAKDOWN, COST_L, CM_DAILY, CM_TARGET, LTV, PAYBACK, PER_USER, REVENUE_L, TARGET_PROGRESS, UE_KPIS, UE_TABLE, type UeKpiRow,
} from "@/app/mockup-data/founder-unit-economics";

const TONES = {
  green: { tile: "bg-[#DFF4E8] text-[#1E9E5A]", glow: "from-[#E3F6EC] to-white", line: "#1E9E5A" },
  violet: { tile: "bg-[#EFE6FD] text-[#8B5CF6]", glow: "from-[#F1EAFD] to-white", line: "#A56EEF" },
  blue: { tile: "bg-[#E2EDFD] text-[#4A83E8]", glow: "from-[#E6F0FD] to-white", line: "#4A9BF5" },
  orange: { tile: "bg-[#FDEBDD] text-[#F27B2B]", glow: "from-[#FDEFE2] to-white", line: "#F7B731" },
} as const;

const KPI_ICONS: Record<string, LucideIcon> = { costPerMin: Timer, marginPerMin: Coins, savings: PiggyBank, totalCost: Wallet };
const USER_ICONS: Record<string, LucideIcon> = { arpu: Package, variable: Database, contribution: Layers, margin: Percent };
const PROGRESS_ICONS: Record<string, LucideIcon> = { revenue: Wallet, users: Users, cm: Percent };

const rupee = new Intl.NumberFormat("en-IN");

/** A change pill. The arrow shows the direction; the colour shows whether that move is good for the business. */
function Delta({ text, up, good }: { text: string; up: boolean; good: boolean }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold", good ? "bg-[#CDEFDB] text-[#1B7A47]" : "bg-[#FBD5D5] text-[#B42318]")}>
      <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true" className={up ? undefined : "rotate-180"}>
        <path d="M5 1 L9.5 9 L0.5 9 Z" fill="currentColor" />
      </svg>
      {text}
    </span>
  );
}

function IconTile({ icon: Icon, tone, size = 48 }: { icon: LucideIcon; tone: keyof typeof TONES; size?: number }) {
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-2xl shadow-[0_6px_16px_rgba(0,0,0,0.06)]", TONES[tone].tile)} style={{ width: size, height: size }}>
      <Icon size={size * 0.48} strokeWidth={1.9} aria-hidden="true" />
    </span>
  );
}

function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <ul className="mb-1 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-[12.5px] text-ink">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-2">
          <span className={cn("h-2.5 w-2.5 rounded-full", i.dashed && "border border-[#BFD9C9]")} style={{ background: i.dashed ? "#fff" : i.color }} aria-hidden="true" />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

const fmtValue = (kind: UeKpiRow["kind"], v: number) =>
  kind === "rupee" ? `₹${rupee.format(v)}` : kind === "percent" ? `${v.toFixed(1)}%` : kind === "ratio" ? `${v.toFixed(1)}×` : `${v.toFixed(1)} months`;

/** The gap to target, in the unit that suits the row: percent for rupee rows, points, times, or months. */
function gap(row: UeKpiRow) {
  const d = row.current - row.target;
  const sign = d >= 0 ? "+" : "-";
  const a = Math.abs(d);
  const text = row.kind === "rupee" ? `${sign}${((a / row.target) * 100).toFixed(1)}%` : row.kind === "percent" ? `${sign}${a.toFixed(1)} pp` : row.kind === "ratio" ? `${sign}${a.toFixed(1)}×` : `${sign}${a.toFixed(1)} months`;
  const onTrack = row.better === "higher" ? row.current >= row.target : row.current <= row.target;
  return { text, up: d >= 0, onTrack };
}

function Section({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("grid grid-cols-1 gap-4", className)}>{children}</div>;
}

/** Founder > Unit Economics & Targets. Sample data only (app/mockup-data/founder-unit-economics.ts); the date range does not change it yet. */
export default function FounderUnitEconomicsPage() {
  const t = useT();
  const [range, setRange] = useState<string>("Last 30 Days");
  const ltvCac = LTV / CAC;
  const rows = UE_TABLE.map((r) => ({ r, g: gap(r) }));
  const allOnTrack = rows.every((x) => x.g.onTrack);

  return (
    <div className="sa-page flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("founder.unitEconomics.title", "Unit Economics & Targets")}
        subtitle={t("founder.unitEconomics.subtitle", "Health of unit economics and progress against business targets.")}
        icon={<Wallet size={22} strokeWidth={2} className="text-[#1E9E5A]" />}
        rightClassName="max-sm:w-full sm:max-w-full sm:shrink-0"
        actions={<DateRangePicker label={t("founder.unitEconomics.range", "Date range")} value={range} onChange={setRange} defaultValue="Last 30 Days" icon={<Calendar size={16} className="text-[#1E9E5A]" aria-hidden="true" />} />}
      />
      <div className="sa-scroll scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2.5 pb-4 pt-2.5 sm:px-4 sm:pt-4">
        <div className="flex flex-col gap-4">
          {/* Headline cards */}
          <Section className="sm:grid-cols-2 xl:grid-cols-4">
            {UE_KPIS.map((k) => {
              const tone = TONES[k.tone];
              return (
                <div key={k.id} className={cn("flex flex-col overflow-hidden rounded-[22px] bg-gradient-to-br shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]", tone.glow)}>
                  <div className="flex items-start gap-3.5 px-5 pt-5">
                    <IconTile icon={KPI_ICONS[k.id]} tone={k.tone} size={52} />
                    <div className="min-w-0">
                      <p className="text-[14px] leading-snug text-ink-muted">{t(`founder.unitEconomics.kpi.${k.id}`, k.label)}</p>
                      <p className="whitespace-nowrap font-display text-[28px] font-bold leading-tight tracking-[-0.02em] text-ink">{k.value}</p>
                      {k.sub && <p className="text-[12.5px] font-semibold text-ink">{k.sub}</p>}
                    </div>
                  </div>
                  <div className="flex justify-end px-5 pt-1">
                    <Delta text={k.delta} up={k.up} good={k.good} />
                  </div>
                  <div className="mt-1">
                    <Sparkline values={k.spark} color={tone.line} label={`${k.label} trend`} />
                  </div>
                </div>
              );
            })}
          </Section>

          {/* Margin trend + cost breakdown */}
          <Section className="xl:grid-cols-[1.7fr_1fr]">
            <Card>
              <CardTitle>{t("founder.unitEconomics.cmTrend", "Contribution Margin Trend")}</CardTitle>
              <Legend items={[{ label: "Contribution Margin (%)", color: "#1E9E5A" }, { label: `Target (${CM_TARGET}%)`, color: "#fff", dashed: true }]} />
              <LineChart series={[{ values: CM_DAILY, color: "#1E9E5A", badge: `${CM_DAILY[CM_DAILY.length - 1]}%` }]} ticks={[40, 50, 60, 70, 80]} format={(v) => `${v}%`} target={CM_TARGET} label="Contribution margin per day, last 30 days" />
            </Card>
            <Card>
              <CardTitle>
                {t("founder.unitEconomics.costBreakdown", "Cost Breakdown")} <span className="text-[13px] font-medium text-ink-muted">(per Revenue ₹)</span>
              </CardTitle>
              <div className="flex flex-wrap items-center justify-center gap-6 py-3">
                <Donut slices={COST_BREAKDOWN} total="₹1.00" caption="Revenue" />
                <ul className="flex min-w-[min(210px,100%)] flex-1 flex-col gap-3.5">
                  {COST_BREAKDOWN.map((c) => (
                    <li key={c.label} className="flex items-center gap-2.5 text-[13.5px] text-ink">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} aria-hidden="true" />
                      <span className="flex-1">{c.label}</span>
                      <span className="font-semibold">{c.share}%</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>
          </Section>

          {/* Per active user */}
          <Card>
            <CardTitle>
              {t("founder.unitEconomics.perUser", "Unit Economics")} <span className="text-[13px] font-medium text-ink-muted">(per Active User / per Month)</span>
            </CardTitle>
            <div className="grid gap-y-5 sm:grid-cols-2 xl:grid-cols-4 xl:divide-x xl:divide-[#E4EFE8]">
              {PER_USER.map((p, i) => (
                <div key={p.id} className={cn("flex items-center gap-4", i > 0 && "xl:pl-6", i < PER_USER.length - 1 && "xl:pr-4")}>
                  <IconTile icon={USER_ICONS[p.id]} tone={p.id === "arpu" ? "green" : "violet"} size={50} />
                  <div className="min-w-0">
                    <p className="text-[13px] text-ink-muted">{p.label}</p>
                    <p className="whitespace-nowrap font-display text-[26px] font-bold leading-tight tracking-[-0.02em] text-ink">{p.value}</p>
                    <div className="mt-1 flex justify-end">
                      <Delta text={p.delta} up={p.up} good={p.good} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* LTV vs CAC + payback */}
          <Section className="xl:grid-cols-[1.4fr_1fr]">
            <Card>
              <CardTitle>{t("founder.unitEconomics.ltvCac", "LTV vs CAC")}</CardTitle>
              <div className="flex flex-wrap items-center gap-5">
                <div className="flex min-w-[min(260px,100%)] flex-1 flex-col gap-4">
                  {[
                    { label: "LTV (12 Months)", value: LTV, color: "#1E9E5A" },
                    { label: "CAC", value: CAC, color: "#A56EEF" },
                  ].map((b) => (
                    <div key={b.label}>
                      <p className="text-[12.5px] text-ink">{b.label}</p>
                      <div className="mt-1 flex items-center gap-3">
                        <div className="h-[10px] flex-1 overflow-hidden rounded-full bg-[#E6EAEA]" role="progressbar" aria-label={b.label} aria-valuenow={b.value} aria-valuemin={0} aria-valuemax={Math.round(LTV * 1.45)}>
                          <div className="h-full rounded-full" style={{ width: `${(b.value / (LTV * 1.45)) * 100}%`, background: b.color }} />
                        </div>
                        <span className="w-[70px] text-right text-[14px] font-semibold text-ink">₹{rupee.format(b.value)}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex h-[110px] w-[150px] shrink-0 flex-col items-center justify-center rounded-2xl bg-[#DFF4E8]">
                  <p className="text-[12.5px] text-ink-muted">LTV / CAC</p>
                  <p className="font-display text-[34px] font-bold leading-tight text-ink">{ltvCac.toFixed(1)}×</p>
                </div>
              </div>
            </Card>
            <Card className="relative overflow-hidden">
              <CardTitle>{t("founder.unitEconomics.payback", "Payback Period")}</CardTitle>
              <svg viewBox="0 0 300 80" preserveAspectRatio="none" aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[70px] w-full">
                <path d="M0 50 C 60 20, 110 80, 170 48 S 270 30, 300 44 L300 80 L0 80 Z" fill="#DFF4E8" opacity="0.7" />
              </svg>
              <div className="relative flex flex-wrap items-center justify-between gap-3 py-2">
                <div className="flex items-center gap-4">
                  <IconTile icon={CalendarDays} tone="green" size={54} />
                  <p className="font-display text-[28px] font-bold leading-tight text-ink">{PAYBACK.value}</p>
                </div>
                <Delta text={PAYBACK.delta} up={PAYBACK.up} good={PAYBACK.good} />
              </div>
            </Card>
          </Section>

          {/* Revenue vs cost + target progress */}
          <Section className="xl:grid-cols-[1.7fr_1fr]">
            <Card>
              <CardTitle>{t("founder.unitEconomics.revCost", "Revenue vs Cost Trend")}</CardTitle>
              <Legend items={[{ label: "Revenue", color: "#1E9E5A" }, { label: "Total Cost", color: "#A56EEF" }]} />
              <LineChart
                series={[
                  { values: REVENUE_L, color: "#1E9E5A", badge: `₹${REVENUE_L[REVENUE_L.length - 1].toFixed(2)} L` },
                  { values: COST_L, color: "#A56EEF", badge: `₹${COST_L[COST_L.length - 1].toFixed(2)} L` },
                ]}
                ticks={[0, 3, 6, 9, 12, 15]}
                format={(v) => (v === 0 ? "₹0" : `₹${v} L`)}
                label="Revenue and total cost per day, last 30 days"
              />
            </Card>
            <Card>
              <CardTitle>
                {t("founder.unitEconomics.targetProgress", "Target Progress")} <span className="text-[13px] font-medium text-ink-muted">(MTD)</span>
              </CardTitle>
              <ul className="flex flex-col gap-6 pt-3">
                {TARGET_PROGRESS.map((p) => (
                  <li key={p.id} className="flex items-center gap-4">
                    <IconTile icon={PROGRESS_ICONS[p.id]} tone={p.tone} size={48} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
                        <span className="font-medium text-ink">{p.label}</span>
                        <span className="whitespace-nowrap text-ink-muted">
                          {p.actual} / {p.target}
                        </span>
                      </div>
                      <div className="mt-1.5 h-[10px] overflow-hidden rounded-full bg-[#E6EAEA]" role="progressbar" aria-label={p.label} aria-valuenow={p.percent} aria-valuemin={0} aria-valuemax={100}>
                        <div className="h-full rounded-full" style={{ width: `${Math.min(p.percent, 100)}%`, background: p.color }} />
                      </div>
                      <p className="mt-1 text-right text-[13.5px] font-bold" style={{ color: p.color }}>
                        {p.percent}%
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          </Section>

          {/* Scorecard */}
          <Card>
            <CardTitle>{t("founder.unitEconomics.kpiTable", "Key Unit Economics KPIs")}</CardTitle>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-separate border-spacing-0 text-left text-[14px]">
                <thead>
                  <tr className="bg-[#F1F6F3] text-[12.5px] font-semibold text-ink">
                    <th scope="col" className="rounded-l-xl px-4 py-2.5">KPI</th>
                    <th scope="col" className="px-4 py-2.5">Current</th>
                    <th scope="col" className="px-4 py-2.5">Target</th>
                    <th scope="col" className="px-4 py-2.5">Δ vs Target</th>
                    <th scope="col" className="rounded-r-xl px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ r, g }) => (
                    <tr key={r.id} className="text-ink">
                      <th scope="row" className="border-b border-[#EDF3EF] px-4 py-3 font-medium">
                        {r.label} {r.note && <span className="font-normal text-ink-muted">{r.note}</span>}
                      </th>
                      <td className="border-b border-[#EDF3EF] px-4 py-3">{fmtValue(r.kind, r.current)}</td>
                      <td className="border-b border-[#EDF3EF] px-4 py-3">
                        {r.better === "higher" ? "≥" : "≤"} {fmtValue(r.kind, r.target)}
                      </td>
                      <td className={cn("border-b border-[#EDF3EF] px-4 py-3 font-semibold", g.onTrack ? "text-[#1B7A47]" : "text-[#B42318]")}>
                        <span className="inline-flex items-center gap-1.5">
                          <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true" className={g.up ? undefined : "rotate-180"}>
                            <path d="M5 1 L9.5 9 L0.5 9 Z" fill="currentColor" />
                          </svg>
                          {g.text}
                        </span>
                      </td>
                      <td className="border-b border-[#EDF3EF] px-4 py-3">
                        <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-semibold", g.onTrack ? "bg-[#CDEFDB] text-[#1B7A47]" : "bg-[#FBD5D5] text-[#B42318]")}>
                          <CircleCheck size={14} aria-hidden="true" />
                          {g.onTrack ? "On Track" : "Off Track"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Takeaways */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-[22px] border border-white bg-gradient-to-r from-[#E3F6EC] to-[#F4FBF7] px-6 py-4 shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]">
            <div className="flex items-center gap-3.5">
              <Target size={34} strokeWidth={1.8} className="text-[#1E9E5A]" aria-hidden="true" />
              <h2 className="font-display text-[18px] font-bold text-ink">{t("founder.unitEconomics.takeaways", "Key Takeaways")}</h2>
            </div>
            <span className="hidden h-8 w-px bg-[#BFE3CE] xl:block" aria-hidden="true" />
            <ul className="flex flex-1 flex-wrap items-center gap-x-8 gap-y-2 text-[13px] text-ink">
              {[
                allOnTrack ? "Unit economics are healthy and above targets." : "Some unit economics are off target. See the table above.",
                `Cache and routing cut cost by ${UE_KPIS[2].sub?.split(" ")[0]} this month.`,
                `LTV / CAC at ${ltvCac.toFixed(1)}× (target ≥ 4.0×).`,
              ].map((text) => (
                <li key={text} className="flex items-center gap-2">
                  <CircleCheck size={18} className="shrink-0 text-[#1E9E5A]" aria-hidden="true" />
                  {text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
