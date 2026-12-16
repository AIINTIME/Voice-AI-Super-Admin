"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Info } from "lucide-react";
import { cn } from "@/app/common/lib/utils";
import { Portal } from "@/app/components/ui/portal";

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("rounded-[22px] bg-white/90 p-5 shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]", className)}>{children}</div>;
}

export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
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
    <div role="group" aria-label={label} className="flex max-w-full rounded-full border border-[#DCEBE2] bg-white p-0.5">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          aria-pressed={value === o.key}
          onClick={() => onChange(o.key)}
          className={cn("min-w-0 rounded-full px-4 py-1.5 text-[13px] font-semibold transition-colors max-xs:px-3", value === o.key ? "bg-[#1E9E5A] text-white" : "text-ink hover:bg-[#EEF7F2]")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A `disabled` option is shown greyed out and cannot be picked. */
export type FilterOption = string | { value: string; label: string; disabled?: boolean };

/** Pill dropdown. Options are plain strings (the string is the value) or { value, label } pairs.
 *  `fixedWidth` (for example "w-[210px]") locks the button and list to one size; long labels are cut with an ellipsis. `tall` uses the 52px height of the page header fields. */
export function FilterSelect({ value, onChange, options, label, icon, className, fixedWidth, tall, field, toneClass, openUp, buttonLabel, rootClassName, listWidth }: { value: string; onChange: (v: string) => void; options: readonly FilterOption[]; label: string; icon?: ReactNode; className?: string; fixedWidth?: string; tall?: boolean; /** The size of a form field (40px, 48px on a phone, 13px text) for a dropdown that sits in a form beside text inputs. Pair it with fixedWidth="w-full" to fill the row. */ field?: boolean; /** Colours the button (fill, border, text) in place of the default white glass. */ toneClass?: string; /** Open the list above the button, for a button at the bottom of a panel. */ openUp?: boolean; /** Text on the button in place of the chosen option, for an action menu such as "Update Status". */ buttonLabel?: string; /** Classes for the outer box, for example "w-full" with fixedWidth "w-full" to fill a row. */ rootClassName?: string; /** With fixedWidth: the least width of the list in px, for a button squeezed narrower than its longest option. */ listWidth?: number }) {
  const [open, setOpen] = useState(false);
  const items = options.map((o): { value: string; label: string; disabled?: boolean } => (typeof o === "string" ? { value: o, label: o } : o));
  const current = buttonLabel ?? items.find((o) => o.value === value)?.label ?? value;
  const root = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!root.current?.contains(target) && !listRef.current?.contains(target)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  // The list is drawn on the page itself (not inside the form, drawer or card that holds the button), so no scroll area or rounded edge can cut it off.
  // It sits under the button with the right edges lined up, flips above the button when there is more room there, and is kept inside the window.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const button = buttonRef.current;
      const list = listRef.current;
      if (!button || !list) return;
      const r = button.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      list.style.minWidth = `${r.width}px`;
      list.style.width = fixedWidth ? `${Math.max(r.width, listWidth ?? 0)}px` : "";
      list.style.maxWidth = `${vw - 16}px`;
      list.style.maxHeight = "320px";
      const w = list.offsetWidth;
      const h = list.offsetHeight;
      const below = vh - r.bottom - 16;
      const above = r.top - 16;
      const up = openUp ? above >= Math.min(h, 120) || above > below : h > below && above > below;
      const room = Math.max(120, up ? above : below);
      list.style.maxHeight = `${Math.min(320, room)}px`;
      list.style.top = `${up ? r.top - 8 - Math.min(h, room) : r.bottom + 8}px`;
      list.style.left = `${Math.max(8, Math.min(r.right - w, vw - 8 - w))}px`;
    };
    place();
    const follow = (e: Event) => {
      if (e.target instanceof Node && listRef.current?.contains(e.target)) return; // scrolling the list itself
      place();
    };
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => {
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
    };
  }, [open, openUp, fixedWidth, listWidth]);

  return (
    <div ref={root} className={cn("relative", rootClassName)} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
        className={cn(toneClass ? cn("border", toneClass) : "glass-pill text-ink", "flex items-center gap-2 rounded-full font-medium [font-variant-ligatures:none] [font-feature-settings:'calt'_0,'liga'_0,'clig'_0]", field ? "h-10 pl-3.5 pr-2.5 text-[13px] max-sm:h-12 max-sm:text-[17px]" : cn("pl-4 pr-3 text-[15px]", tall ? "h-[52px]" : "h-11"), fixedWidth, className)}
      >
        {icon}
        <span className={cn("whitespace-nowrap", fixedWidth && "min-w-0 flex-1 truncate text-left")} title={current}>{current}</span>
        <span className={cn("h-6 w-px shrink-0", toneClass ? "bg-current opacity-25" : "bg-[#CDEFDB]")} aria-hidden="true" />
        <ChevronDown size={16} className={cn("shrink-0 transition-transform", !toneClass && "text-ink", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && (
        <Portal>
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={label}
          className="[font-variant-ligatures:none] [font-feature-settings:'calt'_0,'liga'_0,'clig'_0] scrollbar-thin fixed z-[70] max-h-[320px] overflow-y-auto rounded-2xl border border-white/10 bg-[#121614] p-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.08)]"
        >
          {items.map((o) => {
            const selected = o.value === value;
            return (
              <li
                key={o.value}
                role="option"
                aria-selected={selected}
                aria-disabled={o.disabled || undefined}
                tabIndex={o.disabled ? -1 : 0}
                onClick={() => {
                  if (o.disabled) return;
                  onChange(o.value);
                  setOpen(false);
                }}
                onKeyDown={(e) => {
                  if (o.disabled) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onChange(o.value);
                    setOpen(false);
                  }
                }}
                className={cn(
                  "flex items-center justify-between gap-4 rounded-xl px-3.5 py-2.5 text-[16px] font-medium outline-none transition-colors",
                  o.disabled
                    ? "cursor-not-allowed text-white/30"
                    : cn("cursor-pointer", selected ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10 hover:text-white focus-visible:bg-white/10"),
                )}
              >
                <span className={fixedWidth ? "min-w-0 truncate" : "whitespace-nowrap"}>{o.label}</span>
                {selected && <Check size={15} className="text-[#4ADE80]" aria-hidden="true" />}
              </li>
            );
          })}
        </ul>
        </Portal>
      )}
    </div>
  );
}
