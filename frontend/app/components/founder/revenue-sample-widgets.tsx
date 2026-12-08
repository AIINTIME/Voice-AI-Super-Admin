"use client";

import { useMemo, type ReactNode } from "react";
import { Activity, CalendarDays, Crown, Database, Gauge, PhoneCall, Scale, Waypoints } from "lucide-react";
import { CardHead, type TFn } from "@/app/components/dashboard/widgets";
import { PLAN_COLOR } from "@/app/components/founder/revenue-labels";
import { COST_TOTAL, REVENUE_TOTAL, amountOf, lakh, rupees } from "@/app/components/founder/revenue-sample";
import {
  CLIENT_TOKEN_SAVINGS, COST_SAVING_TREND, DAY_LABELS, PLAN_TIERS, REVENUE_DAILY, SERVICE_COST, TOKEN_CONSUMPTION, TOP_TENANTS, USAGE_TREND,
} from "@/app/mockup-data/founder-revenue";

// SAMPLE versions of the Revenue & Usage widgets, drawn only in the Add KPI panel so people can see what a widget looks like
// with data in it. The page itself shows the zero-state versions in revenue-widgets.tsx. [TO CONFIRM]

const GREEN = "#1E9E5A";

function Card({ children }: { children: ReactNode }) {
  return <div className="card card-pad lift">{children}</div>;
}

function Chip({ children, tone = "green" }: { children: ReactNode; tone?: "green" | "amber" }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[12px] font-semibold ${tone === "green" ? "bg-[#DDF3E7] text-[#1B7A47]" : "bg-[#FDEFD6] text-[#9A5B00]"}`}>
      {children}
    </span>
  );
}

function WaterfallCard({ t }: { t: TFn }) {
  const rows = useMemo(() => {
    const pctOf = (share: number) => ((share / 100) * COST_TOTAL * 100) / REVENUE_TOTAL;
    const costRows = SERVICE_COST.map((c, i) => {
      const spentBefore = SERVICE_COST.slice(0, i).reduce((sum, x) => sum + pctOf(x.share), 0);
      const width = pctOf(c.share);
      return { label: c.label, color: c.color === "#D8DEE2" ? "#B8C2C8" : c.color, start: 100 - spentBefore - width, width, amount: lakh((c.share / 100) * COST_TOTAL), minus: true };
    });
    const left = 100 - SERVICE_COST.reduce((sum, x) => sum + pctOf(x.share), 0);
    return [
      { label: t("rev.wf.revenue", "Revenue"), color: GREEN, start: 0, width: 100, amount: lakh(REVENUE_TOTAL), minus: false },
      ...costRows,
      { label: t("rev.wf.margin", "Gross margin"), color: "#0d6b44", start: 0, width: left, amount: lakh(REVENUE_TOTAL - COST_TOTAL), minus: false },
    ];
  }, [t]);
  const keep = rows[rows.length - 1].width;
  return (
    <Card>
      <CardHead icon={<Waypoints size={20} />} title={t("rev.widget.revenueWaterfall", "Where Each Rupee Goes")} sub={t("rev.widgetDesc.revenueWaterfall", "Revenue, what each service takes, and the margin left")}>
        <Chip>{`₹${keep.toFixed(0)} ${t("rev.wf.kept", "kept of every ₹100")}`}</Chip>
      </CardHead>
      <ul className="flex flex-col gap-2.5">
        {rows.map((r) => (
          <li key={r.label} className="grid grid-cols-[112px_1fr_74px] items-center gap-3 text-[13px]">
            <span className="truncate text-ink-muted">{r.label}</span>
            <span className="relative h-[18px] rounded-md bg-[#EEF4F0]">
              <span className="absolute inset-y-0 rounded-md" style={{ left: `${r.start}%`, width: `${Math.max(r.width, 1.2)}%`, background: r.color }} />
            </span>
            <span className="text-right font-semibold text-ink">{r.minus ? "−" : ""}{r.amount}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function HeatmapCard({ t }: { t: TFn }) {
  const { weeks, max, best, avg } = useMemo(() => {
    const first = new Date(Date.UTC(2025, 9, 24)).getUTCDay();
    const offset = (first + 6) % 7;
    const cells: ({ i: number; v: number } | null)[] = [...Array(offset).fill(null), ...REVENUE_DAILY.map((v, i) => ({ i, v }))];
    while (cells.length % 7) cells.push(null);
    const cols = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
    const top = REVENUE_DAILY.reduce((b, v, i) => (v > REVENUE_DAILY[b] ? i : b), 0);
    return { weeks: cols, max: Math.max(...REVENUE_DAILY), best: top, avg: REVENUE_DAILY.reduce((s, v) => s + v, 0) / REVENUE_DAILY.length };
  }, []);
  return (
    <Card>
      <CardHead icon={<CalendarDays size={20} />} title={t("rev.widget.revenueHeatmap", "Daily Revenue Heatmap")} sub={t("rev.widgetDesc.revenueHeatmap", "Which days earn the most, week by week")}>
        <Chip>{`${t("rev.hm.best", "Best")} ${DAY_LABELS[best]} · ${lakh(REVENUE_DAILY[best])}`}</Chip>
      </CardHead>
      <div className="flex gap-3">
        <div className="grid grid-rows-7 gap-1.5 pt-0.5 text-[11.5px] text-ink-muted">
          {WEEKDAYS.map((d) => (
            <span key={d} className="flex items-center">{d}</span>
          ))}
        </div>
        <div className="grid flex-1 gap-1.5" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
          {weeks.map((col, w) => (
            <div key={w} className="grid grid-rows-7 gap-1.5">
              {col.map((c, r) =>
                c ? (
                  <span
                    key={r}
                    title={`${DAY_LABELS[c.i]} · ${lakh(c.v)}`}
                    className="flex h-[26px] items-center justify-center rounded-[7px] text-[10px] font-semibold"
                    style={{ background: `rgba(30,158,90,${0.1 + 0.9 * (c.v / max)})`, color: c.v / max > 0.55 ? "#fff" : "#1B7A47" }}
                  >
                    {DAY_LABELS[c.i].split(" ")[1]}
                  </span>
                ) : (
                  <span key={r} className="h-[26px]" />
                ),
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between text-[12px] text-ink-muted">
        <span>{`${t("rev.hm.avg", "Average per day")}: ${lakh(avg)}`}</span>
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

function PlanMatrixCard({ t }: { t: TFn }) {
  const X0 = 46;
  const X1 = 340;
  const Y0 = 62;
  const Y1 = 196;
  const maxRev = Math.max(...PLAN_TIERS.map((p) => amountOf(p.revenue)));
  const xOf = (tenants: number) => X0 + (tenants / 60) * (X1 - X0);
  const yOf = (avg: number) => Y1 - Math.sqrt(avg / 160000) * (Y1 - Y0);
  return (
    <Card>
      <CardHead icon={<Scale size={20} />} title={t("rev.widget.planMatrix", "Plan Tier Matrix")} sub={t("rev.widgetDesc.planMatrix", "Tenants against revenue per tenant, sized by revenue")} />
      <svg viewBox="0 0 360 240" className="block h-auto w-full" role="img" aria-label={t("rev.widget.planMatrix", "Plan Tier Matrix")}>
        {[0, 10000, 25000, 50000, 100000].map((v) => (
          <g key={v}>
            <line x1={X0} x2={X1} y1={yOf(v)} y2={yOf(v)} stroke="#E3EEE7" strokeDasharray={v === 0 ? undefined : "3 4"} />
            <text x={X0 - 8} y={yOf(v) + 4} textAnchor="end" fontSize="10.5" fill="#6b7f75">{v === 0 ? "₹0" : rupees(v)}</text>
          </g>
        ))}
        {[0, 20, 40, 60].map((v) => (
          <text key={v} x={xOf(v)} y={Y1 + 18} textAnchor="middle" fontSize="10.5" fill="#6b7f75">{v}</text>
        ))}
        <text x={(X0 + X1) / 2} y={Y1 + 34} textAnchor="middle" fontSize="10.5" fill="#6b7f75">{t("rev.pm.x", "Tenants on the plan")}</text>
        {PLAN_TIERS.map((p) => {
          const rev = amountOf(p.revenue);
          const r = 8 + 20 * Math.sqrt(rev / maxRev);
          const cx = xOf(p.tenants);
          const cy = yOf(rev / p.tenants);
          return (
            <g key={p.plan}>
              <circle cx={cx} cy={cy} r={r} fill={PLAN_COLOR[p.plan]} fillOpacity="0.82" stroke="#fff" strokeWidth="2" />
              {p.plan === "Starter" ? (
                <text x={cx - r - 4} y={cy + 4} textAnchor="end" fontSize="11" fontWeight="700" fill="#1b2a22">{p.plan}</text>
              ) : (
                <text x={cx} y={cy - r - 5} textAnchor="middle" fontSize="11" fontWeight="700" fill="#1b2a22">{p.plan}</text>
              )}
              <text x={cx} y={cy + 4} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#fff">{r > 20 ? p.revenue.replace(" ", "") : ""}</text>
            </g>
          );
        })}
      </svg>
    </Card>
  );
}

function ConcentrationCard({ t }: { t: TFn }) {
  const rows = TOP_TENANTS.map((x) => ({ ...x, rev: amountOf(x.revenue) }));
  const total = REVENUE_TOTAL * 100000;
  const cum = rows.map((_, i) => rows.slice(0, i + 1).reduce((sum, x) => sum + x.rev, 0) / total);
  const X0 = 20;
  const X1 = 340;
  const Y0 = 28;
  const Y1 = 150;
  const slot = (X1 - X0) / rows.length;
  const maxRev = Math.max(...rows.map((x) => x.rev));
  const pts = cum.map((c, i) => [X0 + slot * i + slot / 2, Y1 - c * (Y1 - Y0) * (1 / 0.8)] as const);
  return (
    <Card>
      <CardHead icon={<Crown size={20} />} title={t("rev.widget.concentration", "Revenue Concentration")} sub={t("rev.widgetDesc.concentration", "Top tenants and the share of revenue they add up to")}>
        <Chip tone="amber">{`${t("rev.cn.top3", "Top 3")} ${(cum[2] * 100).toFixed(0)}%`}</Chip>
      </CardHead>
      <svg viewBox="0 0 360 200" className="block h-auto w-full" role="img" aria-label={t("rev.widget.concentration", "Revenue Concentration")}>
        <line x1={X0} x2={X1} y1={Y1} y2={Y1} stroke="#E3EEE7" />
        {rows.map((x, i) => {
          const h = (x.rev / maxRev) * (Y1 - Y0 - 24);
          const bx = X0 + slot * i + slot * 0.2;
          return (
            <g key={x.name}>
              <rect x={bx} y={Y1 - h} width={slot * 0.6} height={h} rx="6" fill={x.color} fillOpacity="0.85" />
              <text x={bx + slot * 0.3} y={Y1 + 16} textAnchor="middle" fontSize="11" fontWeight="700" fill="#1b2a22">{x.initials}</text>
              <text x={bx + slot * 0.3} y={Y1 + 30} textAnchor="middle" fontSize="10" fill="#6b7f75">{x.revenue.replace(" ", "")}</text>
            </g>
          );
        })}
        <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="#ef4444" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        {pts.map((p, i) => (
          <g key={i}>
            <circle cx={p[0]} cy={p[1]} r="4.5" fill="#fff" stroke="#ef4444" strokeWidth="2" />
            <text x={p[0]} y={p[1] - 9} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#b42318">{(cum[i] * 100).toFixed(0)}%</text>
          </g>
        ))}
      </svg>
    </Card>
  );
}

function GrowthRankCard({ t }: { t: TFn }) {
  const rows = [...TOP_TENANTS].map((x) => ({ ...x, pct: parseFloat(x.change) })).sort((a, b) => b.pct - a.pct);
  const max = Math.max(...rows.map((r) => r.pct)) * 1.1;
  return (
    <Card>
      <CardHead icon={<Activity size={20} />} title={t("rev.widget.tenantGrowth", "Tenant Growth Ranking")} sub={t("rev.widgetDesc.tenantGrowth", "Revenue growth against the previous 30 days")} />
      <ul className="flex flex-col gap-3.5">
        {rows.map((r, i) => (
          <li key={r.name} className="grid grid-cols-[22px_minmax(0,1fr)] items-center gap-2.5 text-[13px]">
            <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full text-[10px] font-bold text-white" style={{ background: r.color }}>{i + 1}</span>
            <div className="min-w-0">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate font-medium text-ink">{r.name}</span>
                <span className="shrink-0 text-[12px] text-ink-muted">{r.revenue} · <b className="text-[#1B7A47]">{r.change}</b></span>
              </div>
              <div className="relative mt-1.5 h-3">
                <span className="absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 rounded bg-[#E3EEE7]" />
                <span className="absolute left-0 top-1/2 h-[2px] -translate-y-1/2 rounded" style={{ width: `${(r.pct / max) * 100}%`, background: r.color }} />
                <span className="absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border-2 border-white shadow" style={{ left: `calc(${(r.pct / max) * 100}% - 6px)`, background: r.color }} />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function CallDirectionCard({ t }: { t: TFn }) {
  const weeks = useMemo(() => {
    const { inbound, outbound } = USAGE_TREND.calls;
    return Array.from({ length: 5 }, (_, w) => {
      const a = inbound.slice(w * 7, w * 7 + 7).reduce((s, v) => s + v, 0);
      const b = outbound.slice(w * 7, w * 7 + 7).reduce((s, v) => s + v, 0);
      const inPct = Math.round((a / (a + b)) * 100);
      return { label: DAY_LABELS[w * 7], inPct, outPct: 100 - inPct };
    });
  }, []);
  return (
    <Card>
      <CardHead icon={<PhoneCall size={20} />} title={t("rev.widget.callDirection", "Inbound vs Outbound")} sub={t("rev.widgetDesc.callDirection", "Share of calls by direction, week by week")} />
      <div className="flex h-[170px] items-stretch gap-3">
        {weeks.map((w) => (
          <div key={w.label} className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex flex-1 flex-col overflow-hidden rounded-[10px]">
              <span className="flex items-center justify-center text-[11px] font-bold text-[#1B5E3F]" style={{ flex: w.outPct, background: "#86E3B4" }}>{w.outPct}%</span>
              <span className="flex items-center justify-center text-[11px] font-bold text-white" style={{ flex: w.inPct, background: GREEN }}>{w.inPct}%</span>
            </div>
            <span className="text-center text-[11px] text-ink-muted">{w.label}</span>
          </div>
        ))}
      </div>
      <ul className="mt-3 flex justify-center gap-6 text-[12.5px] text-ink">
        <li className="flex items-center gap-2"><i className="h-3 w-3 rounded-[3px]" style={{ background: GREEN }} />{t("rev.cd.in", "Inbound")}</li>
        <li className="flex items-center gap-2"><i className="h-3 w-3 rounded-[3px]" style={{ background: "#86E3B4" }} />{t("rev.cd.out", "Outbound")}</li>
      </ul>
    </Card>
  );
}

function CacheRingsCard({ t }: { t: TFn }) {
  const colors = ["#0ea5e9", "#8b5cf6", "#f59e0b"];
  return (
    <Card>
      <CardHead icon={<Gauge size={20} />} title={t("rev.widget.cacheByClient", "Cache Hit by Client")} sub={t("rev.widgetDesc.cacheByClient", "How often each tenant's questions are answered from the cache")} />
      <div className="flex items-center gap-5">
        <svg viewBox="0 0 160 160" className="h-[150px] w-[150px] shrink-0" role="img" aria-label={t("rev.widget.cacheByClient", "Cache Hit by Client")}>
          {CLIENT_TOKEN_SAVINGS.map((c, i) => {
            const r = 66 - i * 16;
            const circ = 2 * Math.PI * r;
            return (
              <g key={c.name} transform="rotate(-90 80 80)">
                <circle cx="80" cy="80" r={r} fill="none" stroke={`${colors[i]}22`} strokeWidth="10" />
                <circle cx="80" cy="80" r={r} fill="none" stroke={colors[i]} strokeWidth="10" strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ * (1 - c.cacheHit / 100)} />
              </g>
            );
          })}
        </svg>
        <ul className="flex min-w-0 flex-1 flex-col gap-3">
          {CLIENT_TOKEN_SAVINGS.map((c, i) => (
            <li key={c.name} className="min-w-0 text-[13px]">
              <div className="flex items-center gap-2">
                <i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colors[i] }} />
                <span className="flex-1 truncate font-medium text-ink">{c.name}</span>
                <span className="font-bold text-ink">{c.cacheHit}%</span>
              </div>
              <p className="pl-[18px] text-[11.5px] text-ink-muted">{`${c.costSaved} ${t("rev.cr.saved", "saved")}`}</p>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function TokensSavedCard({ t }: { t: TFn }) {
  const saved = useMemo(() => TOKEN_CONSUMPTION.withoutCaching.map((w, i) => w - TOKEN_CONSUMPTION.actual[i]), []);
  const max = Math.max(...saved);
  const avg = saved.reduce((s, v) => s + v, 0) / saved.length;
  const cumulative = COST_SAVING_TREND[COST_SAVING_TREND.length - 1];
  return (
    <Card>
      <CardHead icon={<Database size={20} />} title={t("rev.widget.tokensSavedDaily", "Daily Tokens Saved")} sub={t("rev.widgetDesc.tokensSavedDaily", "Tokens the cache saved each day, with the average")}>
        <Chip>{`${t("rev.ts.avg", "Average")} ${avg.toFixed(1)} M / ${t("rev.ts.day", "day")}`}</Chip>
        <Chip tone="amber">{`${t("rev.ts.cost", "Cost saved")} ${lakh(cumulative)}`}</Chip>
      </CardHead>
      <div className="relative h-[190px]">
        <div className="absolute inset-x-0 border-t border-dashed border-[#1E9E5A]/60" style={{ bottom: `${(avg / (max * 1.1)) * 100}%` }}>
          <span className="absolute -top-5 left-0 rounded bg-white/80 px-1 text-[11px] font-semibold text-[#1B7A47]">{`${t("rev.ts.avgShort", "avg")} ${avg.toFixed(1)} M`}</span>
        </div>
        <div className="flex h-full items-end gap-[3px]">
          {saved.map((v, i) => (
            <span
              key={i}
              title={`${DAY_LABELS[i]} · ${v.toFixed(1)} M`}
              className="flex-1 rounded-t-[5px]"
              style={{ height: `${(v / (max * 1.1)) * 100}%`, background: v >= avg ? `linear-gradient(180deg, ${GREEN}, #86E3B4)` : "linear-gradient(180deg, #B7E8CD, #DDF3E7)" }}
            />
          ))}
        </div>
      </div>
      <div className="mt-2 flex justify-between text-[11.5px] text-ink-muted">
        {[0, 6, 12, 18, 24, 30].map((i) => (
          <span key={i}>{DAY_LABELS[i]}</span>
        ))}
      </div>
    </Card>
  );
}

export function renderRevenueSampleWidget(id: string, t: TFn): ReactNode {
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
