"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Info } from "lucide-react";
import { cn } from "@/app/common/lib/utils";

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("rounded-[22px] bg-white/90 p-5 shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]", className)}>{children}</div>;
}

export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 font-display text-[18px] font-bold tracking-[-0.01em] text-ink">
        {children}
        <Info size={15} strokeWidth={1.8} className="text-ink-muted" aria-hidden="true" />
      </h2>
      {action}
    </div>
  );
}

export function Segmented<K extends string>({ options, value, onChange, label }: { options: { key: K; label: string }[]; value: K; onChange: (k: K) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-full border border-[#DCEBE2] bg-white p-0.5">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          aria-pressed={value === o.key}
          onClick={() => onChange(o.key)}
          className={cn("rounded-full px-4 py-1.5 text-[13px] font-semibold transition-colors", value === o.key ? "bg-[#1E9E5A] text-white" : "text-ink hover:bg-[#EEF7F2]")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function FilterSelect({ value, onChange, options, label, icon, className }: { value: string; onChange: (v: string) => void; options: readonly string[]; label: string; icon?: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div ref={root} className="relative" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
        className={cn("glass-pill flex h-11 items-center gap-2 rounded-full pl-4 pr-3 text-[14px] font-medium text-ink", className)}
      >
        {icon}
        <span className="whitespace-nowrap">{value}</span>
        <ChevronDown size={16} className={cn("ml-1 shrink-0 text-ink transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          className="absolute right-0 top-[calc(100%+8px)] z-50 min-w-full max-w-[calc(100vw-48px)] overflow-hidden rounded-2xl border border-white/10 bg-[#121614] p-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.08)]"
        >
          {options.map((o) => {
            const selected = o === value;
            return (
              <li
                key={o}
                role="option"
                aria-selected={selected}
                tabIndex={0}
                onClick={() => {
                  onChange(o);
                  setOpen(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onChange(o);
                    setOpen(false);
                  }
                }}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-4 whitespace-nowrap rounded-xl px-3.5 py-2 text-[14px] font-medium outline-none transition-colors",
                  selected ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10 hover:text-white focus-visible:bg-white/10",
                )}
              >
                {o}
                {selected && <Check size={15} className="text-[#4ADE80]" aria-hidden="true" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
