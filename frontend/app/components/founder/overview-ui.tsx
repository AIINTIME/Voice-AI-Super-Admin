"use client";

import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, CircleAlert, RefreshCw } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import type { Part } from "@/app/components/founder/client-portfolio-api";

/** Building blocks of the Founder Overview, in the look of the other Super Admin cards: white glass, 22px corners, green accent. */

export type Tone = "green" | "amber" | "red" | "blue" | "violet" | "muted";

export const TONE_PILL: Record<Tone, string> = {
  green: "bg-[#DFF4E8] text-[#1B7A47]",
  amber: "bg-[#FDF1D6] text-[#9A5B00]",
  red: "bg-[#FDE3E3] text-[#B42318]",
  blue: "bg-[#E2EDFD] text-[#2F63C0]",
  violet: "bg-[#EFE6FD] text-[#6B3FC9]",
  muted: "bg-[#EEF3F0] text-ink-muted",
};

export const TONE_FILL: Record<Tone, string> = {
  green: "#1E9E5A",
  amber: "#f59e0b",
  red: "#ef4444",
  blue: "#3b82f6",
  violet: "#8b5cf6",
  muted: "#94a3b8",
};

export function Pill({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-[3px] text-[13px] font-semibold max-sm:text-[14px]", TONE_PILL[tone], className)}>{children}</span>;
}

/** The big card of one area. Header: icon, title, one line of what it covers. Footer: where to go for the detail.
 *  `accent` colours the line on top and the icon tile; `index` staggers the entrance. */
export function Section({
  id,
  icon,
  title,
  sub,
  links,
  children,
  className,
  accent = "green",
  index = 0,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  sub: string;
  links?: { href: string; label: string }[];
  children: ReactNode;
  className?: string;
  accent?: Tone;
  index?: number;
}) {
  const color = TONE_FILL[accent];
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      style={{ "--i": index } as CSSProperties}
      className={cn("ov-rise relative flex min-w-0 scroll-mt-4 flex-col overflow-hidden rounded-[24px] bg-white/90 shadow-[0_10px_30px_rgba(41,123,85,0.09),inset_0_1px_0_#fff] transition-shadow duration-300 hover:shadow-[0_16px_40px_rgba(41,123,85,0.15),inset_0_1px_0_#fff] motion-reduce:transition-none", className)}
    >
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[4px]" style={{ background: `linear-gradient(90deg, ${color}, ${color}33)` }} />
      <header className="flex items-start gap-3.5 px-4 pt-5 sm:px-6 sm:pt-6">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl [&_svg]:h-5 [&_svg]:w-5" style={{ background: `${color}1f`, color, boxShadow: `inset 0 0 0 1px ${color}2e` }}>{icon}</span>
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="font-display text-[18px] font-bold leading-tight tracking-[-0.015em] text-ink sm:text-[20px]">{title}</h2>
          <p className="mt-0.5 text-[14px] leading-snug text-ink-muted max-sm:text-[15px]">{sub}</p>
        </div>
      </header>
      <div className="flex min-w-0 flex-1 flex-col gap-5 px-4 py-5 sm:px-6">{children}</div>
      {links && links.length > 0 && (
        <footer className="flex flex-wrap gap-x-5 gap-y-1 border-t border-ink/10 bg-[#F6FAF7]/70 px-4 py-2 sm:px-6">
          {links.map((l) => (
            <DetailLink key={l.href} href={l.href}>{l.label}</DetailLink>
          ))}
        </footer>
      )}
    </section>
  );
}

/** A link to a detail page. The hit area is at least 44px tall on touch screens. */
export function DetailLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={cn("group inline-flex items-center gap-1.5 py-1.5 text-[14.5px] font-semibold text-accent-violet-600 hover:text-accent-violet-700 max-sm:min-h-[44px] max-sm:text-[16px] [@media(pointer:coarse)]:min-h-[44px]", className)}>
      {children}
      <ArrowRight size={14} strokeWidth={2.4} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
    </Link>
  );
}

/** Shows what a call returned: a skeleton while it loads, an error with a retry button when it failed, else the content. */
export function Async<T>({ part, onRetry, rows = 3, children }: { part: Part<T> | null; onRetry: () => void; rows?: number; children: (data: T) => ReactNode }) {
  const t = useT();
  if (part === null) {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-2.5">
        <span className="sr-only">{t("common.loading", "Loading…")}</span>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className={cn("h-9 animate-pulse rounded-xl bg-[#EEF3F0] motion-reduce:animate-none", i === 0 && "h-14")} />
        ))}
      </div>
    );
  }
  if (!part.ok) {
    return (
      <div role="alert" className="flex flex-col items-start gap-2 rounded-xl bg-status-danger-bg px-3.5 py-3">
        <p className="flex items-start gap-2 text-[14.5px] font-semibold text-status-danger-text max-sm:text-[15.5px]">
          <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>{part.error}</span>
        </p>
        <button type="button" onClick={onRetry} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-[14.5px] font-semibold text-status-danger-text underline-offset-2 hover:underline max-sm:min-h-[44px]">
          <RefreshCw size={14} aria-hidden="true" />
          {t("founder.overview.retry", "Try again")}
        </button>
      </div>
    );
  }
  return <>{children(part.data)}</>;
}

/** One figure with its label. */
export function Figure({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[13.5px] font-bold uppercase tracking-[0.07em] text-ink-muted max-sm:text-[14px]">{label}</p>
      <p className={cn("font-display text-[24px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[26px]", tone === "red" && "text-status-danger-text", tone === "amber" && "text-[#9A5B00]")}>{value}</p>
      {hint && <p className="mt-0.5 text-[13.5px] leading-snug text-ink-muted max-sm:text-[14.5px]">{hint}</p>}
    </div>
  );
}

export interface Segment {
  key: string;
  label: string;
  value: number;
  tone: Tone;
}

/** One bar split into parts, with a legend. A part of 0 keeps its legend entry but takes no width. The whole is described for screen readers. */
export function SplitBar({ segments, ariaLabel }: { segments: Segment[]; ariaLabel: string }) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  return (
    <div>
      <div role="img" aria-label={ariaLabel} className="flex h-3 w-full overflow-hidden rounded-full bg-[#EEF3F0]">
        {total > 0 && segments.filter((s) => s.value > 0).map((s) => <i key={s.key} style={{ flexGrow: s.value, background: TONE_FILL[s.tone] }} className="block min-w-[4px]" />)}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {segments.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5 text-[14px] text-ink max-sm:text-[15px]">
            <i aria-hidden="true" className="block h-2.5 w-2.5 rounded-full" style={{ background: TONE_FILL[s.tone] }} />
            <span className="text-ink-muted">{s.label}</span>
            <b className="font-semibold tabular-nums">{s.value}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A labelled horizontal bar: `pct` is how full it is, 0 to 100. */
export function ProgressRow({ label, value, pct, tone, title }: { label: string; value: ReactNode; pct: number; tone: Tone; title?: string }) {
  const width = Math.min(100, Math.max(0, pct));
  return (
    <div title={title}>
      <div className="flex items-baseline justify-between gap-3 text-[14.5px] max-sm:text-[15.5px]">
        <span className="min-w-0 truncate font-medium text-ink">{label}</span>
        <span className="shrink-0 tabular-nums text-ink-muted">{value}</span>
      </div>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(width)} className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-[#EEF3F0]">
        <i className="ov-grow block h-full rounded-full" style={{ width: `${width}%`, background: `linear-gradient(90deg, ${TONE_FILL[tone]}, ${TONE_FILL[tone]}bb)` }} />
      </div>
    </div>
  );
}

/** Columns for a short series (six months). The tallest column fills the height; every column carries its number. */
export function MiniColumns({ items, ariaLabel, tone = "green" }: { items: { label: string; count: number }[]; ariaLabel: string; tone?: Tone }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <div role="img" aria-label={ariaLabel} className="flex h-[92px] items-end gap-2">
      {items.map((i, idx) => (
        <div key={`${i.label}-${idx}`} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
          <span className="text-[13px] font-semibold tabular-nums text-ink max-sm:text-[14px]">{i.count}</span>
          <i className="block w-full max-w-[34px] rounded-t-md" style={{ height: `${Math.max(i.count > 0 ? 6 : 2, (i.count / max) * 56)}px`, background: TONE_FILL[tone], opacity: idx === items.length - 1 ? 1 : 0.55 }} />
          <span className="text-[12.5px] text-ink-muted max-sm:text-[13.5px]">{i.label}</span>
        </div>
      ))}
    </div>
  );
}

/** A quiet line for "nothing here". */
export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-[#F3F8F5] px-3.5 py-3 text-[14.5px] text-ink-muted max-sm:text-[15.5px]">{children}</p>;
}

/** A small heading inside a section. */
export function SubHead({ children }: { children: ReactNode }) {
  return <h3 className="mb-2.5 text-[14px] font-bold uppercase tracking-[0.07em] text-ink max-sm:text-[14.5px]">{children}</h3>;
}
