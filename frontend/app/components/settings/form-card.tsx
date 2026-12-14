import type { ReactNode } from "react";

/**
 * A group of fields in an Edit form as one card: a soft icon tile, a title and an optional one-line note in a tinted header, and the
 * fields below. The same family as the numbered model cards, so the whole form reads as one system.
 */
export function FormCard({
  icon,
  title,
  note,
  disabled,
  children,
}: {
  icon: ReactNode;
  title: string;
  note?: string;
  /** Disables every field in the card, for example while saving. */
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="overflow-hidden rounded-2xl border border-[#cfe6d9] bg-white/60 shadow-[0_8px_20px_-14px_rgba(41,123,85,0.4)]">
      <header className="flex items-center gap-3 border-b border-[#dcefe4] bg-[linear-gradient(180deg,#f7fcf9_0%,#eaf6ef_100%)] px-3.5 py-2.5 max-sm:py-3">
        <span aria-hidden="true" className="glass-tile flex h-8 w-8 max-sm:h-9 max-sm:w-9 shrink-0 items-center justify-center rounded-xl">
          {icon}
        </span>
        <div className="min-w-0">
          <h3 className="font-display text-[14px] max-sm:text-[17px] font-bold leading-tight tracking-tight text-ink">{title}</h3>
          {note && <p className="mt-0.5 text-[12px] max-sm:text-[14.5px] leading-snug text-ink-muted">{note}</p>}
        </div>
      </header>
      <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-3 p-3.5 max-sm:p-4">
        {children}
      </fieldset>
    </section>
  );
}
