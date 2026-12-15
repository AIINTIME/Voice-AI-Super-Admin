"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, CircleCheck } from "lucide-react";
import { DashIcon } from "@/app/components/dashboard/dash-icon";
import { smoothPath, type Point } from "@/app/components/dashboard/smooth-path";
import { Modal } from "@/app/components/modal";
import { FilterSelect } from "@/app/components/founder/ui";
import { cn } from "@/app/common/lib/utils";

// Charts and small helpers shared by the Super Admin Dashboard widgets. The drawing code is the same as the Hi and Hello
// app's Dashboard, so both look alike; the data that goes in is the Super Admin's own (see app/pages/dashboard.tsx).

export type TFn = (key: string, fallback?: string) => string;

export interface ChartLabel { day: string; weekday: string; full?: string }
export interface ChartSeries { key: string; label: string; color: string; values: number[] }
export interface TrendChartData { labels: ChartLabel[]; series: ChartSeries[]; yMax: number; yTicks: number[] }
export interface FunnelStage { label: string; value: number; color: string; color2: string }

export function fmt(template: string, params: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in params ? String(params[key]) : match));
}

export function timeAgo(iso: string, t: TFn): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins < 1) return t("sadash.time.now", "just now");
  if (mins < 60) return fmt(t("sadash.time.min", "{n}m ago"), { n: mins });
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return fmt(t("sadash.time.hour", "{n}h ago"), { n: hrs });
  return fmt(t("sadash.time.day", "{n}d ago"), { n: Math.round(hrs / 24) });
}

export function formatCount(n: number): string {
  return n.toLocaleString("en-IN");
}

// Compact ticks ("12K", "1.2L") keep the Y axis narrow however large the totals get.
const compactNumber = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
export function formatAxisTick(n: number): string {
  return n < 1000 ? formatCount(n) : compactNumber.format(n);
}

/** A "nice" Y scale (steps of 1/2/5 × 10^k) so the axis reads cleanly for any magnitude — 7 calls
 *  or 700,000 — instead of fixed buckets that produce odd ticks once values get large. */
export function niceScale(maxVal: number): { yMax: number; yTicks: number[] } {
  const target = Math.max(maxVal, 1);
  const rawStep = target / 4;
  const mag = 10 ** Math.floor(Math.log10(rawStep));
  const norm = rawStep / mag;
  const step = Math.max(1, (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag);
  const intervals = Math.max(1, Math.ceil(target / step));
  return { yMax: intervals * step, yTicks: Array.from({ length: intervals + 1 }, (_, i) => i * step) };
}

export function CardHead({ icon, title, sub, children }: { icon?: ReactNode; title: string; sub: string; children?: ReactNode }) {
  return (
    <div className="card-head">
      <div className="card-head-main">
        {icon && <span className="head-tile">{icon}</span>}
        <div>
          <h2 className="card-title">{title}</h2>
          <p className="card-sub">{sub}</p>
        </div>
      </div>
      {children}
    </div>
  );
}


const AXIS_LABEL_MIN_PX = 62; // horizontal room one x-axis label needs before neighbours would touch
const DOTS_MAX_POINTS = 24; // beyond this the per-point dots turn the lines into a blur — hover shows one
const NARROW_CHART_PX = 560; // a chart narrower than this (a phone) scrolls sideways instead of squeezing its points together
const POINT_MIN_PX = 54; // on a narrow chart every point keeps at least this much room, so labels and dots never touch
const PLOT_PAD = { l: 22, r: 22 }; // room inside the plot for the first and last dot and their date labels

export function TrendChart({ data, ariaLabel, scrollHint }: { data: TrendChartData; ariaLabel: string; scrollHint?: string }) {
  const uid = useId(); // gradient ids must be unique: a preview of this chart can be on screen at the same time as the real one
  const { labels, series, yMax, yTicks } = data;
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [hover, setHover] = useState<number | null>(null);
  const [scrollX, setScrollX] = useState(0);

  // The chart is drawn at the real pixel size of its area, so it fills the card at any width.
  const areaRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 640, h: 300 });
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ w: Math.max(120, Math.round(width)), h: Math.max(200, Math.round(height)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { w: W, h: H } = size;

  // Margins follow the content: the left one fits the widest Y tick ("4" needs far less than "1.2L"), and the bottom one only
  // keeps a second line when the labels have a weekday under the date (weekly and monthly charts have one line).
  const tickChars = Math.max(1, ...yTicks.map((tick) => formatAxisTick(tick).length));
  const hasWeekday = labels.some((l) => l.weekday);
  const n = labels.length;
  const axisW = Math.max(28, 18 + tickChars * 7); // the fixed Y axis column
  const viewW = W - axisW; // what the plot can show at once
  // A narrow chart with many points gets a plot wider than its box and scrolls sideways; the Y axis stays put.
  const needW = PLOT_PAD.l + PLOT_PAD.r + (n - 1) * POINT_MIN_PX;
  const scrollable = W < NARROW_CHART_PX && needW > viewW;
  const plotW = scrollable ? needW : viewW;
  const m = { t: 12, b: (hasWeekday ? 46 : 32) + (scrollable ? 4 : 0) };
  const iw = plotW - PLOT_PAD.l - PLOT_PAD.r;
  const ih = H - m.t - m.b;
  const x = (i: number) => PLOT_PAD.l + (i / (n - 1)) * iw;
  const y = (v: number) => m.t + (1 - v / yMax) * ih;
  const stepPx = iw / (n - 1);

  // Thin the x-axis to what physically fits so long ranges never overlap (a scrolling chart has room for every label).
  const labelEvery = scrollable ? 1 : Math.max(1, Math.ceil(AXIS_LABEL_MIN_PX / stepPx));
  const showLabel = (i: number) => i % labelEvery === 0;
  const showDots = n <= (scrollable ? 60 : DOTS_MAX_POINTS);
  const lineWidth = n > 60 ? 2 : 2.6;

  // Open at the newest data (the right-hand end); older points are a swipe away.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && scrollable) el.scrollLeft = el.scrollWidth;
  }, [scrollable, plotW]);

  const toggle = (key: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const visible = series.filter((s) => !hidden.has(s.key));

  return (
    <div className="chart-wrap">
      <div className="chart-area" ref={areaRef}>
        {/* Y axis: its own column, so it stays in view while the plot scrolls. */}
        <svg className="chart-yaxis" width={axisW} height={H} aria-hidden="true">
          {yTicks.map((tick) => (
            <text key={tick} x={axisW - 10} y={y(tick) + 4} textAnchor="end" className="axis-text">
              {formatAxisTick(tick)}
            </text>
          ))}
        </svg>
        <div
          className={cn("chart-scroll scrollbar-thin", scrollable && "is-scrollable")}
          ref={scrollRef}
          style={{ left: axisW }}
          onScroll={(e) => {
            setScrollX(e.currentTarget.scrollLeft);
            setHover(null);
          }}
          {...(scrollable ? { role: "region", tabIndex: 0, "aria-label": ariaLabel } : {})}
        >
          <div className="chart-plot" style={{ width: plotW, height: H }}>
            <svg width={plotW} height={H} viewBox={`0 0 ${plotW} ${H}`} className="line-chart" role={scrollable ? undefined : "img"} aria-label={scrollable ? undefined : ariaLabel} aria-hidden={scrollable ? true : undefined}>
              <defs>
                {series.map((s) => (
                  <linearGradient key={s.key} id={`${uid}-area-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={s.color} stopOpacity="0.34" />
                    <stop offset="100%" stopColor={s.color} stopOpacity="0.02" />
                  </linearGradient>
                ))}
              </defs>
              {yTicks.map((tick) => (
                <line key={tick} x1={0} x2={plotW} y1={y(tick)} y2={y(tick)} stroke="rgba(86,137,115,0.22)" strokeDasharray={tick === 0 ? "0" : "3 5"} />
              ))}
              {labels.map(
                (l, i) =>
                  showLabel(i) && (
                    <text key={i} x={x(i)} y={H - m.b + 22} textAnchor="middle" className="axis-text">
                      <tspan x={x(i)}>{l.day}</tspan>
                      {l.weekday && (
                        <tspan x={x(i)} dy="14">
                          {l.weekday}
                        </tspan>
                      )}
                    </text>
                  )
              )}
              {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={m.t + ih} stroke="rgba(40,134,91,0.45)" strokeDasharray="3 3" />}
              <g className="series-wipe">
                {visible.map((s) => {
                  const pts: Point[] = s.values.map((v, i) => [x(i), y(v)]);
                  const line = smoothPath(pts);
                  return (
                    <g key={s.key}>
                      <path d={`${line} L${x(n - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={`url(#${uid}-area-${s.key})`} />
                      <path d={line} fill="none" stroke={s.color} strokeWidth={lineWidth} strokeLinecap="round" strokeLinejoin="round" />
                      {pts.map(([px, py], i) =>
                        showDots || hover === i ? <circle key={i} cx={px} cy={py} r={hover === i ? 6 : 4.5} fill={s.color} stroke="#fff" strokeWidth="2" className="dot" /> : null
                      )}
                    </g>
                  );
                })}
              </g>
              {labels.map((_, i) => (
                <rect
                  key={i}
                  x={x(i) - stepPx / 2}
                  y={m.t}
                  width={stepPx}
                  height={ih}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => setHover(i)}
                />
              ))}
            </svg>

            {hover !== null && (
              // Inside the scrolling plot, so it stays beside its point; kept inside the part that is on screen.
              <div className="chart-tip" style={{ left: Math.min(Math.max(x(hover), scrollX + 86), Math.max(scrollX + 86, scrollX + viewW - 86)) }}>
                <strong>{labels[hover].full ?? `${labels[hover].day} · ${labels[hover].weekday}`}</strong>
                {visible.map((s) => (
                  <div key={s.key}>
                    <i style={{ background: s.color }} />
                    <span>{s.label}</span>
                    <b>{formatCount(s.values[hover])}</b>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {scrollable && scrollHint && <p className="chart-hint">{scrollHint}</p>}

      <div className="legend">
        {series.map((s) => (
          <button key={s.key} type="button" className={hidden.has(s.key) ? "is-off" : ""} onClick={() => toggle(s.key)} aria-pressed={!hidden.has(s.key)}>
            <i style={{ background: s.color }} />
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}


export function Funnel({ t, stages, labels }: { t: TFn; stages: FunnelStage[]; labels: { key: string; fallback: string }[] }) {
  const uid = useId(); // unique gradient ids (see CallsChart)
  // Decorative taper: width steps down evenly, independent of the (very skewed) real values.
  const n = stages.length;
  const W = 200;
  const rowH = 44;
  const gap = 4;
  const H = n * rowH + (n - 1) * gap;
  const widthAt = (i: number) => W * (1 - (i / n) * 0.78);

  return (
    <div className="funnel-box">
    <div className="funnel">
      <svg viewBox={`0 0 ${W} ${H}`} className="funnel-svg" aria-hidden="true">
        <defs>
          {stages.map((s, i) => (
            <linearGradient key={s.label} id={`${uid}-fun-${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color2} />
              <stop offset="100%" stopColor={s.color} />
            </linearGradient>
          ))}
          <linearGradient id={`${uid}-sheen`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#fff" stopOpacity="0.38" />
            <stop offset="45%" stopColor="#fff" stopOpacity="0" />
            <stop offset="100%" stopColor="#000" stopOpacity="0.07" />
          </linearGradient>
        </defs>
        {stages.map((s, i) => {
          const top = widthAt(i);
          const bottom = widthAt(i + 1);
          const yy = i * (rowH + gap);
          const cx = W / 2;
          const pts = `${cx - top / 2},${yy} ${cx + top / 2},${yy} ${cx + bottom / 2},${yy + rowH} ${cx - bottom / 2},${yy + rowH}`;
          return (
            <g key={s.label} className="funnel-seg" style={{ animationDelay: `${0.25 + i * 0.09}s` }}>
              <polygon fill={`url(#${uid}-fun-${i})`} points={pts} />
              <polygon fill={`url(#${uid}-sheen)`} points={pts} />
            </g>
          );
        })}
      </svg>
      {/* Each row sits exactly beside its funnel segment: top and height are the segment's share of the graphic, so they stay level at any width. */}
      <ul className="funnel-list">
        {stages.map((s, i) => (
          <li key={s.label} style={{ "--c": s.color, "--top": `${((i * (rowH + gap)) / H) * 100}%`, "--h": `${(rowH / H) * 100}%` } as CSSProperties}>
            <i />
            <span>{t(labels[i].key, labels[i].fallback)}</span>
            <strong>{s.value.toLocaleString("en-IN")}</strong>
          </li>
        ))}
      </ul>
    </div>
    </div>
  );
}


// ---- lists --------------------------------------------------------------------------------------

/** Each ticket topic has its own icon and colour, used in the category list, the ticket cards and the alerts. */
const TOPICS: Record<string, { icon: string; color: string }> = {
  bug: { icon: "Bug", color: "#ef4444" },
  billing: { icon: "Receipt", color: "#22a06b" },
  "feature-request": { icon: "Lightbulb", color: "#8b5cf6" },
  "agent-quality": { icon: "Bot", color: "#f59e0b" },
  general: { icon: "MessageSquareText", color: "#64748b" },
};
export const topicOf = (key: string): { icon: string; color: string } => TOPICS[key] ?? TOPICS.general;

export const RANK_COLORS = ["#2f9a6a", "#22c55e", "#8b5cf6", "#f59e0b", "#ec4899"];

export interface ShareItem { key: string; label: string; pct: number; count: number }

/** Horizontal bars, one per item (used for Tickets by Category). */
export function ShareList({ items, emptyText, loadingText }: { items: ShareItem[] | null; emptyText: string; loadingText: string }) {
  if (items === null) return <p className="lang-empty">{loadingText}</p>;
  if (items.length === 0) return <p className="lang-empty">{emptyText}</p>;
  const maxPct = Math.max(1, ...items.map((l) => l.pct));
  return (
    <ul className="lang-list">
      {items.map((l, i) => {
        const topic = topicOf(l.key);
        const color = topic.color;
        return (
          <li key={l.key}>
            <span className="lang-name topic-name" title={l.label}>
              <i className="topic-chip" style={{ color, background: `${color}1f` }}><DashIcon name={topic.icon} size={13} /></i>
              {l.label}
            </span>
            <div className="bar-track">
              <div
                className="bar-fill"
                style={{
                  width: `${Math.max(2, (l.pct / maxPct) * 100)}%`,
                  background: `linear-gradient(90deg, ${color}, ${color}cc)`,
                  boxShadow: `0 2px 8px ${color}66`,
                  animationDelay: `${0.2 + i * 0.07}s`,
                }}
              />
            </div>
            <span className="lang-pct" title={formatCount(l.count)}>{l.pct}%</span>
          </li>
        );
      })}
    </ul>
  );
}

export interface TenantRank { id: string; name: string; tickets: number; open: number }

/** Tenants ranked by tickets raised or still open. Each bar is split into open (amber) and resolved (green) tickets. */
export function TopTenants({ items, t }: { items: TenantRank[] | null; t: TFn }) {
  const [metric, setMetric] = useState<"tickets" | "open">("tickets");
  const valueOf = (a: TenantRank) => (metric === "tickets" ? a.tickets : a.open);
  const ranked = [...(items ?? [])].sort((a, b) => valueOf(b) - valueOf(a) || b.tickets - a.tickets).filter((a) => a.tickets > 0).slice(0, 6);
  const max = Math.max(1, ...ranked.map((a) => a.tickets));
  return (
    <div className="card card-pad lift tenants-card">
      <div className="card-head">
        <h2 className="card-title">{t("sadash.top.title", "Tenants by Ticket Volume")}</h2>
        {/* The same pill dropdown as every other filter in the app, a little smaller to suit a card header. */}
        <FilterSelect
          label={t("sadash.top.title", "Tenants by Ticket Volume")}
          value={metric}
          onChange={(v) => setMetric(v as "tickets" | "open")}
          options={[
            { value: "tickets", label: t("sadash.top.raised", "Tickets Raised") },
            { value: "open", label: t("sadash.top.open", "Still Open") },
          ]}
          className="!h-9 !pl-3.5 !pr-2.5 !text-[13px]"
          rootClassName="shrink-0"
        />
      </div>
      {items === null ? (
        <p className="px-1 py-4 text-[13px] text-ink-muted">{t("common.loading", "Loading…")}</p>
      ) : ranked.length === 0 ? (
        <p className="px-1 py-4 text-[13px] text-ink-muted">{t("sadash.top.empty", "No tickets for the selected filters.")}</p>
      ) : (
        <>
          <div className="tenant-legend">
            <span><b style={{ background: "#f59e0b" }} />{t("sadash.top.legendOpen", "Open")}</span>
            <span><b style={{ background: "#22c55e" }} />{t("sadash.top.legendDone", "Resolved")}</span>
          </div>
          <ol className="tenant-rank">
            {ranked.map((a, i) => {
              const initials = a.name.split(" ").map((p) => p[0]).filter(Boolean).slice(0, 2).join("").toUpperCase() || "?";
              const done = a.tickets - a.open;
              return (
                <li key={a.id}>
                  <span className={`tenant-avatar${i === 0 ? " first" : ""}`}>{initials}</span>
                  <div className="tenant-main">
                    <div className="tenant-line">
                      <b title={a.name}>{a.name}</b>
                      <span><strong>{formatCount(valueOf(a))}</strong> {metric === "tickets" ? t("sadash.top.unitRaised", "raised") : t("sadash.top.unitOpen", "open")}</span>
                    </div>
                    <div className="tenant-bar" style={{ width: `${Math.max(8, (a.tickets / max) * 100)}%` }} role="img" aria-label={`${a.open} open, ${done} resolved`}>
                      {a.open > 0 && <i style={{ flexGrow: a.open, background: "#f59e0b" }} />}
                      {done > 0 && <i style={{ flexGrow: done, background: "#22c55e" }} />}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}

export type Severity = "High" | "Medium" | "Low";
export type AlertKind = "ticket" | "verify" | "inactive";
export interface AlertItem { id: string; kind: AlertKind; severity: Severity; title: string; detail: string; time: string }

/** The icon says what the alert is about; its colour says how serious it is. */
const KIND_ICON: Record<AlertKind, string> = { ticket: "LifeBuoy", verify: "ShieldCheck", inactive: "PowerOff" };

const SEVERITY_TONE = { High: "red", Medium: "orange", Low: "blue" } as const;
const MODAL_BADGE_CLS = {
  red: "bg-red-500/15 text-red-600",
  orange: "bg-amber-500/15 text-amber-700",
  blue: "bg-accent-violet-500/15 text-accent-violet-700",
} as const;
const ALERTS_IN_CARD = 4;

export function AlertsCard({ alerts, t }: { alerts: AlertItem[] | null; t: TFn }) {
  const [open, setOpen] = useState(false);
  const shown = (alerts ?? []).slice(0, ALERTS_IN_CARD);
  const sevLabel = (s: Severity) => t(`sadash.alerts.${s.toLowerCase()}`, s);
  return (
    <div className="card card-pad lift alerts-card">
      <CardHead title={t("sadash.alerts.title", "Alerts & Exceptions")} sub={t("sadash.alerts.sub", "Issues across tenants that need your attention.")}>
        {alerts !== null && alerts.length > 0 && (
          <button type="button" className="btn btn-sm btn-xs" onClick={() => setOpen(true)}>
            {t("sadash.alerts.viewAll", "View all")} ({alerts.length})
          </button>
        )}
      </CardHead>
      {alerts === null ? (
        <p className="alerts-empty">{t("common.loading", "Loading…")}</p>
      ) : alerts.length === 0 ? (
        <div className="alerts-empty">
          <CircleCheck size={28} className="text-status-success" />
          <p>{t("sadash.alerts.empty", "All clear. Nothing needs your attention right now.")}</p>
        </div>
      ) : (
        <ul className="alert-list">
          {shown.map((a) => {
            const tone = SEVERITY_TONE[a.severity];
            return (
              <li key={a.id}>
                <span className={`alert-icon tone-${tone}${a.severity === "High" ? " is-high" : ""}`}>
                  <DashIcon name={KIND_ICON[a.kind]} size={16} />
                </span>
                <div className="alert-body">
                  <strong>{a.title}</strong>
                  <small>{a.detail}</small>
                </div>
                <div className="alert-meta">
                  <small>{timeAgo(a.time, t)}</small>
                  <span className={`badge tone-${tone}`}>{sevLabel(a.severity)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={t("sadash.alerts.dialogTitle", "All alerts")} description={t("sadash.alerts.sub", "Issues across tenants that need your attention.")} width="max-w-xl">
        <ul className="flex flex-col gap-4">
          {(alerts ?? []).map((a) => {
            const tone = SEVERITY_TONE[a.severity];
            return (
              <li key={a.id} className="flex items-start gap-3">
                <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full", MODAL_BADGE_CLS[tone])}>
                  <DashIcon name={KIND_ICON[a.kind]} size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold text-ink">{a.title}</p>
                  <p className="text-[12.5px] text-ink-muted">{a.detail}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="whitespace-nowrap text-[11.5px] text-ink-muted">{timeAgo(a.time, t)}</span>
                  <span className={cn("rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold", MODAL_BADGE_CLS[tone])}>{sevLabel(a.severity)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </Modal>
    </div>
  );
}

export interface RecentTicket {
  id: string;
  tenantName: string;
  title: string;
  categoryKey: string;
  category: string;
  priority: string;
  priorityLabel: string;
  status: string;
  statusLabel: string;
  createdAt: string;
}

const PRIORITY_TONE: Record<string, string> = { urgent: "red", high: "orange", medium: "blue", low: "gray" };
const STATUS_TONE: Record<string, string> = { open: "blue", "in-progress": "orange", "waiting-on-client": "orange", resolved: "green", closed: "gray" };

/** Latest tickets as cards. The icon tile and the colour come from the ticket's topic; the edge strip shows its priority. */
export function RecentTicketsCard({ rows, viewAllHref, icon, t }: { rows: RecentTicket[] | null; viewAllHref: string; icon: ReactNode; t: TFn }) {
  return (
    <div className="card card-pad lift">
      <CardHead icon={icon} title={t("sadash.recent.title", "Recent Support Tickets")} sub={t("sadash.recent.sub", "Latest tickets raised by tenants")}>
        <Link href={viewAllHref} className="btn btn-sm">
          {t("sadash.recent.viewAll", "View all")} <ArrowRight size={14} />
        </Link>
      </CardHead>
      {rows === null ? (
        <p className="alerts-empty">{t("common.loading", "Loading…")}</p>
      ) : rows.length === 0 ? (
        <p className="alerts-empty">{t("sadash.recent.none", "No tickets yet.")}</p>
      ) : (
        <ul className="ticket-list">
          {rows.map((r) => {
            const topic = topicOf(r.categoryKey);
            return (
              <li key={r.id} className={`ticket-card is-${r.priority}`} style={{ "--tc": topic.color } as CSSProperties}>
                <span className="ticket-topic" title={r.category}><DashIcon name={topic.icon} size={18} /></span>
                <div className="ticket-main">
                  <strong title={r.title}>{r.title}</strong>
                  <small>
                    {r.tenantName} <span aria-hidden="true">·</span> #{r.id} <span aria-hidden="true">·</span> {timeAgo(r.createdAt, t)}
                  </small>
                </div>
                <span className="ticket-cat">{r.category}</span>
                <div className="ticket-badges">
                  <span className={`badge tone-${PRIORITY_TONE[r.priority] ?? "gray"}`}>{r.priorityLabel}</span>
                  <span className={`badge tone-${STATUS_TONE[r.status] ?? "gray"}`}>{r.statusLabel}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
