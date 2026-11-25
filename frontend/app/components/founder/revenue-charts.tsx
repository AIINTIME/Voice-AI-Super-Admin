import { DAY_LABELS } from "@/app/mockup-data/founder-revenue";

const GREEN = "#1E9E5A";
const GREEN_LIGHT = "#86E3B4";

/** Area line chart with a value badge on the last point. `ticks` run bottom to top. */
export function TrendLine({ values, ticks, format, label }: { values: number[]; ticks: number[]; format: (v: number) => string; label: string }) {
  const W = 760, H = 250, L = 52, R = 24, T = 36, B = 40;
  const max = ticks[ticks.length - 1];
  const x = (i: number) => L + (i / (values.length - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const pts = values.map((v, i) => [x(i), y(v)] as const);
  const line = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
  const area = `${line} L${x(values.length - 1).toFixed(1)},${H - B} L${L},${H - B} Z`;
  const [lx, ly] = pts[pts.length - 1];
  const text = format(values[values.length - 1]);
  const badgeW = text.length * 8 + 22;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-auto w-full">
      <defs>
        <linearGradient id="trend-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={GREEN} stopOpacity="0.28" />
          <stop offset="1" stopColor={GREEN} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={L} x2={W - R} y1={y(tick)} y2={y(tick)} stroke="#E4EFE8" strokeDasharray={tick === 0 ? undefined : "3 4"} />
          <text x={L - 10} y={y(tick) + 4} textAnchor="end" fontSize="12" fill="#4B5B52">{format(tick)}</text>
        </g>
      ))}
      {values.map((_, i) =>
        i % 3 === 0 ? (
          <text key={i} x={x(i)} y={H - 14} textAnchor="middle" fontSize="12" fill="#4B5B52">{DAY_LABELS[i]}</text>
        ) : null
      )}
      <path d={area} fill="url(#trend-fill)" />
      <path d={line} fill="none" stroke={GREEN} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={pts[0][0]} cy={pts[0][1]} r="4" fill="#fff" stroke={GREEN} strokeWidth="1.5" />
      <line x1={lx} x2={lx} y1={ly} y2={H - B} stroke={GREEN} strokeOpacity="0.25" />
      <circle cx={lx} cy={ly} r="5.5" fill={GREEN} stroke="#fff" strokeWidth="2" />
      <rect x={lx - badgeW / 2} y={ly - 40} width={badgeW} height="26" rx="6" fill={GREEN} />
      <path d={`M${lx - 5},${ly - 14} L${lx + 5},${ly - 14} L${lx},${ly - 8} Z`} fill={GREEN} />
      <text x={lx} y={ly - 22} textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#fff">{text}</text>
    </svg>
  );
}

/** Donut with a total in the centre. Shares must add up to 100. */
export function Donut({ slices, total, caption }: { slices: readonly { label: string; share: number; color: string }[]; total: string; caption: string }) {
  const size = 190, stroke = 30, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const starts = slices.map((_, i) => slices.slice(0, i).reduce((sum, x) => sum + (x.share / 100) * c, 0));
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${caption}: ${total}`} className="h-[190px] w-[190px] shrink-0">
      <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
        {slices.map((s, i) => {
          const len = (s.share / 100) * c;
          return <circle key={s.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={s.color} strokeWidth={stroke} strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-starts[i]} />;
        })}
      </g>
      <text x={size / 2} y={size / 2 + 2} textAnchor="middle" fontSize="26" fontWeight="700" fill="#14231B">{total}</text>
      <text x={size / 2} y={size / 2 + 22} textAnchor="middle" fontSize="12.5" fill="#4B5B52">{caption}</text>
    </svg>
  );
}

/** Stacked daily bars (inbound dark, outbound light). `max` is the top of the axis, with 5 steps. */
export function StackedBars({ inbound, outbound, max, label }: { inbound: readonly number[]; outbound: readonly number[]; max: number; label: string }) {
  const W = 640, H = 230, L = 44, R = 8, T = 10, B = 36;
  const step = (W - L - R) / inbound.length;
  const bw = step * 0.55;
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const ticks = Array.from({ length: 6 }, (_, i) => (max / 5) * i);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-auto w-full">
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
            <rect x={bx} y={y(top)} width={bw} height={y(v) - y(top)} rx="1.5" fill={GREEN_LIGHT} />
            <rect x={bx} y={y(v)} width={bw} height={H - B - y(v)} rx="1.5" fill={GREEN} />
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
