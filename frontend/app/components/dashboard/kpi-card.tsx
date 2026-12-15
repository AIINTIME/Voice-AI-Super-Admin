"use client";

import type { CSSProperties, ReactNode } from "react";
import { ArrowDown, ArrowUp, Bot, Trophy } from "lucide-react";
import { CountUp } from "@/app/components/dashboard/count-up";
import { DashIcon } from "@/app/components/dashboard/dash-icon";
import type { KpiDesign } from "@/app/components/dashboard/kpi-catalog";
import { smoothPath } from "@/app/components/dashboard/smooth-path";

export interface Kpi {
  key: string;
  label: string;
  icon: string;
  color: string;
  value: string;
  delta: { dir: "up" | "down"; pct: string; good: boolean };
  trend: number[];
}

/** A KPI ready to draw. The optional fields cover the cards that are not a plain time series. */
export type KpiView = Kpi & {
  /** Which of the card designs to draw. */
  design?: KpiDesign;
  /** Replaces the "vs. yesterday" line, e.g. "3 in total". */
  caption?: string;
  /** Kept for the data side: snapshot KPIs have no history. (Every design draws its own pattern; none draws the old wave.) */
  noSpark?: boolean;
  /** The value is a name, not a number: no count-up, smaller type, ellipsis. */
  textValue?: boolean;
  /** Pills for the Languages Used card. */
  chips?: string[];
  /** Parts of a whole (tenants by status, tickets by priority) for the composition and stack designs. */
  segments?: { label: string; value: number; color: string; /** Shown in place of the number (for example "₹1.4 L"). */ display?: string }[];
  /** Names of the tenants behind the number, for the roster design. */
  people?: string[];
  /** Leave out the line under the value (the change pill and "vs previous period"). */
  hideFoot?: boolean;
  loading?: boolean;
};

// ---- small helpers ------------------------------------------------------------------------------

const numberOf = (v: string): number => parseFloat(v.replace(/,/g, "").replace(/[^0-9.]/g, "")) || 0;
const percentOf = (v: string): number => Math.max(0, Math.min(100, numberOf(v)));
const countOf = (v: string): number => Math.max(0, Math.floor(numberOf(v)));

/** Linear resample of a series to n points (a flat or single-point series stays flat). */
function resample(values: number[], n: number): number[] {
  const src = values.length > 1 ? values : [values[0] ?? 0, values[0] ?? 0];
  return Array.from({ length: n }, (_, i) => {
    const t = (i / (n - 1)) * (src.length - 1);
    const a = Math.floor(t);
    const b = Math.min(src.length - 1, a + 1);
    return src[a] + (src[b] - src[a]) * (t - a);
  });
}

/** 0..1 levels of a series, relative to its own peak. All zeros stay zero. */
function levels(values: number[], n: number): number[] {
  const r = resample(values, n);
  const max = Math.max(...r);
  return r.map((x) => (max > 0 ? x / max : 0));
}

function initialsOf(name: string): string {
  const letters = name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .filter((ch) => /\p{L}/u.test(ch))
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return letters || "?";
}


/** First letter of the first and the last word ("Intime IT Services" gives "IS", not "II"). */
function spotInitials(name: string): string {
  const words = name.split(" ").filter((w) => /^\p{L}/u.test(w));
  if (words.length < 2) return initialsOf(name);
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

const PERSON_COLORS = ["#2f9a6a", "#8b5cf6", "#f59e0b", "#0ea5e9", "#ec4899", "#14b8a6"];
const personColor = (name: string): string => PERSON_COLORS[[...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % PERSON_COLORS.length];

/** Total Tenants: one bar split by status, with a count under each part. */
function Composition({ segments }: { segments: NonNullable<KpiView["segments"]> }) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  return (
    <div className="kpi-comp">
      <div className="kpi-comp-bar" role="img" aria-label={segments.map((s) => `${s.label}: ${s.value}`).join(", ")}>
        {total === 0 ? <i className="is-empty" /> : segments.filter((s) => s.value > 0).map((s) => <i key={s.label} style={{ flexGrow: s.value, background: s.color }} />)}
      </div>
      <div className="kpi-comp-legend">
        {segments.map((s) => (
          <span key={s.label}>
            <b style={{ background: s.color }} />
            {s.label}
            <em>{s.display ?? s.value}</em>
          </span>
        ))}
      </div>
    </div>
  );
}

/** Open Tickets: one thin bar per priority, each filled against the busiest one. */
function PriorityStack({ segments }: { segments: NonNullable<KpiView["segments"]> }) {
  const max = Math.max(1, ...segments.map((s) => s.value));
  return (
    <div className="kpi-stack">
      {segments.map((s) => (
        <div key={s.label}>
          <span>{s.label}</span>
          <div className="kpi-stack-track">
            <i style={{ width: s.value > 0 ? `${Math.max(6, (s.value / max) * 100)}%` : 0, background: s.color }} />
          </div>
          <em>{s.display ?? s.value}</em>
        </div>
      ))}
    </div>
  );
}

/** Inactive and pending tenants: the tenants themselves, as initials. */
function Roster({ people, count }: { people: string[]; count: number }) {
  if (people.length === 0) {
    return (
      <div className="kpi-avatars is-empty" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span key={i} />
        ))}
      </div>
    );
  }
  const shown = people.slice(0, 4);
  return (
    <div className="kpi-avatars" aria-label={people.join(", ")}>
      {shown.map((name, i) => (
        <span key={name} title={name} style={{ background: `linear-gradient(145deg, ${personColor(name)}, ${personColor(name)}bb)`, zIndex: shown.length - i, fontSize: 11, fontWeight: 700 }}>
          {initialsOf(name)}
        </span>
      ))}
      {count > shown.length && <span className="more">+{count - shown.length}</span>}
    </div>
  );
}

// ---- the patterns -------------------------------------------------------------------------------

/** Calls: a matrix of dots, one column per day. */
function DotMatrix({ values, color }: { values: number[]; color: string }) {
  const cols = levels(values, 7);
  return (
    <div className="kpi-dotmatrix" aria-hidden="true">
      {cols.map((l, c) => {
        const lit = l > 0 ? Math.max(1, Math.round(l * 5)) : 0;
        return (
          <div key={c}>
            {[4, 3, 2, 1, 0].map((r) => (
              <i key={r} style={r < lit ? { background: color, boxShadow: `0 0 0 2px ${color}22` } : undefined} />
            ))}
          </div>
        );
      })}
    </div>
  );
}

/** Connected: solid rounded columns, today in full colour. */
function MiniBars({ values, color }: { values: number[]; color: string }) {
  const bars = levels(values, 8);
  return (
    <div className="kpi-bars" aria-hidden="true">
      {bars.map((l, i) => (
        <i key={i} style={{ height: `${12 + l * 88}%`, background: i === bars.length - 1 ? color : `${color}55` }} />
      ))}
    </div>
  );
}

/** Qualified Leads: thin vertical lines, like an equaliser. */
function Ticks({ values }: { values: number[] }) {
  const ticks = levels(values, 26);
  return (
    <div className="kpi-ticks" aria-hidden="true">
      {ticks.map((l, i) => (
        <i key={i} style={{ height: `${14 + l * 86}%`, opacity: 0.35 + (i / ticks.length) * 0.65 }} />
      ))}
    </div>
  );
}

/** Revenue: an angular staircase, not a curve. */
function Steps({ values }: { values: number[] }) {
  const lv = levels(values, 6);
  const W = 120;
  const H = 54;
  const step = W / lv.length;
  const y = (l: number) => H - (10 + l * 36);
  let d = `M0 ${H} V${y(lv[0])}`;
  lv.forEach((l, i) => {
    d += ` H${(i + 1) * step}`;
    if (i < lv.length - 1) d += ` V${y(lv[i + 1])}`;
  });
  d += ` V${H} Z`;
  return (
    <svg className="kpi-steps" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} fill="rgba(255,255,255,0.22)" stroke="rgba(255,255,255,0.9)" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="miter" />
    </svg>
  );
}

/** Connect Rate: a donut with the number in its middle. */
function Ring({ pct, color, children }: { pct: number; color: string; children: ReactNode }) {
  const r = 38;
  const circ = 2 * Math.PI * r;
  return (
    <div className="kpi-ring">
      <svg viewBox="0 0 92 92" aria-hidden="true">
        <circle cx="46" cy="46" r={r} fill="none" stroke={`${color}22`} strokeWidth="9" />
        <circle
          className="kpi-ring-arc" cx="46" cy="46" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round"
          strokeDasharray={circ} strokeDashoffset={circ * (1 - pct / 100)} transform="rotate(-90 46 46)"
          style={{ "--circ": circ } as CSSProperties}
        />
      </svg>
      <div className="kpi-ring-center">{children}</div>
    </div>
  );
}

/** Qualification Rate: a half-circle gauge. */
function Gauge({ pct, color, children }: { pct: number; color: string; children: ReactNode }) {
  const len = Math.PI * 50;
  const arc = "M10 58 A50 50 0 0 1 110 58";
  return (
    <div className="kpi-gauge">
      <svg viewBox="0 0 120 64" aria-hidden="true">
        <path d={arc} fill="none" stroke={`${color}22`} strokeWidth="10" strokeLinecap="round" />
        <path className="kpi-gauge-arc" d={arc} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - pct / 100)} style={{ "--circ": len } as CSSProperties} />
      </svg>
      <div className="kpi-gauge-center">{children}</div>
    </div>
  );
}

/** Appointments: a row of seven day dots, filled for the days that had any. */
function WeekDots({ values, color }: { values: number[]; color: string }) {
  const days = resample(values, 7);
  const letters = ["M", "T", "W", "T", "F", "S", "S"];
  return (
    <div className="kpi-weekdots" aria-hidden="true">
      {days.map((v, i) => (
        <span key={i}>
          <i style={v > 0 ? { background: color } : undefined} />
          <b>{letters[i]}</b>
        </span>
      ))}
    </div>
  );
}

/** Active Agents: a stack of avatars. */
function AvatarStack({ count, color }: { count: number; color: string }) {
  if (count === 0) {
    return (
      <div className="kpi-avatars is-empty" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span key={i} />
        ))}
      </div>
    );
  }
  const shown = Math.min(count, 4);
  return (
    <div className="kpi-avatars" aria-hidden="true">
      {Array.from({ length: shown }, (_, i) => (
        <span key={i} style={{ background: `linear-gradient(145deg, ${color}, ${color}bb)`, zIndex: shown - i }}>
          <Bot size={14} strokeWidth={2} />
        </span>
      ))}
      {count > shown && <span className="more">+{count - shown}</span>}
    </div>
  );
}

/** Open Alerts: a heartbeat line, red when something is open and flat green when all is clear. */
function Heartbeat({ active }: { active: boolean }) {
  return (
    <svg className={active ? "kpi-ecg is-active" : "kpi-ecg"} viewBox="0 0 120 34" preserveAspectRatio="none" aria-hidden="true">
      <path
        d={active ? "M0 17 H26 L32 17 L37 4 L43 30 L48 17 H72 L77 17 L81 9 L86 24 L90 17 H120" : "M0 17 H120"}
        fill="none" stroke={active ? "#ef4444" : "#22c55e"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

// ---- Revenue & Usage patterns -------------------------------------------------------------------

type Segs = NonNullable<KpiView["segments"]>;
const shown = (s: Segs[number]) => s.display ?? String(s.value);

/** Money over time: a smooth area with a dot on the latest day. */
function AreaTrend({ values, color }: { values: number[]; color: string }) {
  const lv = levels(values, 24);
  const W = 120;
  const H = 40;
  const pts: [number, number][] = lv.map((l, i) => [(i / (lv.length - 1)) * W, H - 4 - l * (H - 10)]);
  const line = smoothPath(pts);
  const last = pts[pts.length - 1];
  const gid = `ar-${color.replace("#", "")}`;
  return (
    <div className="kpi-area" aria-hidden="true">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.32" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${line} L${W},${H} L0,${H} Z`} fill={`url(#${gid})`} />
        <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <i style={{ top: `${(last[1] / H) * 100}%`, background: color, boxShadow: `0 0 0 4px ${color}33` }} />
    </div>
  );
}

/** A whole split into parts, with the amount of each part named underneath (revenue = margin + cost). */
function SplitBar({ segments }: { segments: Segs }) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  return (
    <div className="kpi-split">
      <div className="kpi-split-bar">
        {total > 0 ? (
          segments.map((s) => <i key={s.label} style={{ flex: Math.max(s.value, total * 0.04), background: s.color }} title={`${s.label} ${shown(s)}`} />)
        ) : (
          <i className="is-empty" />
        )}
      </div>
      <div className="kpi-split-legend">
        {segments.map((s) => (
          <span key={s.label}>
            <b style={{ background: s.color }} />
            <span>{s.label}</span>
            <em>{shown(s)}</em>
          </span>
        ))}
      </div>
    </div>
  );
}

/** Two amounts side by side on the same scale (revenue against cost for one call). */
function Versus({ segments }: { segments: Segs }) {
  const max = Math.max(1e-9, ...segments.map((s) => s.value));
  return (
    <div className="kpi-versus">
      {segments.map((s) => (
        <div key={s.label}>
          <div className="kpi-versus-head">
            <span>{s.label}</span>
            <em>{shown(s)}</em>
          </div>
          <div className="kpi-versus-track">
            <i style={{ width: s.value > 0 ? `${Math.max(4, (s.value / max) * 100)}%` : 0, background: `linear-gradient(90deg, ${s.color}aa, ${s.color})` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Top three as a podium: the tallest block is first place, with initials on top and revenue below. */
function Podium({ segments }: { segments: Segs }) {
  const top = segments.slice(0, 3);
  if (top.length === 0) {
    // No tenants yet: three empty places on the podium.
    return (
      <div className="kpi-podium is-empty" aria-hidden="true">
        {[1, 0, 2].map((i) => (
          <div key={i}>
            <span className="kpi-podium-av" />
            <i style={{ height: `${[78, 100, 62][i] * 0.52}%` }}>
              <b>{i + 1}</b>
            </i>
            <em>—</em>
          </div>
        ))}
      </div>
    );
  }
  const max = Math.max(1e-9, ...top.map((s) => s.value));
  const order = top.length === 3 ? [1, 0, 2] : top.map((_, i) => i); // 2nd, 1st, 3rd
  return (
    <div className="kpi-podium">
      {order.map((i) => {
        const s = top[i];
        return (
          <div key={s.label} title={s.label}>
            <span className="kpi-podium-av" style={{ background: `linear-gradient(145deg, ${s.color}, ${s.color}bb)` }}>{initialsOf(s.label)}</span>
            <i style={{ height: `${28 + (s.value / max) * 72}%`, background: `linear-gradient(180deg, ${s.color}, ${s.color}55)` }}>
              <b>{i + 1}</b>
            </i>
            <em>{shown(s)}</em>
          </div>
        );
      })}
    </div>
  );
}

/** One column per group (plan tier), tall for the big ones, with the amount on top. */
function Columns({ segments }: { segments: Segs }) {
  const max = Math.max(1e-9, ...segments.map((s) => s.value));
  return (
    <div className="kpi-columns">
      {segments.map((s) => (
        <div key={s.label}>
          <em>{shown(s)}</em>
          <i style={{ height: s.value > 0 ? `${14 + (s.value / max) * 86}%` : "6%", background: s.value > 0 ? `linear-gradient(180deg, ${s.color}, ${s.color}66)` : "rgba(41,123,85,0.14)" }} />
          <span>{s.label}</span>
        </div>
      ))}
    </div>
  );
}

/** A ring cut into parts, with the number in its middle and a legend beside it. */
function MixDonut({ segments, children }: { segments: Segs; children: ReactNode }) {
  const total = segments.reduce((sum, s) => sum + s.value, 0) || 1;
  const r = 34;
  const circ = 2 * Math.PI * r;
  const arcs = segments.map((s, i) => {
    const start = segments.slice(0, i).reduce((sum, x) => sum + (x.value / total) * circ, 0);
    return { s, len: Math.max(0, (s.value / total) * circ - 2), start };
  });
  return (
    <div className="kpi-donut">
      <div className="kpi-donut-ring">
        <svg viewBox="0 0 88 88" aria-hidden="true">
          <circle cx="44" cy="44" r={r} fill="none" stroke="rgba(41,123,85,0.1)" strokeWidth="11" />
          {arcs.map(({ s, len, start }) => (
            <circle
              key={s.label} cx="44" cy="44" r={r} fill="none" stroke={s.color} strokeWidth="11"
              strokeDasharray={`${len} ${circ - len}`} strokeDashoffset={-start} transform="rotate(-90 44 44)"
            />
          ))}
        </svg>
        <div className="kpi-donut-center">{children}</div>
      </div>
      <ul className="kpi-donut-legend">
        {segments.map((s) => (
          <li key={s.label}>
            <b style={{ background: s.color }} />
            <span>{s.label}</span>
            <em>{shown(s)}</em>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---- the card -----------------------------------------------------------------------------------

export function KpiCard({
  kpi,
  label,
  vsYesterday,
  rangeTotal,
  plain = false,
}: {
  kpi: KpiView;
  label: string;
  vsYesterday: string;
  rangeTotal: string;
  /** No count-up animation: used by the drag ghost and the panel previews, which must show the final value at once. */
  plain?: boolean;
}) {
  const Arrow = kpi.delta.dir === "up" ? ArrowUp : ArrowDown;
  const hasComparison = kpi.delta.pct !== "—";
  const loading = kpi.loading ?? false;
  const design: KpiDesign = kpi.design ?? "classic";

  const labelRow = (
    <div className="kpi-label">
      <span className="kpi-icon" style={{ color: kpi.color, background: `${kpi.color}1f` }}>
        <DashIcon name={kpi.icon} size={18} />
      </span>
      <span>{label}</span>
    </div>
  );
  const valueNode = loading ? <span className="skel skel-value" aria-label="Loading" /> : kpi.textValue || plain ? kpi.value : <CountUp value={kpi.value} />;
  const foot = loading ? (
    <span className="skel skel-line" />
  ) : kpi.caption ? (
    <span>{kpi.caption}</span>
  ) : hasComparison ? (
    <>
      <span className={`delta-pill ${kpi.delta.good ? "good" : "bad"}`}>
        <Arrow size={12} strokeWidth={2.8} />
        {kpi.delta.pct}
      </span>
      <span>{vsYesterday}</span>
    </>
  ) : (
    <span>{rangeTotal}</span>
  );
  const valueRow = (
    <div className={kpi.textValue ? "kpi-value is-text" : "kpi-value"} title={kpi.textValue ? kpi.value : undefined}>
      {valueNode}
    </div>
  );
  const footRow = kpi.hideFoot ? null : <div className="kpi-delta">{foot}</div>;
  const pct = percentOf(kpi.value);
  const count = countOf(kpi.value);
  const style = { "--kc": kpi.color } as CSSProperties;

  // While data is on its way every design shows the same plain skeleton, so the page does not jump around.
  if (loading) {
    return (
      <div className={`card kpi lift kpi--${design}`} style={style}>
        {labelRow}
        {valueRow}
        {footRow}
        <div className="kpi-spark">
          <span className="skel skel-spark" />
        </div>
      </div>
    );
  }

  let body: ReactNode;
  switch (design) {
    case "area":
      body = (
        <>
          {labelRow}
          {valueRow}
          {footRow}
          <div className="kpi-visual is-flush">
            <AreaTrend values={kpi.trend} color={kpi.color} />
          </div>
        </>
      );
      break;
    case "split":
      body = (
        <>
          {labelRow}
          {valueRow}
          {footRow}
          <div className="kpi-pad kpi-pad-end">
            <SplitBar segments={kpi.segments ?? []} />
          </div>
        </>
      );
      break;
    case "versus":
      body = (
        <>
          {labelRow}
          {valueRow}
          {footRow}
          <div className="kpi-pad kpi-pad-end">
            <Versus segments={kpi.segments ?? []} />
          </div>
        </>
      );
      break;
    case "podium":
      body = (
        <>
          {labelRow}
          {valueRow}
          {footRow}
          <div className="kpi-visual">
            <Podium segments={kpi.segments ?? []} />
          </div>
        </>
      );
      break;
    case "columns":
      body = (
        <>
          {labelRow}
          {valueRow}
          {footRow}
          <div className="kpi-visual">
            <Columns segments={kpi.segments ?? []} />
          </div>
        </>
      );
      break;
    case "donut":
      body = (
        <>
          {labelRow}
          <div className="kpi-pad kpi-pad-grow">
            <MixDonut segments={kpi.segments ?? []}>{valueNode}</MixDonut>
          </div>
          {footRow}
        </>
      );
      break;
    case "composition":
      body = (
        <>
          {labelRow}
          {valueRow}
          {footRow}
          <div className="kpi-pad">
            <Composition segments={kpi.segments ?? []} />
          </div>
        </>
      );
      break;
    case "stack":
      body = (
        <>
          {labelRow}
          <div className="kpi-split-row">
            {valueRow}
            <span className="kpi-stack-note">{kpi.caption ?? ""}</span>
          </div>
          <div className="kpi-pad">
            <PriorityStack segments={kpi.segments ?? []} />
          </div>
        </>
      );
      break;
    case "roster":
      body = (
        <>
          {labelRow}
          <div className="kpi-split-row">
            {valueRow}
            <Roster people={kpi.people ?? []} count={count} />
          </div>
          {footRow}
        </>
      );
      break;
    case "bars":
      body = (
        <>
          {labelRow}
          {valueRow}
          {footRow}
          <div className="kpi-visual">
            <MiniBars values={kpi.trend} color={kpi.color} />
          </div>
        </>
      );
      break;
    case "ring":
      body = (
        <>
          {labelRow}
          <div className="kpi-center">
            <Ring pct={pct} color={kpi.color}>
              <span className="kpi-ring-val">{plain ? kpi.value : <CountUp value={kpi.value} />}</span>
            </Ring>
          </div>
          {footRow}
        </>
      );
      break;
    case "dark":
      body = (
        <>
          {labelRow}
          {valueRow}
          {footRow}
          <div className="kpi-visual">
            <Ticks values={kpi.trend} />
          </div>
        </>
      );
      break;
    case "gauge":
      body = (
        <>
          {labelRow}
          <div className="kpi-center">
            <Gauge pct={pct} color={kpi.color}>
              <span className="kpi-gauge-val">{plain ? kpi.value : <CountUp value={kpi.value} />}</span>
            </Gauge>
          </div>
          {footRow}
        </>
      );
      break;
    case "calendar":
      body = (
        <>
          {labelRow}
          <div className="kpi-cal-row">
            <div className="kpi-cal" style={{ borderColor: `${kpi.color}55` }}>
              <div className="kpi-cal-top" style={{ background: kpi.color }}>
                <i />
                <i />
              </div>
              <div className="kpi-cal-num">{valueNode}</div>
            </div>
            <div className="kpi-cal-side">{foot}</div>
          </div>
          <div className="kpi-visual">
            <WeekDots values={kpi.trend} color={kpi.color} />
          </div>
        </>
      );
      break;
    case "solid":
      body = (
        <>
          {labelRow}
          {valueRow}
          {footRow}
          <div className="kpi-visual is-flush">
            <Steps values={kpi.trend} />
          </div>
        </>
      );
      break;
    case "progress":
      body = (
        <>
          {labelRow}
          {valueRow}
          <div className="kpi-pad">
            <div className="kpi-meter" aria-hidden="true">
              <span style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${kpi.color}aa, ${kpi.color})` }} />
              {[25, 50, 75].map((t) => (
                <i key={t} style={{ left: `${t}%` }} />
              ))}
            </div>
            <div className="kpi-meter-scale" aria-hidden="true">
              <span>0</span>
              <span>50</span>
              <span>100</span>
            </div>
          </div>
          {footRow}
        </>
      );
      break;
    case "avatars":
      body = (
        <>
          {labelRow}
          <div className="kpi-split-row">
            {valueRow}
            <AvatarStack count={count} color={kpi.color} />
          </div>
          {footRow}
        </>
      );
      break;
    case "alert":
      body = (
        <>
          <div className="kpi-alert-top">
            {labelRow}
            <span className={count > 0 ? "kpi-pulse is-on" : "kpi-pulse"} aria-hidden="true" />
          </div>
          {valueRow}
          <div className="kpi-pad">
            <span className={count > 0 ? "kpi-alert-pill" : "kpi-alert-pill is-clear"}>{kpi.caption ?? ""}</span>
          </div>
          <div className="kpi-visual">
            <Heartbeat active={count > 0} />
          </div>
        </>
      );
      break;
    case "chips":
      body = (
        <>
          {labelRow}
          {valueRow}
          <div className="kpi-pad">
            <div className="kpi-chips-row" aria-hidden={!kpi.chips?.length}>
              {kpi.chips && kpi.chips.length > 0 ? (
                <>
                  {kpi.chips.slice(0, 4).map((c) => (
                    <span key={c}>{c}</span>
                  ))}
                  {kpi.chips.length > 4 && <span className="more">+{kpi.chips.length - 4}</span>}
                </>
              ) : (
                [0, 1, 2].map((i) => <span key={i} className="ghost" />)
              )}
            </div>
          </div>
          {footRow}
        </>
      );
      break;
    case "spotlight":
      body = (
        <>
          {labelRow}
          <div className="kpi-spot">
            <span className="kpi-spot-avatar" style={kpi.value === "—" ? undefined : { background: `linear-gradient(145deg, ${kpi.color}, ${kpi.color}aa)` }}>
              {spotInitials(kpi.value)}
              <b>
                <Trophy size={11} strokeWidth={2.4} />
              </b>
            </span>
            <div className="kpi-spot-text">{valueRow}</div>
          </div>
          {footRow}
        </>
      );
      break;
    default:
      body = (
        <>
          {labelRow}
          {valueRow}
          {footRow}
          <div className="kpi-visual">
            <DotMatrix values={kpi.trend} color={kpi.color} />
          </div>
        </>
      );
  }

  return (
    <div className={`card kpi lift kpi--${design}`} style={style}>
      {body}
    </div>
  );
}
