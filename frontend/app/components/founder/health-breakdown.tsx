"use client";

import { useEffect, useId, useRef, useState } from "react";
import { HeartPulse, Info } from "lucide-react";
import { cn } from "@/app/common/lib/utils";

/** The five areas behind the Health Score, in the order they are stored on each tenant (healthBreakdown). */
export const HEALTH_AREAS = ["Product Usage", "Agent Activity", "Feature Adoption", "Service Reliability", "Billing & Support"] as const;

const barColor = (score: number) => (score >= 90 ? "#1EA64F" : score >= 70 ? "#EAB308" : "#EF4444");
const status = (score: number) => (score >= 85 ? { text: "Healthy", cls: "bg-[#0F3D22] text-[#22C55E]" } : score >= 70 ? { text: "Needs attention", cls: "bg-[#3D3009] text-[#EAB308]" } : { text: "At risk", cls: "bg-[#3F1212] text-[#F87171]" });

/** The info button beside "Health Score". It opens a dark card that shows what the score is made of: the five areas, each out of 100,
 *  and how the score moved against the previous 30 days. Sample data until the backend sends real scores. */
export function HealthInfo({ score, previous, breakdown, label }: { score: number; previous: number; breakdown: readonly number[]; label: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const st = status(score);
  const change = score - previous;

  return (
    <span ref={root} className="relative inline-flex align-middle">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="ml-1 inline-flex h-6 w-6 max-sm:h-8 max-sm:w-8 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-black/5 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-violet-500"
      >
        <Info size={18} aria-hidden="true" />
      </button>
      {open && (
        <div
          id={id}
          role="dialog"
          aria-label={label}
          className="absolute right-0 top-[calc(100%+10px)] z-50 w-[380px] max-w-[calc(100vw-48px)] cursor-default rounded-2xl border border-white/10 bg-[#0F0F0F] p-5 text-left font-sans text-white shadow-[0_18px_44px_rgba(0,0,0,0.4)]"
        >
          <div className="flex items-start justify-between border-b border-white/10 pb-4">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-wide text-white/70">Tenant health</p>
              <p className="mt-1 text-[30px] font-medium leading-none text-[#22C55E]">{score}%</p>
              <span className={cn("mt-2 inline-block rounded-full px-2.5 py-1 text-[12px] font-semibold", st.cls)}>{st.text}</span>
            </div>
            <HeartPulse size={36} strokeWidth={2} className="text-[#22C55E]" aria-hidden="true" />
          </div>

          <p className="mb-3 mt-4 text-[16px] font-bold">Health Breakdown</p>
          <ul className="flex flex-col gap-3.5">
            {HEALTH_AREAS.map((area, i) => {
              const v = breakdown[i] ?? 0;
              return (
                <li key={area}>
                  <div className="flex items-center justify-between text-[14px]">
                    <span className="text-white/90">{area}</span>
                    <span className="font-bold">{v}/100</span>
                  </div>
                  <div className="mt-1.5 h-[7px] overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label={area} aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full" style={{ width: `${v}%`, backgroundColor: barColor(v) }} />
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-[14px]">
            <span className="text-white/85">Previous 30 days: {previous}%</span>
            <span className={cn("rounded-full px-2.5 py-1 text-[12px] font-bold", change >= 0 ? "bg-[#0F3D22] text-[#22C55E]" : "bg-[#3F1212] text-[#F87171]")}>
              {change >= 0 ? "+" : ""}
              {change} pp
            </span>
          </div>
          <p className="mt-2 text-[11.5px] text-white/50">The score is the average of the five areas. Sample data. [TO CONFIRM] against the final scoring rules.</p>
        </div>
      )}
    </span>
  );
}
