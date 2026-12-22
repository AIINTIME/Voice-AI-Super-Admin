"use client";

import { useId, type ReactNode } from "react";
import { smoothPath, type Point } from "@/app/components/dashboard/smooth-path";
import { cn } from "@/app/common/lib/utils";
import { TONE_FILL, type Tone } from "@/app/components/founder/overview-ui";

/** Small SVG charts for the Founder Overview. Every chart takes numbers that come from the API and describes itself to screen readers. */

export interface DonutSegment {
  key: string;
  value: number;
  tone: Tone;
  label: string;
}

const TWO_PI = Math.PI * 2;

/** Arcs of a circle: one per segment, a small gap between them. `children` is the centre. A total of 0 draws the empty track only. */
export function Donut({ segments, size = 132, stroke = 15, ariaLabel, children }: { segments: DonutSegment[]; size?: number; stroke?: number; ariaLabel: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = TWO_PI * r;
  const total = segments.reduce((s, x) => s + x.value, 0);
  const live = segments.filter((s) => s.value > 0);
  const gap = live.length > 1 ? 5 : 0;
  let offset = 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg role="img" aria-label={ariaLabel} viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#EAF2ED" strokeWidth={stroke} />
        {total > 0 &&
          live.map((s) => {
            const len = Math.max(0, (s.value / total) * c - gap);
            const el = (
              <circle key={s.key} className="ov-arc" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={TONE_FILL[s.tone]} strokeWidth={stroke} strokeLinecap="butt" strokeDasharray={`${len} ${c}`} strokeDashoffset={-offset} />
            );
            offset += (s.value / total) * c;
            return el;
          })}
      </svg>
      {children && <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>}
    </div>
  );
}

/** Legend for a donut: colour dot, label and number, one per line. */
export function Legend({ segments }: { segments: DonutSegment[] }) {
  return (
    <ul className="flex min-w-0 max-w-[300px] flex-1 flex-col gap-2">
      {segments.map((s) => (
        <li key={s.key} className="flex items-center gap-2 text-[14.5px] max-sm:text-[15.5px]">
          <i aria-hidden="true" className="block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: TONE_FILL[s.tone] }} />
          <span className="min-w-0 flex-1 truncate text-ink-muted">{s.label}</span>
          <b className="font-semibold tabular-nums text-ink">{s.value}</b>
        </li>
      ))}
    </ul>
  );
}

/** One ring that fills to `pct`. `onDark` swaps the colours for a dark background. */
export function Ring({ pct, tone = "green", size = 56, stroke = 7, onDark, ariaLabel, children }: { pct: number; tone?: Tone; size?: number; stroke?: number; onDark?: boolean; ariaLabel: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = TWO_PI * r;
  const filled = (Math.min(100, Math.max(0, pct)) / 100) * c;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg role="img" aria-label={ariaLabel} viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={onDark ? "rgba(255,255,255,0.22)" : "#EAF2ED"} strokeWidth={stroke} />
        {filled > 0 && <circle className="ov-arc" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={onDark ? "#ffffff" : TONE_FILL[tone]} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${filled} ${c}`} />}
      </svg>
      {children && <div className="absolute inset-0 flex items-center justify-center text-center">{children}</div>}
    </div>
  );
}

/** A tiny trend line with a soft fill, for a headline tile. A flat series draws a flat line. */
export function Sparkline({ values, tone = "green", ariaLabel }: { values: number[]; tone?: Tone; ariaLabel: string }) {
  const id = useId();
  const w = 96;
  const h = 34;
  const max = Math.max(1, ...values);
  const pts: Point[] = values.map((v, i) => [values.length === 1 ? w / 2 : (i / (values.length - 1)) * (w - 6) + 3, h - 4 - (v / max) * (h - 10)]);
  const line = smoothPath(pts);
  const last = pts[pts.length - 1];
  return (
    <svg role="img" aria-label={ariaLabel} viewBox={`0 0 ${w} ${h}`} width={w} height={h} className="shrink-0 overflow-visible">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={TONE_FILL[tone]} stopOpacity="0.32" />
          <stop offset="100%" stopColor={TONE_FILL[tone]} stopOpacity="0" />
        </linearGradient>
      </defs>
      {pts.length > 1 && <path className="ov-fade" d={`${line} L${last[0]},${h} L${pts[0][0]},${h} Z`} fill={`url(#${id})`} />}
      {pts.length > 1 && <path className="ov-line" pathLength={1} d={line} fill="none" stroke={TONE_FILL[tone]} strokeWidth="2.2" strokeLinecap="round" />}
      {last && <circle className="ov-fade" cx={last[0]} cy={last[1]} r="3.2" fill="#fff" stroke={TONE_FILL[tone]} strokeWidth="2" />}
    </svg>
  );
}

/** A larger smooth area chart for a short series, with a label and the number under every point. The last point is the current month. */
export function AreaTrend({ items, tone = "green", ariaLabel }: { items: { label: string; count: number }[]; tone?: Tone; ariaLabel: string }) {
  const id = useId();
  const w = 300;
  const h = 84;
  const n = items.length;
  const max = Math.max(1, ...items.map((i) => i.count));
  const pts: Point[] = items.map((it, i) => [((i + 0.5) / n) * w, h - 8 - (it.count / max) * (h - 22)]);
  const line = smoothPath(pts);
  return (
    <div role="img" aria-label={ariaLabel}>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" className="mx-auto block max-w-[520px] overflow-visible" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={TONE_FILL[tone]} stopOpacity="0.35" />
            <stop offset="100%" stopColor={TONE_FILL[tone]} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2={w} y1={h - 8 - f * (h - 22)} y2={h - 8 - f * (h - 22)} stroke="#E3EEE7" strokeDasharray="3 5" />
        ))}
        <path className="ov-fade" d={`${line} L${pts[n - 1][0]},${h} L${pts[0][0]},${h} Z`} fill={`url(#${id})`} />
        <path className="ov-line" pathLength={1} d={line} fill="none" stroke={TONE_FILL[tone]} strokeWidth="2.6" strokeLinecap="round" />
        {pts.map((p, i) => (
          <circle key={i} className="ov-fade" cx={p[0]} cy={p[1]} r={i === n - 1 ? 4.5 : 3} fill="#fff" stroke={TONE_FILL[tone]} strokeWidth={i === n - 1 ? 2.6 : 2} />
        ))}
      </svg>
      <div className="mx-auto mt-1 flex max-w-[520px]">
        {items.map((it, i) => (
          <div key={`${it.label}-${i}`} className="flex min-w-0 flex-1 flex-col items-center">
            <b className={cn("text-[14.5px] font-semibold tabular-nums max-sm:text-[15.5px]", i === n - 1 ? "text-ink" : "text-ink-muted")}>{it.count}</b>
            <span className="text-[12.5px] text-ink-muted max-sm:text-[13.5px]">{it.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** A funnel: each stage is a centred bar, narrower than the one above by its share. Every stage is a subset of the one before. */
export function Funnel({ stages }: { stages: { key: string; label: string; value: number; tone: Tone }[] }) {
  const top = Math.max(1, stages[0]?.value ?? 1);
  return (
    <ol className="flex flex-col gap-2">
      {stages.map((s, i) => {
        const share = Math.round((s.value / top) * 100);
        return (
          <li key={s.key}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-[14.5px] max-sm:text-[15.5px]">
              <span className="min-w-0 truncate font-medium text-ink">{s.label}</span>
              <span className="shrink-0 tabular-nums text-ink-muted">
                <b className="font-semibold text-ink">{s.value}</b>
                {i > 0 && ` · ${share}%`}
              </span>
            </div>
            <div className="mx-auto h-[14px] overflow-hidden rounded-full bg-[#EEF4F0]" style={{ width: `${100 - i * 9}%` }}>
              <i className="ov-grow block h-full rounded-full" style={{ width: `${Math.max(s.value > 0 ? 4 : 0, share)}%`, background: `linear-gradient(90deg, ${TONE_FILL[s.tone]}, ${TONE_FILL[s.tone]}cc)`, animationDelay: `${0.15 + i * 0.1}s` }} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Horizontal bars on one scale, the longest bar filling the width. Each row has its own number text. */
export function HBars({ items }: { items: { key: string; label: string; value: number; text: string; tone: Tone; note?: string }[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="flex flex-col gap-3">
      {items.map((it, i) => (
        <li key={it.key}>
          <div className="flex items-baseline justify-between gap-3 text-[14.5px] max-sm:text-[15.5px]">
            <span className="min-w-0 truncate font-medium text-ink">{it.label}</span>
            <span className="shrink-0 tabular-nums text-ink-muted">{it.text}</span>
          </div>
          <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-[#EEF4F0]">
            <i className="ov-grow block h-full rounded-full" style={{ width: `${Math.max(it.value > 0 ? 3 : 0, (it.value / max) * 100)}%`, background: `linear-gradient(90deg, ${TONE_FILL[it.tone]}, ${TONE_FILL[it.tone]}bb)`, animationDelay: `${0.15 + i * 0.08}s` }} />
          </div>
          {it.note && <p className="mt-0.5 text-[13.5px] text-status-danger-text max-sm:text-[14.5px]">{it.note}</p>}
        </li>
      ))}
    </ul>
  );
}

/** Upright bars, one per category, on one scale. Each bar has its number above it and its label under it. */
export function ColumnBars({ items, ariaLabel }: { items: { key: string; label: string; value: number; tone: Tone }[]; ariaLabel: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div role="img" aria-label={ariaLabel} className="flex h-[132px] items-end gap-3">
      {items.map((it, i) => (
        <div key={it.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
          <b className="text-[14.5px] font-semibold tabular-nums text-ink max-sm:text-[15.5px]">{it.value}</b>
          <i
            className="ov-rise block w-full max-w-[44px] rounded-t-lg"
            style={{ height: `${Math.max(it.value > 0 ? 8 : 3, (it.value / max) * 80)}px`, background: `linear-gradient(180deg, ${TONE_FILL[it.tone]}, ${TONE_FILL[it.tone]}99)`, ["--i" as string]: i }}
          />
          <span className="w-full truncate text-center text-[12.5px] text-ink-muted max-sm:text-[13.5px]">{it.label}</span>
        </div>
      ))}
    </div>
  );
}
