"use client";

import type { ReactNode } from "react";
import { Activity, CalendarDays, Crown, Database, Gauge, PhoneCall, Scale, Waypoints } from "lucide-react";
import { CardHead, type TFn } from "@/app/components/dashboard/widgets";
import { CALL_CHANNELS, PLAN_COLOR, PLAN_NAMES, SERVICES } from "@/app/components/founder/revenue-labels";

// The large widgets of Founder > Revenue & Usage. Each one answers a different question and has its own shape:
// waterfall, heatmap, bubble matrix, pareto, lollipop ranking, 100% stacked weeks, radial rings, daily columns.
// There is no billing or usage API yet, so every widget draws its empty state: the axes, rows and groups are there,
// the numbers are zero. [TO CONFIRM] Feed these from real data when the backend exists.

const TRACK = "#EEF4F0";

function Card({ children }: { children: ReactNode }) {
  return <div className="card card-pad lift">{children}</div>;
}

function Chip({ children }: { children: ReactNode }) {
  return <span className="inline-flex shrink-0 items-center rounded-full bg-[#EEF4F0] px-2.5 py-1 text-[12px] font-semibold text-ink-muted">{children}</span>;
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-center text-[12.5px] text-ink-muted">{children}</p>;
}

// ---- 1. Where each rupee goes: waterfall ---------------------------------------------------------------

function WaterfallCard({ t }: { t: TFn }) {
  const rows = [
    t("rev.wf.revenue", "Revenue"),
    ...SERVICES.map((s) => s.label),
    t("rev.wf.margin", "Gross margin"),
  ];
  return (
    <Card>
      <CardHead icon={<Waypoints size={20} />} title={t("rev.widget.revenueWaterfall", "Where Each Rupee Goes")} sub={t("rev.widgetDesc.revenueWaterfall", "Revenue, what each service takes, and the margin left")}>
        <Chip>{t("rev.noData", "No data yet")}</Chip>
      </CardHead>
      <ul className="flex flex-col gap-2.5">
        {rows.map((label, i) => (
          <li key={label} className="grid grid-cols-[112px_1fr_74px] items-center gap-3 text-[13px]">
            <span className="truncate text-ink-muted">{label}</span>
            <span className="h-[18px] rounded-md" style={{ background: TRACK }} />
            <span className="text-right font-semibold text-ink">{i > 0 && i < rows.length - 1 ? "−₹0" : "₹0"}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ---- 2. Daily revenue heatmap --------------------------------------------------------------------------

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function HeatmapCard({ t }: { t: TFn }) {
  return (
    <Card>
      <CardHead icon={<CalendarDays size={20} />} title={t("rev.widget.revenueHeatmap", "Daily Revenue Heatmap")} sub={t("rev.widgetDesc.revenueHeatmap", "Which days earn the most, week by week")}>
        <Chip>{t("rev.noData", "No data yet")}</Chip>
      </CardHead>
      <div className="flex gap-3">
        <div className="grid grid-rows-7 gap-1.5 pt-0.5 text-[11.5px] text-ink-muted">
          {WEEKDAYS.map((d) => (
            <span key={d} className="flex items-center">{d}</span>
          ))}
        </div>
        <div className="grid flex-1 grid-cols-5 gap-1.5">
          {Array.from({ length: 5 }, (_, w) => (
            <div key={w} className="grid grid-rows-7 gap-1.5">
              {WEEKDAYS.map((d) => (
                <span key={d} className="h-[26px] rounded-[7px]" style={{ background: "rgba(30,158,90,0.08)" }} />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between text-[12px] text-ink-muted">
        <span>{`${t("rev.hm.avg", "Average per day")}: ₹0`}</span>
        <span className="flex items-center gap-1.5">
          {t("rev.hm.less", "Less")}
          {[0.15, 0.4, 0.65, 0.9].map((o) => (
            <i key={o} className="h-3 w-3 rounded-[4px]" style={{ background: `rgba(30,158,90,${o})` }} />
          ))}
          {t("rev.hm.more", "More")}
        </span>
      </div>
    </Card>
  );
}

// ---- 3. Plan tier matrix: bubbles ----------------------------------------------------------------------

function PlanMatrixCard({ t }: { t: TFn }) {
  const X0 = 46;
  const X1 = 340;
  const Y0 = 62;
  const Y1 = 196;
  return (
    <Card>
      <CardHead icon={<Scale size={20} />} title={t("rev.widget.planMatrix", "Plan Tier Matrix")} sub={t("rev.widgetDesc.planMatrix", "Tenants against revenue per tenant, sized by revenue")} />
      <svg viewBox="0 0 360 240" className="block h-auto w-full" role="img" aria-label={t("rev.widget.planMatrix", "Plan Tier Matrix")}>
        {[0, 1, 2, 3].map((i) => {
          const y = Y1 - (i / 3) * (Y1 - Y0);
          return (
            <g key={i}>
              <line x1={X0} x2={X1} y1={y} y2={y} stroke="#E3EEE7" strokeDasharray={i === 0 ? undefined : "3 4"} />
              <text x={X0 - 8} y={y + 4} textAnchor="end" fontSize="10.5" fill="#6b7f75">₹0</text>
            </g>
          );
        })}
        {[0, 20, 40, 60].map((v) => (
          <text key={v} x={X0 + (v / 60) * (X1 - X0)} y={Y1 + 18} textAnchor="middle" fontSize="10.5" fill="#6b7f75">{v}</text>
        ))}
        <text x={(X0 + X1) / 2} y={Y1 + 34} textAnchor="middle" fontSize="10.5" fill="#6b7f75">{t("rev.pm.x", "Tenants on the plan")}</text>
        <text x={(X0 + X1) / 2} y={(Y0 + Y1) / 2 + 4} textAnchor="middle" fontSize="12" fill="#6b7f75">{t("rev.pm.empty", "No tenants on a plan yet")}</text>
      </svg>
      <ul className="mt-1 flex flex-wrap justify-center gap-x-5 gap-y-1 text-[12px] text-ink-muted">
        {PLAN_NAMES.map((p) => (
          <li key={p} className="flex items-center gap-1.5">
            <i className="h-2.5 w-2.5 rounded-full" style={{ background: PLAN_COLOR[p] }} />
            {p}
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ---- 4. Revenue concentration: pareto -----------------------------------------------------------------

function ConcentrationCard({ t }: { t: TFn }) {
  const X0 = 20;
  const X1 = 340;
  const Y1 = 150;
  const slot = (X1 - X0) / 5;
  return (
    <Card>
      <CardHead icon={<Crown size={20} />} title={t("rev.widget.concentration", "Revenue Concentration")} sub={t("rev.widgetDesc.concentration", "Top tenants and the share of revenue they add up to")}>
        <Chip>{`${t("rev.cn.top3", "Top 3")} 0%`}</Chip>
      </CardHead>
      <svg viewBox="0 0 360 200" className="block h-auto w-full" role="img" aria-label={t("rev.widget.concentration", "Revenue Concentration")}>
        <line x1={X0} x2={X1} y1={Y1} y2={Y1} stroke="#E3EEE7" />
        {[1, 2, 3, 4, 5].map((n, i) => (
          <g key={n}>
            <rect x={X0 + slot * i + slot * 0.2} y={Y1 - 6} width={slot * 0.6} height="6" rx="3" fill="#E3EEE7" />
            <text x={X0 + slot * i + slot / 2} y={Y1 + 18} textAnchor="middle" fontSize="11" fontWeight="700" fill="#6b7f75">#{n}</text>
            <text x={X0 + slot * i + slot / 2} y={Y1 + 32} textAnchor="middle" fontSize="10" fill="#6b7f75">₹0</text>
          </g>
        ))}
        <text x={(X0 + X1) / 2} y={85} textAnchor="middle" fontSize="12" fill="#6b7f75">{t("rev.cn.empty", "No tenant revenue yet")}</text>
      </svg>
    </Card>
  );
}

// ---- 5. Tenant growth ranking: lollipops ---------------------------------------------------------------

function GrowthRankCard({ t }: { t: TFn }) {
  return (
    <Card>
      <CardHead icon={<Activity size={20} />} title={t("rev.widget.tenantGrowth", "Tenant Growth Ranking")} sub={t("rev.widgetDesc.tenantGrowth", "Revenue growth against the previous 30 days")} />
      <ul className="flex flex-col gap-3.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <li key={n} className="grid grid-cols-[22px_minmax(0,1fr)] items-center gap-2.5 text-[13px]">
            <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-[#E3EEE7] text-[10px] font-bold text-ink-muted">{n}</span>
            <div className="min-w-0">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-ink-muted">—</span>
                <span className="shrink-0 text-[12px] text-ink-muted">₹0 · 0%</span>
              </div>
              <div className="relative mt-1.5 h-3">
                <span className="absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 rounded bg-[#E3EEE7]" />
                <span className="absolute left-0 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border-2 border-white bg-[#CFE0D5] shadow" />
              </div>
            </div>
          </li>
        ))}
      </ul>
      <Empty>{t("rev.tg.empty", "No tenant growth to rank yet")}</Empty>
    </Card>
  );
}

// ---- 6. Inbound against outbound, week by week --------------------------------------------------------

function CallDirectionCard({ t }: { t: TFn }) {
  return (
    <Card>
      <CardHead icon={<PhoneCall size={20} />} title={t("rev.widget.callDirection", "Inbound vs Outbound")} sub={t("rev.widgetDesc.callDirection", "Share of calls by direction, week by week")} />
      <div className="flex h-[170px] items-stretch gap-3">
        {[1, 2, 3, 4, 5].map((w) => (
          <div key={w} className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex-1 rounded-[10px]" style={{ background: TRACK }} />
            <span className="text-center text-[11px] text-ink-muted">{`${t("rev.cd.week", "Week")} ${w}`}</span>
          </div>
        ))}
      </div>
      <ul className="mt-3 flex justify-center gap-6 text-[12.5px] text-ink">
        {CALL_CHANNELS.slice(0, 2).map((c) => (
          <li key={c.label} className="flex items-center gap-2"><i className="h-3 w-3 rounded-[3px]" style={{ background: c.color }} />{c.label}</li>
        ))}
      </ul>
      <Empty>{t("rev.cd.empty", "No calls yet")}</Empty>
    </Card>
  );
}

// ---- 7. Cache hit by client: concentric rings ----------------------------------------------------------

function CacheRingsCard({ t }: { t: TFn }) {
  return (
    <Card>
      <CardHead icon={<Gauge size={20} />} title={t("rev.widget.cacheByClient", "Cache Hit by Client")} sub={t("rev.widgetDesc.cacheByClient", "How often each tenant's questions are answered from the cache")} />
      <div className="flex items-center gap-5">
        <svg viewBox="0 0 160 160" className="h-[150px] w-[150px] shrink-0" role="img" aria-label={t("rev.widget.cacheByClient", "Cache Hit by Client")}>
          {[66, 50, 34].map((r) => (
            <circle key={r} cx="80" cy="80" r={r} fill="none" stroke="#E3EEE7" strokeWidth="10" />
          ))}
          <text x="80" y="85" textAnchor="middle" fontSize="16" fontWeight="800" fill="#1b2a22">0%</text>
        </svg>
        <p className="flex-1 text-[13px] text-ink-muted">{t("rev.cr.empty", "No cached answers yet. Tenants appear here once the cache starts serving them.")}</p>
      </div>
    </Card>
  );
}

// ---- 8. Daily tokens saved: columns --------------------------------------------------------------------

function TokensSavedCard({ t }: { t: TFn }) {
  return (
    <Card>
      <CardHead icon={<Database size={20} />} title={t("rev.widget.tokensSavedDaily", "Daily Tokens Saved")} sub={t("rev.widgetDesc.tokensSavedDaily", "Tokens the cache saved each day, with the average")}>
        <Chip>{`${t("rev.ts.avg", "Average")} 0 M / ${t("rev.ts.day", "day")}`}</Chip>
        <Chip>{`${t("rev.ts.cost", "Cost saved")} ₹0`}</Chip>
      </CardHead>
      <div className="relative h-[190px]">
        <div className="flex h-full items-end gap-[3px]">
          {Array.from({ length: 31 }, (_, i) => (
            <span key={i} className="h-[3%] flex-1 rounded-t-[3px]" style={{ background: TRACK }} />
          ))}
        </div>
        <p className="absolute inset-x-0 top-1/3 text-center text-[12.5px] text-ink-muted">{t("rev.ts.empty", "No tokens saved yet")}</p>
      </div>
    </Card>
  );
}

export function renderRevenueWidget(id: string, t: TFn): ReactNode {
  switch (id) {
    case "revenueWaterfall": return <WaterfallCard t={t} />;
    case "planMatrix": return <PlanMatrixCard t={t} />;
    case "revenueHeatmap": return <HeatmapCard t={t} />;
    case "concentration": return <ConcentrationCard t={t} />;
    case "tenantGrowth": return <GrowthRankCard t={t} />;
    case "callDirection": return <CallDirectionCard t={t} />;
    case "cacheByClient": return <CacheRingsCard t={t} />;
    case "tokensSavedDaily": return <TokensSavedCard t={t} />;
    default: return null;
  }
}
