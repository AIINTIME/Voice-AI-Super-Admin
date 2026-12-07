"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { CSSProperties, MouseEvent as ReactMouseEvent } from "react";
import { DAY_LABELS } from "@/app/mockup-data/founder-revenue";

/** Charts for Founder > Revenue & Usage only. Kept separate from the shared `revenue-charts.tsx` / `ue-charts.tsx`
 *  (used by Unit Economics and Client Portfolio too) so this page's animated, more illustrative style never leaks
 *  into those other pages. */

const GREEN = "#1E9E5A";
const GREEN_LIGHT = "#86E3B4";

function useSvgId() {
  return useId().replace(/[^a-zA-Z0-9_-]/g, "");
}

/** Cubic-bezier commands (no leading `M`) tracing a smooth catmull-rom curve through a point list — used both to
 *  draw a line forward and, reversed, to trace the same curve backward when closing a filled band. */
function curveSegment(pts: readonly (readonly [number, number])[]): string {
  const d: string[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d.push(`C ${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`);
  }
  return d.join(" ");
}

/** Smooth catmull-rom-to-bezier curve through a point list — a modern, rounded line instead of jagged straight
 *  segments. Falls back to a single point gracefully. */
function smoothPath(pts: readonly (readonly [number, number])[]): string {
  if (!pts.length) return "";
  if (pts.length < 2) return `M ${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
  return `M ${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)} ${curveSegment(pts)}`;
}

/** Tracks entries into the viewport and returns a `playKey` that increments every time the element transitions
 *  from hidden to visible — never while it stays continuously visible, so nothing re-triggers on its own. 0 means
 *  "never shown yet". Key an animated subtree on this value (e.g. `` <g key={`play-${playKey}`}> ``): a fresh key forces React to
 *  remount it, which restarts every CSS animation inside from its very first frame — so scrolling away and back
 *  replays the entrance automatically, with no manual animation-state bookkeeping. */
function useInView<T extends Element>(threshold = 0.3) {
  const ref = useRef<T | null>(null);
  // Always starts at 0 (on both server and client) so hydration never has to reconcile a mismatch; real viewport
  // checks only happen once mounted, client-side, in the effect below.
  const [playKey, setPlayKey] = useState(0);
  const wasIn = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      const raf = requestAnimationFrame(() => setPlayKey((k) => k + 1));
      return () => cancelAnimationFrame(raf);
    }
    const io = new IntersectionObserver(
      (entries) => {
        const isIn = entries[0]?.isIntersecting ?? false;
        if (isIn && !wasIn.current) setPlayKey((k) => k + 1);
        wasIn.current = isIn;
      },
      { threshold }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return [ref, playKey] as const;
}

/** Counts up from 0 to `target` on every mount, eased out over `duration`ms. Give the element that renders this a
 *  `key` tied to the chart's `playKey` so each fresh viewport entry remounts it and the count restarts at zero.
 *  Jumps straight to the target under `prefers-reduced-motion`. */
function useCountUp(target: number, duration = 1000) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    const reduced = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      const raf = requestAnimationFrame(() => setValue(target));
      return () => cancelAnimationFrame(raf);
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setValue(target * (1 - (1 - t) ** 3));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return value;
}

/** A value badge with a count-up number, shared by all three line charts as their one common finishing touch —
 *  each chart's primary reveal animation is otherwise bespoke. Remounts (and recounts) whenever `badgeKey` changes. */
function EndBadge({ badgeKey, x, y, value, format, color, delay = 0, pointer = true }: { badgeKey: number; x: number; y: number; value: number; format: (v: number) => string; color: string; delay?: number; pointer?: boolean }) {
  return <EndBadgeInner key={badgeKey} x={x} y={y} value={value} format={format} color={color} delay={delay} pointer={pointer} />;
}
function EndBadgeInner({ x, y, value, format, color, delay, pointer }: { x: number; y: number; value: number; format: (v: number) => string; color: string; delay: number; pointer: boolean }) {
  const count = useCountUp(value, 1100);
  const text = format(count);
  const w = text.length * 8 + 22;
  return (
    <g className="rev-pop" style={{ animationDelay: `${delay}s` }}>
      <rect x={x - w / 2} y={y - (pointer ? 40 : 34)} width={w} height={pointer ? 26 : 22} rx="6" fill={color} />
      {pointer && <path d={`M${x - 5},${y - 14} L${x + 5},${y - 14} L${x},${y - 8} Z`} fill={color} />}
      <text x={x} y={y - (pointer ? 22 : 19.5)} textAnchor="middle" fontSize={pointer ? "12.5" : "11.5"} fontWeight="700" fill="#fff">{text}</text>
    </g>
  );
}

/** Maps pointer position to the nearest data index within a plot area, for hover tooltips. */
function useNearestIndex(n: number, left: number, right: number, width: number) {
  const [hover, setHover] = useState<number | null>(null);
  const onMove = (e: ReactMouseEvent<SVGRectElement>) => {
    const svg = e.currentTarget.ownerSVGElement;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const loc = pt.matrixTransform(ctm.inverse());
    const idx = Math.round(((loc.x - left) / (width - left - right)) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, idx)));
  };
  return { hover, onMove, onLeave: () => setHover(null) };
}

/** A small dark tooltip card (matches the app's existing dark floating-menu style) anchored near a hovered point.
 *  Keyed on the hovered index by the caller so it pops in fresh as the pointer moves from point to point. */
function TooltipCard({ x, y, title, rows, align }: { x: number; y: number; title: string; rows: readonly { label: string; value: string; color: string }[]; align: "left" | "right" }) {
  const longest = Math.max(title.length, ...rows.map((r) => r.label.length + r.value.length + 4));
  const width = longest * 6.1 + 24;
  const height = 22 + rows.length * 17;
  const bx = align === "right" ? x + 10 : x - 10 - width;
  return (
    <g className="rev-tooltip" style={{ pointerEvents: "none" }}>
      <rect x={bx} y={y} width={width} height={height} rx="8" fill="#121614" />
      <text x={bx + 11} y={y + 16} fontSize="11" fontWeight="700" fill="#fff">{title}</text>
      {rows.map((r, i) => (
        <g key={r.label}>
          <circle cx={bx + 13} cy={y + 16 + 17 * (i + 1) - 4} r="3" fill={r.color} />
          <text x={bx + 22} y={y + 16 + 17 * (i + 1)} fontSize="11" fill="#D7E6DD">{r.label}</text>
          <text x={bx + width - 11} y={y + 16 + 17 * (i + 1)} fontSize="11" fontWeight="700" textAnchor="end" fill="#fff">{r.value}</text>
        </g>
      ))}
    </g>
  );
}

/** Small polygon helper for the Token Consumption chart's per-day band segments. */
function quad(a: readonly [number, number], b: readonly [number, number], c: readonly [number, number], d: readonly [number, number]): string {
  return `M ${a[0].toFixed(2)} ${a[1].toFixed(2)} L ${b[0].toFixed(2)} ${b[1].toFixed(2)} L ${c[0].toFixed(2)} ${c[1].toFixed(2)} L ${d[0].toFixed(2)} ${d[1].toFixed(2)} Z`;
}

/** The one small piece of motion every chart on this page shares: badges pop in, and a hovered tooltip pops in
 *  fresh each time the pointer lands on a new point. Each chart's primary reveal animation below is bespoke. */
const SHARED_MOTION_CSS = `
  @keyframes rev-pop { from { opacity: 0; transform: scale(0.5); } to { opacity: 1; transform: none; } }
  @keyframes rev-tooltip-in { from { opacity: 0; transform: scale(0.9); } to { opacity: 1; transform: none; } }
  .rev-pop { transform-box: fill-box; transform-origin: center; animation: rev-pop 0.4s ease both; }
  .rev-tooltip { transform-box: fill-box; transform-origin: center; animation: rev-tooltip-in 0.15s ease both; }
  @media (prefers-reduced-motion: reduce) {
    .rev-pop, .rev-tooltip { animation: none !important; }
  }
`;

/** Revenue Trend's own motion: the line draws itself on with a true stroke animation while a comet travels the
 *  exact curve alongside it (CSS motion path), and the gradient fill wipes in underneath. */
const TREND_MOTION_CSS = `
  @keyframes rev-t-draw { to { stroke-dashoffset: 0; } }
  @keyframes rev-t-fill { to { width: var(--rev-fullw); } }
  @keyframes rev-t-comet { 0% { opacity: 1; offset-distance: 0%; } 90% { opacity: 1; } 100% { opacity: 0; offset-distance: 100%; } }
  .rev-t-line { stroke-dasharray: 1; stroke-dashoffset: 1; animation: rev-t-draw 1.15s cubic-bezier(0.22, 1, 0.36, 1) both; }
  .rev-t-fill { width: 0; animation: rev-t-fill 1.15s cubic-bezier(0.22, 1, 0.36, 1) both; }
  .rev-t-comet { offset-rotate: 0deg; animation: rev-t-comet 1.15s cubic-bezier(0.3, 0, 0.4, 1) both; }
  @media (prefers-reduced-motion: reduce) {
    .rev-t-line { animation: none !important; stroke-dashoffset: 0 !important; }
    .rev-t-fill { animation: none !important; width: var(--rev-fullw) !important; }
    .rev-t-comet { animation: none !important; opacity: 0 !important; }
  }
`;

/** Area line chart — the Revenue Trend hero chart: one clean smooth curve that draws itself on stroke-first with
 *  a travelling comet dot riding the exact path, a soft gradient fill wiping in beneath it, a hover crosshair with
 *  a tooltip, and a count-up badge on the last point. `ticks` run bottom to top. The whole reveal replays every
 *  time this chart scrolls back into view. */
export function TrendLine({ values, ticks, format, label }: { values: number[]; ticks: number[]; format: (v: number) => string; label: string }) {
  const uid = useSvgId();
  const [ref, playKey] = useInView<SVGSVGElement>();
  const W = 760, H = 250, L = 52, R = 24, T = 36, B = 40;
  const max = ticks[ticks.length - 1];
  const n = values.length;
  const x = (i: number) => L + (i / (n - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const pts = values.map((v, i) => [x(i), y(v)] as const);
  const line = smoothPath(pts);
  const [fx, fy] = pts[0];
  const [lx, ly] = pts[n - 1];
  const area = `${line} L ${lx.toFixed(2)} ${(H - B).toFixed(2)} L ${fx.toFixed(2)} ${(H - B).toFixed(2)} Z`;
  const { hover, onMove, onLeave } = useNearestIndex(n, L, R, W);

  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-auto w-full">
      <style>{SHARED_MOTION_CSS + TREND_MOTION_CSS}</style>
      <defs>
        <linearGradient id={`${uid}-fill`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={GREEN} stopOpacity="0.24" />
          <stop offset="0.6" stopColor={GREEN} stopOpacity="0.07" />
          <stop offset="1" stopColor={GREEN} stopOpacity="0" />
        </linearGradient>
      </defs>
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={L} x2={W - R} y1={y(tick)} y2={y(tick)} stroke="#EBF2EE" strokeDasharray={tick === 0 ? undefined : "3 4"} />
          <text x={L - 10} y={y(tick) + 4} textAnchor="end" fontSize="12" fill="#5A6B61">{format(tick)}</text>
        </g>
      ))}
      {values.map((_, i) => (i % 3 === 0 ? <text key={i} x={x(i)} y={H - 14} textAnchor="middle" fontSize="12" fill="#5A6B61">{DAY_LABELS[i]}</text> : null))}

      {playKey > 0 && (
        <g key={`play-${playKey}`}>
          <defs>
            <clipPath id={`${uid}-clip`}>
              <rect className="rev-t-fill" x={L} y="0" height={H} style={{ "--rev-fullw": `${(W - L - R).toFixed(2)}px` } as CSSProperties} />
            </clipPath>
          </defs>
          <path d={area} fill={`url(#${uid}-fill)`} clipPath={`url(#${uid}-clip)`} />
          <path className="rev-t-line" d={line} pathLength={1} fill="none" stroke={GREEN} strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" />
          <circle className="rev-t-comet" r="5" fill={GREEN} style={{ offsetPath: `path('${line}')` } as CSSProperties} />
          <circle cx={fx} cy={fy} r="4" fill="#fff" stroke={GREEN} strokeWidth="1.6" className="rev-pop" />
          <EndBadge badgeKey={playKey} x={lx} y={ly} value={values[n - 1]} format={format} color={GREEN} delay={0.95} />
        </g>
      )}

      {hover !== null && (
        <g key={`hover-${hover}`}>
          <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke={GREEN} strokeOpacity="0.3" strokeDasharray="2 3" />
          <circle cx={x(hover)} cy={y(values[hover])} r="4.5" fill={GREEN} stroke="#fff" strokeWidth="2" />
          <TooltipCard x={x(hover)} y={Math.max(T, y(values[hover]) - 50)} title={DAY_LABELS[hover]} rows={[{ label: "Revenue", value: format(values[hover]), color: GREEN }]} align={hover > n * 0.6 ? "left" : "right"} />
        </g>
      )}

      <rect x={L} y="0" width={W - L - R} height={H} fill="transparent" onMouseMove={onMove} onMouseLeave={onLeave} />
    </svg>
  );
}

export interface ChartSeries {
  values: readonly number[];
  color: string;
  /** Text in the badge on the last point. */
  badge: string;
}

/** Token Consumption's own motion: 30 thin day-to-day "panels" (the band and both lines, each split into one
 *  segment per day) pop open one after another, left to right — a sequential expansion rather than a single
 *  continuous wipe, so the comparison visibly assembles itself piece by piece. */
const BAND_MOTION_CSS = `
  @keyframes rev-seg-expand { from { opacity: 0; transform: scaleY(0.12); } to { opacity: 1; transform: scaleY(1); } }
  .rev-seg { transform-box: fill-box; transform-origin: center; animation: rev-seg-expand 0.4s cubic-bezier(0.22, 1, 0.36, 1) both; }
  @media (prefers-reduced-motion: reduce) {
    .rev-seg { animation: none !important; }
  }
`;

/** Token Consumption chart — two series (actual vs. an estimated baseline) with the gap between them shaded as a
 *  "savings band". The baseline is dashed to read as the counterfactual; the actual line is solid. Built from one
 *  small panel per day so the whole comparison can expand into place segment by segment. */
export function ComparisonBandChart({ baseline, actual, ticks, format, label }: { baseline: ChartSeries; actual: ChartSeries; ticks: readonly number[]; format: (v: number) => string; label: string }) {
  const [ref, playKey] = useInView<SVGSVGElement>();
  const W = 640, H = 260, L = 50, R = 38, T = 40, B = 38;
  const min = ticks[0], max = ticks[ticks.length - 1];
  const n = actual.values.length;
  const x = (i: number) => L + (i / (n - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const basePts = baseline.values.map((v, i) => [x(i), y(v)] as const);
  const actPts = actual.values.map((v, i) => [x(i), y(v)] as const);
  const segDelay = 0.026;
  const { hover, onMove, onLeave } = useNearestIndex(n, L, R, W);

  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-auto w-full">
      <style>{SHARED_MOTION_CSS + BAND_MOTION_CSS}</style>
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={L} x2={W - R} y1={y(tick)} y2={y(tick)} stroke="#EBF2EE" strokeDasharray={tick === min ? undefined : "3 4"} />
          <text x={L - 10} y={y(tick) + 4} textAnchor="end" fontSize="12" fill="#5A6B61">{format(tick)}</text>
        </g>
      ))}
      {Array.from({ length: n }, (_, i) => (i % 3 === 0 ? <text key={i} x={x(i)} y={H - 12} textAnchor="middle" fontSize="11.5" fill="#5A6B61">{DAY_LABELS[i]}</text> : null))}

      {playKey > 0 && (
        <g key={`play-${playKey}`}>
          {Array.from({ length: n - 1 }, (_, i) => (
            <path key={`b${i}`} className="rev-seg" d={quad(basePts[i], basePts[i + 1], actPts[i + 1], actPts[i])} fill={actual.color} fillOpacity="0.12" style={{ animationDelay: `${i * segDelay}s` }} />
          ))}
          {Array.from({ length: n - 1 }, (_, i) => (
            <line key={`bl${i}`} className="rev-seg" x1={basePts[i][0]} y1={basePts[i][1]} x2={basePts[i + 1][0]} y2={basePts[i + 1][1]} stroke={baseline.color} strokeWidth="2.2" strokeLinecap="round" strokeDasharray="6 5" style={{ animationDelay: `${i * segDelay}s` }} />
          ))}
          {Array.from({ length: n - 1 }, (_, i) => (
            <line key={`al${i}`} className="rev-seg" x1={actPts[i][0]} y1={actPts[i][1]} x2={actPts[i + 1][0]} y2={actPts[i + 1][1]} stroke={actual.color} strokeWidth="2.75" strokeLinecap="round" style={{ animationDelay: `${i * segDelay}s` }} />
          ))}
          <circle cx={actPts[n - 1][0]} cy={actPts[n - 1][1]} r="4" fill="#fff" stroke={actual.color} strokeWidth="1.6" className="rev-pop" style={{ animationDelay: `${(n - 1) * segDelay}s` }} />
          <EndBadge badgeKey={playKey} x={basePts[n - 1][0]} y={basePts[n - 1][1]} value={baseline.values[n - 1]} format={format} color={baseline.color} delay={(n - 1) * segDelay + 0.1} pointer={false} />
          <EndBadge badgeKey={playKey} x={actPts[n - 1][0]} y={actPts[n - 1][1]} value={actual.values[n - 1]} format={format} color={actual.color} delay={(n - 1) * segDelay + 0.25} />
        </g>
      )}

      {hover !== null && (
        <g key={`hover-${hover}`}>
          <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke={actual.color} strokeOpacity="0.3" strokeDasharray="2 3" />
          <circle cx={x(hover)} cy={y(baseline.values[hover])} r="4" fill={baseline.color} stroke="#fff" strokeWidth="1.6" />
          <circle cx={x(hover)} cy={y(actual.values[hover])} r="4.5" fill={actual.color} stroke="#fff" strokeWidth="2" />
          <TooltipCard
            x={x(hover)}
            y={Math.max(T, Math.min(y(baseline.values[hover]), y(actual.values[hover])) - 68)}
            title={DAY_LABELS[hover]}
            rows={[
              { label: "Actual", value: format(actual.values[hover]), color: actual.color },
              { label: "Without caching", value: format(baseline.values[hover]), color: baseline.color },
            ]}
            align={hover > n * 0.6 ? "left" : "right"}
          />
        </g>
      )}

      <rect x={L} y="0" width={W - L - R} height={H} fill="transparent" onMouseMove={onMove} onMouseLeave={onLeave} />
    </svg>
  );
}

/** Cost-Saving Trend's own motion: every day lands as its own small pop — a dot, then an instant ago the segment
 *  connecting it to the previous day draws in — so the trail builds up point by point. Once the last point lands,
 *  the area beneath gently fades in as a soft closing flourish. */
const MILESTONE_MOTION_CSS = `
  @keyframes rev-m-dot { from { opacity: 0; transform: scale(0); } to { opacity: 1; transform: none; } }
  @keyframes rev-m-seg { to { stroke-dashoffset: 0; } }
  @keyframes rev-m-area { from { opacity: 0; } to { opacity: 1; } }
  .rev-m-dot { transform-box: fill-box; transform-origin: center; animation: rev-m-dot 0.32s cubic-bezier(0.34, 1.56, 0.64, 1) both; }
  .rev-m-seg { stroke-dasharray: 1; stroke-dashoffset: 1; animation: rev-m-seg 0.22s ease-out both; }
  .rev-m-area { opacity: 0; animation: rev-m-area 0.9s ease both; }
  @media (prefers-reduced-motion: reduce) {
    .rev-m-dot, .rev-m-seg { animation: none !important; }
    .rev-m-area { animation: none !important; opacity: 1 !important; }
  }
`;

/** Cost-Saving Trend chart — a single series that builds up as a trail of individually-landing points, each
 *  linked to the last by its own short stroke-draw, with the area filling in only once the trail is complete.
 *  `ticks` run bottom to top. */
export function MilestoneAreaChart({ values, ticks, format, label, color = GREEN }: { values: readonly number[]; ticks: readonly number[]; format: (v: number) => string; label: string; color?: string }) {
  const uid = useSvgId();
  const [ref, playKey] = useInView<SVGSVGElement>();
  const W = 640, H = 260, L = 50, R = 38, T = 40, B = 38;
  const min = ticks[0], max = ticks[ticks.length - 1];
  const n = values.length;
  const x = (i: number) => L + (i / (n - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const pts = values.map((v, i) => [x(i), y(v)] as const);
  const line = smoothPath(pts);
  const [fx] = pts[0];
  const [lx, ly] = pts[n - 1];
  const area = `${line} L ${lx.toFixed(2)} ${(H - B).toFixed(2)} L ${fx.toFixed(2)} ${(H - B).toFixed(2)} Z`;
  const stepDelay = 0.034;
  const areaDelay = (n - 1) * stepDelay + 0.2;
  const { hover, onMove, onLeave } = useNearestIndex(n, L, R, W);

  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-auto w-full">
      <style>{SHARED_MOTION_CSS + MILESTONE_MOTION_CSS}</style>
      <defs>
        <linearGradient id={`${uid}-fill`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.3" />
          <stop offset="1" stopColor={color} stopOpacity="0.015" />
        </linearGradient>
      </defs>
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={L} x2={W - R} y1={y(tick)} y2={y(tick)} stroke="#EBF2EE" strokeDasharray={tick === min ? undefined : "3 4"} />
          <text x={L - 10} y={y(tick) + 4} textAnchor="end" fontSize="12" fill="#5A6B61">{format(tick)}</text>
        </g>
      ))}
      {Array.from({ length: n }, (_, i) => (i % 3 === 0 ? <text key={i} x={x(i)} y={H - 12} textAnchor="middle" fontSize="11.5" fill="#5A6B61">{DAY_LABELS[i]}</text> : null))}

      {playKey > 0 && (
        <g key={`play-${playKey}`}>
          <path className="rev-m-area" d={area} fill={`url(#${uid}-fill)`} style={{ animationDelay: `${areaDelay}s` }} />
          {pts.map(([px, py], i) =>
            i === 0 ? null : (
              <line
                key={`s${i}`}
                className="rev-m-seg"
                x1={pts[i - 1][0]}
                y1={pts[i - 1][1]}
                x2={px}
                y2={py}
                pathLength={1}
                stroke={color}
                strokeWidth="2.4"
                strokeLinecap="round"
                style={{ animationDelay: `${i * stepDelay}s` }}
              />
            )
          )}
          {pts.map(([px, py], i) => (
            <circle
              key={`d${i}`}
              className="rev-m-dot"
              cx={px}
              cy={py}
              r={i === 0 || i === n - 1 ? 4 : 2.6}
              fill="#fff"
              stroke={color}
              strokeWidth={i === 0 || i === n - 1 ? 1.6 : 1.4}
              style={{ animationDelay: `${i * stepDelay}s` }}
            />
          ))}
          <EndBadge badgeKey={playKey} x={lx} y={ly} value={values[n - 1]} format={format} color={color} delay={(n - 1) * stepDelay + 0.1} />
        </g>
      )}

      {hover !== null && (
        <g key={`hover-${hover}`}>
          <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke={color} strokeOpacity="0.3" strokeDasharray="2 3" />
          <circle cx={x(hover)} cy={y(values[hover])} r="5" fill={color} stroke="#fff" strokeWidth="2" />
          <TooltipCard x={x(hover)} y={Math.max(T, y(values[hover]) - 50)} title={DAY_LABELS[hover]} rows={[{ label: "Cumulative saved", value: format(values[hover]), color }]} align={hover > n * 0.6 ? "left" : "right"} />
        </g>
      )}

      <rect x={L} y="0" width={W - L - R} height={H} fill="transparent" onMouseMove={onMove} onMouseLeave={onLeave} />
    </svg>
  );
}

/** Shared motion for the stacked bars: each day's pair of bars grows up from the baseline, staggered left to right. */
const BAR_MOTION_CSS = `
  @keyframes rev-bar-grow { from { transform: scaleY(0); opacity: 0.35; } to { transform: scaleY(1); opacity: 1; } }
  .rev-bar { transform-box: fill-box; transform-origin: bottom; animation: rev-bar-grow 0.6s cubic-bezier(0.22, 1, 0.36, 1) both; animation-delay: calc(var(--rev-i) * 0.028s); transition: opacity 0.15s ease; }
  .rev-bar:hover { opacity: 0.85; }
  @media (prefers-reduced-motion: reduce) {
    .rev-bar { animation: none !important; }
  }
`;

/** Stacked daily bars (inbound dark, outbound light) with a gradient fill, rounded tops and a grow-in-from-baseline
 *  animation staggered across the days. `max` is the top of the axis, with 5 steps. */
export function StackedBars({ inbound, outbound, max, label }: { inbound: readonly number[]; outbound: readonly number[]; max: number; label: string }) {
  const uid = useSvgId();
  const W = 640, H = 230, L = 44, R = 8, T = 10, B = 36;
  const step = (W - L - R) / inbound.length;
  const bw = step * 0.55;
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const ticks = Array.from({ length: 6 }, (_, i) => (max / 5) * i);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-auto w-full">
      <style>{BAR_MOTION_CSS}</style>
      <defs>
        <linearGradient id={`${uid}-dark`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#2BC46F" />
          <stop offset="1" stopColor={GREEN} />
        </linearGradient>
        <linearGradient id={`${uid}-light`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#B9EED0" />
          <stop offset="1" stopColor={GREEN_LIGHT} />
        </linearGradient>
      </defs>
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={L} x2={W - R} y1={y(tick)} y2={y(tick)} stroke="#E4EFE8" strokeDasharray={tick === 0 ? undefined : "3 4"} />
          <text x={L - 8} y={y(tick) + 4} textAnchor="end" fontSize="11.5" fill="#4B5B52">{tick === 0 ? "0" : tick.toFixed(1)}</text>
        </g>
      ))}
      {inbound.map((v, i) => {
        const bx = L + i * step + (step - bw) / 2;
        const top = Math.min(v + outbound[i], max);
        return (
          <g key={i}>
            <rect className="rev-bar" x={bx} y={y(top)} width={bw} height={Math.max(y(v) - y(top), 0)} rx="2.5" fill={`url(#${uid}-light)`} style={{ "--rev-i": i } as CSSProperties} />
            <rect className="rev-bar" x={bx} y={y(v)} width={bw} height={Math.max(H - B - y(v), 0)} rx="2.5" fill={`url(#${uid}-dark)`} style={{ "--rev-i": i } as CSSProperties} />
          </g>
        );
      })}
      {inbound.map((_, i) =>
        i % 3 === 0 ? (
          <text key={i} x={L + i * step + step / 2} y={H - 12} textAnchor="middle" fontSize="11.5" fill="#4B5B52">{DAY_LABELS[i]}</text>
        ) : null
      )}
    </svg>
  );
}

type Slice = { label: string; share: number; color: string };

/** Exploded-wedge pie/donut motion: each piece flies out from the centre with a little spin as it lands, staggered
 *  slice by slice, then brightens gently on hover. */
const DONUT_MOTION_CSS = `
  @keyframes rev-wedge-pop { from { opacity: 0; transform: scale(0.3) rotate(-16deg); } to { opacity: 1; transform: none; } }
  @keyframes rev-donut-pop { from { opacity: 0; transform: scale(0.88); } to { opacity: 1; transform: none; } }
  .rev-wedge { transform-box: fill-box; transform-origin: center; animation: rev-wedge-pop 0.62s cubic-bezier(0.22, 1, 0.36, 1) both; animation-delay: calc(var(--rev-i) * 0.09s); transition: filter 0.2s ease; }
  .rev-wedge:hover { filter: brightness(1.1); }
  .rev-wedge-label { transform-box: fill-box; transform-origin: center; animation: rev-donut-pop 0.4s ease both; animation-delay: calc(var(--rev-i) * 0.09s + 0.3s); }
  .rev-donut-center { animation: rev-donut-pop 0.5s ease both; animation-delay: 0.65s; transform-box: fill-box; transform-origin: center; }
  @media (prefers-reduced-motion: reduce) {
    .rev-wedge, .rev-wedge-label, .rev-donut-center { animation: none !important; }
  }
`;

function polar(cx: number, cy: number, r: number, angle: number): [number, number] {
  return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
}

/** A single annulus wedge (inner radius r0 to outer radius r2), spanning angle a0 to a1 (radians, clockwise). */
function wedgePath(cx: number, cy: number, r0: number, r2: number, a0: number, a1: number) {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [ox0, oy0] = polar(cx, cy, r0, a0);
  const [ix0, iy0] = polar(cx, cy, r2, a0);
  const [ix1, iy1] = polar(cx, cy, r2, a1);
  const [ox1, oy1] = polar(cx, cy, r0, a1);
  return `M ${ox0.toFixed(2)} ${oy0.toFixed(2)} L ${ix0.toFixed(2)} ${iy0.toFixed(2)} A ${r2} ${r2} 0 ${large} 1 ${ix1.toFixed(2)} ${iy1.toFixed(2)} L ${ox1.toFixed(2)} ${oy1.toFixed(2)} A ${r0} ${r0} 0 ${large} 0 ${ox0.toFixed(2)} ${oy0.toFixed(2)} Z`;
}

/** The exploded, drop-shadowed wedges shared by `Donut` and `HalfDonut`: each slice is pulled a few pixels outward
 *  along its own bisector (a gap opens between pieces) and labelled with its share just past the rim. */
function Wedges({ slices, cx, cy, r0, r2, startAngle, angleSpan, gapDeg, explode, labelRadius }: { slices: readonly Slice[]; cx: number; cy: number; r0: number; r2: number; startAngle: number; angleSpan: number; gapDeg: number; explode: number; labelRadius: number }) {
  const gap = (gapDeg * Math.PI) / 180;
  const starts = slices.map((_, i) => slices.slice(0, i).reduce((sum, x) => sum + x.share, 0));
  return (
    <>
      {slices.map((s, i) => {
        const a0 = startAngle + (starts[i] / 100) * angleSpan + gap / 2;
        const a1 = startAngle + ((starts[i] + s.share) / 100) * angleSpan - gap / 2;
        const mid = (a0 + a1) / 2;
        const dx = explode * Math.cos(mid);
        const dy = explode * Math.sin(mid);
        const [lx, ly] = polar(cx, cy, labelRadius, mid);
        const cosMid = Math.cos(mid);
        const anchor = cosMid > 0.2 ? "start" : cosMid < -0.2 ? "end" : "middle";
        return (
          <g key={s.label} transform={`translate(${dx.toFixed(2)} ${dy.toFixed(2)})`}>
            <path
              className="rev-wedge"
              d={wedgePath(cx, cy, r0, r2, a0, a1)}
              fill={s.color}
              stroke="#fff"
              strokeWidth={2}
              style={{ "--rev-i": i, filter: "drop-shadow(0 4px 7px rgba(16,40,28,0.22))" } as CSSProperties}
            />
            <text className="rev-wedge-label" x={lx} y={ly} textAnchor={anchor} dominantBaseline="middle" fontSize="13.5" fontWeight="700" fill="#14231B" style={{ "--rev-i": i } as CSSProperties}>
              {s.share}%
            </text>
          </g>
        );
      })}
    </>
  );
}

/** Exploded full-ring pie: each share is its own raised, drop-shadowed wedge with a gap to its neighbours and its
 *  percentage labelled just past the rim. Total sits in the untouched hub. Shares must add up to 100. */
export function Donut({ slices, total, caption }: { slices: readonly Slice[]; total: string; caption: string }) {
  const size = 260, cx = size / 2, cy = size / 2, r0 = 34, r2 = 84, explode = 7;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${caption}: ${total}`} className="mx-auto h-auto w-full max-w-[230px] overflow-visible">
      <style>{DONUT_MOTION_CSS}</style>
      <Wedges slices={slices} cx={cx} cy={cy} r0={r0} r2={r2} startAngle={-Math.PI / 2} angleSpan={2 * Math.PI} gapDeg={3.2} explode={explode} labelRadius={r2 + explode + 16} />
      <g className="rev-donut-center">
        <circle cx={cx} cy={cy} r={r0 - 3} fill="#fff" stroke="#E7F1EC" strokeWidth="1" />
        <text x={cx} y={cy + 2} textAnchor="middle" fontSize="22" fontWeight="700" fill="#14231B">{total}</text>
        <text x={cx} y={cy + 20} textAnchor="middle" fontSize="11.5" fill="#4B5B52">{caption}</text>
      </g>
    </svg>
  );
}

/** Exploded half-ring gauge: the same raised-wedge treatment as `Donut`, swept over the top half only, so two
 *  breakdowns side by side read as different charts, not duplicates. Shares must add up to 100. */
export function HalfDonut({ slices, total, caption }: { slices: readonly Slice[]; total: string; caption: string }) {
  const width = 260, height = 172, cx = width / 2, cy = 122, r0 = 30, r2 = 78, explode = 7;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${caption}: ${total}`} className="mx-auto h-auto w-full max-w-[260px] overflow-visible">
      <style>{DONUT_MOTION_CSS}</style>
      <Wedges slices={slices} cx={cx} cy={cy} r0={r0} r2={r2} startAngle={Math.PI} angleSpan={Math.PI} gapDeg={2.6} explode={explode} labelRadius={r2 + explode + 16} />
      <g className="rev-donut-center">
        <text x={cx} y={cy + 20} textAnchor="middle" fontSize="21" fontWeight="700" fill="#14231B">{total}</text>
        <text x={cx} y={cy + 38} textAnchor="middle" fontSize="11.5" fill="#4B5B52">{caption}</text>
      </g>
    </svg>
  );
}
