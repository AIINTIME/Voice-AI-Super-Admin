import type { ReactNode } from "react";

/** A titled white card inside a side panel or a dialog. */
export function PanelSection({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-white bg-white/70 p-4 shadow-[0_6px_18px_rgba(41,123,85,0.07)]">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-[14px] font-bold tracking-[-0.01em] text-ink">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}
