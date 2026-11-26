"use client";

import { useId } from "react";
import { DAY_LABELS } from "@/app/mockup-data/founder-revenue";

/** React ids hold colons, which are not safe inside url(#...). */
function useSvgId() {
  return useId().replace(/[^a-zA-Z0-9_-]/g, "");
}

/** A small trend line with a soft fill, drawn edge to edge. No axes. */
export function Sparkline({ values, color, label }: { values: readonly number[]; color: string; label: string }) {
  const id = useSvgId();
  const W = 200, H = 56, P = 3;
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const x = (i: number) => (i / (values.length - 1)) * W;
  const y = (v: number) => P + (1 - (v - min) / span) * (H - P * 2);
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label} className="h-[52px] w-full">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.32" />
          <stop offset="1" stopColor={color} stopOpacity="0.04" />
        </linearGradient>
      </defs>
      <path d={`${line} L${W},${H} L0,${H} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export interface ChartSeries {
  values: readonly number[];
  color: string;
  /** Text in the badge on the last point. */
  badge: string;
}

/** Daily line chart with one or more series, dots on every point, a badge on each last point and an optional dashed target line.
 *  `ticks` run bottom to top; the first and last set the axis range. */
export function LineChart({ series, ticks, format, target, label }: { series: readonly ChartSeries[]; ticks: readonly number[]; format: (v: number) => string; target?: number; label: string }) {
  const uid = useSvgId();
  const W = 640, H = 260, L = 50, R = 38, T = 40, B = 38;
  const min = ticks[0], max = ticks[ticks.length - 1];
  const n = series[0].values.length;
  const x = (i: number) => L + (i / (n - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-auto w-full">
      <defs>
        {series.map((s, k) => (
          <linearGradient key={k} id={`${uid}-${k}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={s.color} stopOpacity="0.24" />
            <stop offset="1" stopColor={s.color} stopOpacity="0.02" />
          </linearGradient>
        ))}
      </defs>
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={L} x2={W - R} y1={y(tick)} y2={y(tick)} stroke="#E4EFE8" strokeDasharray={tick === min ? undefined : "3 4"} />
          <text x={L - 10} y={y(tick) + 4} textAnchor="end" fontSize="12" fill="#4B5B52">{format(tick)}</text>
        </g>
      ))}
      {Array.from({ length: n }, (_, i) =>
        i % 3 === 0 ? (
          <text key={i} x={x(i)} y={H - 12} textAnchor="middle" fontSize="11.5" fill="#4B5B52">{DAY_LABELS[i]}</text>
        ) : null
      )}
      {target !== undefined && <line x1={L} x2={W - R} y1={y(target)} y2={y(target)} stroke="#8CCBA6" strokeWidth="1.2" strokeDasharray="5 4" />}
      {series.map((s, k) => {
        const pts = s.values.map((v, i) => [x(i), y(v)] as const);
        const line = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
        const [lx, ly] = pts[pts.length - 1];
        const badgeW = s.badge.length * 8 + 20;
        return (
          <g key={k}>
            <path d={`${line} L${lx.toFixed(1)},${H - B} L${L},${H - B} Z`} fill={`url(#${uid}-${k})`} />
            <path d={line} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {pts.map(([px, py], i) => (i === pts.length - 1 ? null : <circle key={i} cx={px} cy={py} r="2.6" fill="#fff" stroke={s.color} strokeWidth="1.4" />))}
            <circle cx={lx} cy={ly} r="4.5" fill={s.color} stroke="#fff" strokeWidth="1.8" />
            <rect x={lx - badgeW / 2} y={ly - 38} width={badgeW} height="24" rx="6" fill={s.color} />
            <path d={`M${lx - 5},${ly - 14} L${lx + 5},${ly - 14} L${lx},${ly - 8} Z`} fill={s.color} />
            <text x={lx} y={ly - 21.5} textAnchor="middle" fontSize="12" fontWeight="700" fill="#fff">{s.badge}</text>
          </g>
        );
      })}
    </svg>
  );
}
