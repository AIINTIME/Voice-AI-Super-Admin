import type { ReactNode } from "react";

/** One headline fact at the top of a View panel: a small label over a bold value, in a tile. */
export function StatTile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-2xl border border-[#cfe6d9] bg-white/70 px-3.5 py-3 shadow-[0_6px_16px_-12px_rgba(41,123,85,0.4)]">
      <span className="text-[11.5px] max-sm:text-[13.5px] font-semibold uppercase tracking-[0.06em] text-ink-muted">{label}</span>
      <div className="flex min-h-[24px] min-w-0 items-center gap-2 break-words text-[15px] max-sm:text-[17px] font-bold leading-tight text-ink">{children}</div>
    </div>
  );
}

/** A label on the left and its value on the right, with a thin line between rows. Wrap several in a <dl>. */
export function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-[#e3f0e8] py-2.5 last:border-b-0 last:pb-0 first:pt-0 max-sm:flex-col max-sm:items-start">
      <dt className="text-[12.5px] max-sm:text-[14.5px] font-medium text-ink-muted">{label}</dt>
      <dd className="min-w-0 break-words text-[13.5px] max-sm:text-[16px] font-semibold text-ink sm:text-right">{children}</dd>
    </div>
  );
}

/** A card for one model or version in a View panel: an icon badge and a title in a tinted header, a tag at the right, the details below. */
export function ViewCard({ icon, title, aside, children }: { icon: ReactNode; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <li className="flex flex-col overflow-hidden rounded-2xl border border-[#cfe6d9] bg-white/70 shadow-[0_8px_20px_-14px_rgba(41,123,85,0.45)]">
      <div className="flex items-center justify-between gap-3 border-b border-[#dcefe4] bg-[linear-gradient(180deg,#f7fcf9_0%,#e9f6ef_100%)] px-3.5 py-2.5 max-sm:py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden="true" className="flex h-7 w-7 max-sm:h-8 max-sm:w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-accent text-white shadow-[0_4px_10px_rgba(41,123,85,0.3)]">
            {icon}
          </span>
          <h4 className="truncate font-display text-[14px] max-sm:text-[17px] font-bold tracking-tight text-ink">{title}</h4>
        </div>
        {aside && <div className="shrink-0">{aside}</div>}
      </div>
      <div className="flex flex-col gap-2 p-3.5">{children}</div>
    </li>
  );
}

/** A code or a URL shown as a small mono pill, so it reads as a value and not as a sentence. */
export function CodePill({ children }: { children: ReactNode }) {
  return <span className="inline-block max-w-full break-all rounded-lg border border-[#dcefe4] bg-[#f4faf7] px-2.5 py-1 font-mono text-[12.5px] max-sm:text-[14px] text-ink">{children}</span>;
}
