"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/app/common/lib/utils";
import type { ClientTenant } from "@/app/mockup-data/founder-clients";

function Avatar({ tenant, size, className }: { tenant: ClientTenant; size: number; className?: string }) {
  return (
    <span
      className={cn("flex shrink-0 items-center justify-center rounded-full font-bold text-white", className)}
      style={{ background: tenant.color, width: size, height: size, fontSize: size * 0.34 }}
      aria-hidden="true"
    >
      {tenant.initials}
    </span>
  );
}

/** Tenant dropdown. The closed button shows the tenant; the open list shows each tenant's full details
 *  (domain, plan, status, region, since). Keyboard: Up and Down move, Enter picks, Escape closes. */
export function TenantPicker({ tenants, value, onChange, label, bare }: { tenants: ClientTenant[]; value: string; onChange: (id: string) => void; label: string; bare?: boolean }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();
  const current = tenants.find((x) => x.id === value) ?? tenants[0];

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") return setOpen(false);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setActive(Math.max(0, tenants.findIndex((x) => x.id === value)));
        return setOpen(true);
      }
      setActive((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + tenants.length) % tenants.length);
    } else if ((e.key === "Enter" || e.key === " ") && open) {
      e.preventDefault();
      pick(tenants[active].id);
    }
  };

  return (
    <div ref={root} className="relative min-w-0 flex-1 basis-[190px] sm:basis-[260px]" onKeyDown={onKeyDown}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          setActive(Math.max(0, tenants.findIndex((x) => x.id === value)));
          setOpen((o) => !o);
        }}
        className={cn("flex h-14 w-full min-w-0 items-center gap-2 text-ink sm:gap-3", bare ? "max-w-[420px] rounded-full pl-1 pr-3" : "glass-pill max-w-[360px] rounded-full pl-3 pr-4 sm:pr-5")}
      >
        <Avatar tenant={current} size={44} className="max-sm:!h-8 max-sm:!w-8" />
        <span className="h-7 w-px shrink-0 bg-[#CDEFDB] sm:h-9" aria-hidden="true" />
        <span className="min-w-0 flex-1 text-left">
          <span className="block truncate text-[16px] font-bold leading-tight">{current.name}</span>
          <span className="block truncate text-[13px] font-normal leading-tight text-ink-muted">
            {current.domain} · {current.plan} Plan · Since {current.since}
          </span>
        </span>
        <span className="h-7 w-px shrink-0 bg-[#CDEFDB] sm:h-9" aria-hidden="true" />
        <ChevronDown size={20} strokeWidth={2.4} className={cn("shrink-0 transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>

      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          className="scrollbar-thin absolute right-0 top-[calc(100%+8px)] z-50 max-h-[420px] w-[380px] max-w-[calc(100vw-48px)] overflow-y-auto rounded-2xl border border-white/10 bg-[#121614] p-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.08)]"
        >
          {tenants.map((x, i) => {
            const selected = x.id === value;
            return (
              <li
                key={x.id}
                role="option"
                aria-selected={selected}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(x.id)}
                className={cn("flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5", selected ? "bg-white/15" : i === active ? "bg-white/10" : "bg-transparent")}
              >
                <Avatar tenant={x} size={38} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[14.5px] font-semibold text-white">{x.name}</span>
                    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold", x.status === "Active" ? "bg-[#CDEFDB] text-[#1B7A47]" : "bg-[#FDEFC9] text-[#9A6A00]")}>{x.status}</span>
                  </div>
                  <p className="truncate text-[12.5px] text-white/60">{x.domain}</p>
                  <p className="mt-0.5 truncate text-[12.5px] text-white/60">
                    {x.plan} Plan · {x.industry} · {x.region}
                  </p>
                  <p className="text-[12.5px] text-white/60">Since {x.since}</p>
                </div>
                {selected && <Check size={17} className="mt-1 shrink-0 text-[#4ADE80]" aria-hidden="true" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
