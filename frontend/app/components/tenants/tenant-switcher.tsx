"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, Search, Settings, X } from "lucide-react";
import { AdminAvatar, Tag } from "@/app/components/agent-studio/controls";
import { TENANT_DB_STATUS_LABEL, type Tenant, type TenantDbStatus } from "@/app/components/tenants/tenant-api";
import { SUPER_ADMIN_MANAGE_TENANTS_PATH } from "@/app/common/lib/routes";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { usePresence } from "@/app/common/lib/use-presence";
import { useMediaQuery } from "@/app/common/lib/use-media-query";
import { Portal } from "@/app/components/ui/portal";
import { cn } from "@/app/common/lib/utils";

type Tone = "success" | "warning" | "danger" | "muted" | "brand";

/** A row in the picker. `status` is optional: with it the row shows a tag and the list gets filter chips. */
export interface SwitcherItem {
  id: string;
  name: string;
  /** Second line under the name. */
  detail: string;
  /** `live` decides the Active and Inactive chips: only an active tenant is live. */
  status?: { label: string; tone: Tone; live: boolean };
}

const STATUS_TONE: Record<TenantDbStatus, Tone> = { onboarding: "warning", active: "success", suspended: "danger" };

/** Rows for the real tenant list: the admin email under the name and the tenant status as the tag. */
export function tenantItems(tenants: Tenant[], notSet: string): SwitcherItem[] {
  return tenants.map((x) => ({
    id: x.id,
    name: x.name,
    detail: x.admin_email ?? notSet,
    status: { label: TENANT_DB_STATUS_LABEL[x.status], tone: STATUS_TONE[x.status], live: x.status === "active" },
  }));
}

/** The tenant picker of the Super Admin pages. Same look as the admin picker on the Tokens page: avatar, name and detail in the
 *  bar with the status on the right, and a list with search and, when the rows have a status, filter chips with counts. */
export function TenantSwitcher({
  items,
  value,
  onChange,
  loading,
  label,
}: {
  items: SwitcherItem[];
  value: string;
  onChange: (id: string) => void;
  loading?: boolean;
  label: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  // The list stays in the page while it plays its closing animation.
  const listPresent = usePresence(open);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const boxRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  // On a phone the list is a sheet from the bottom of the screen: the picker in the header is too small to hang a list from.
  const phone = useMediaQuery("(max-width: 639.98px)");
  const selected = items.find((x) => x.id === value);

  useEffect(() => {
    if (!open) return;
    // A phone does not focus the search box on its own: the keyboard would cover the list.
    if (!phone) searchRef.current?.focus();
    const away = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!boxRef.current?.contains(target) && !sheetRef.current?.contains(target)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    // The page behind the sheet does not scroll.
    const overflow = document.body.style.overflow;
    if (phone) document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
      document.body.style.overflow = overflow;
    };
  }, [open, phone]);

  // The chips of the Tokens page admin picker: All, Active, Inactive (anything that is not live). Rows without a status always show.
  const rated = items.filter((x) => x.status);
  const counts = { all: rated.length, active: rated.filter((x) => x.status?.live).length, inactive: rated.filter((x) => !x.status?.live).length };
  const chips = rated.length === 0 ? [] : [
    { key: "all", label: t("superAdmin.admins.filterAll", "All"), count: counts.all },
    { key: "active", label: t("superAdmin.admins.filterActive", "Active"), count: counts.active },
    { key: "inactive", label: t("superAdmin.admins.filterInactive", "Inactive"), count: counts.inactive },
  ];

  const visible = items.filter((x) => {
    if (x.status && filter === "active" && !x.status.live) return false;
    if (x.status && filter === "inactive" && x.status.live) return false;
    const q = query.trim().toLowerCase();
    return !q || x.name.toLowerCase().includes(q) || x.detail.toLowerCase().includes(q);
  });

  const empty = items.length === 0;
  const placeholder = loading ? t("superAdmin.modules.loadingTenants", "Loading tenants...") : empty ? t("superAdmin.modules.noTenants", "No tenants yet") : label;

  /** What is inside the list: search, the chips, the rows and the link to Manage Tenants. `roomy` is the phone sheet: bigger touch targets and 16px text so the phone does not zoom. */
  const panel = (roomy: boolean) => (
    <>
      <label className={cn("flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/10 px-3 text-white/60 transition-shadow focus-within:border-[#4ADE80]/60", roomy ? "h-12" : "h-10")}>
        <Search size={15} />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("superAdmin.tenants.search", "Search tenants...")}
          aria-label={t("superAdmin.tenants.search", "Search tenants...")}
          className={cn("min-w-0 flex-1 bg-transparent text-white outline-none placeholder:text-white/50", roomy ? "text-[16px]" : "text-[13.5px]")}
        />
      </label>

      {chips.length > 0 && (
        <div className={cn("mt-3 grid gap-2", roomy ? "grid-cols-3" : "grid-cols-[repeat(auto-fit,minmax(5.75rem,1fr))]")}>
          {chips.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              aria-pressed={filter === f.key}
              className={cn(
                // The font turns "(5)" into one circled glyph, so the count is a badge of its own and the font's contextual forms are off.
                "flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-2 transition-all duration-200", roomy ? "h-11 text-[14px]" : "py-[6px] text-[12.5px]", " [font-variant-ligatures:none] [font-feature-settings:'calt'_0,'liga'_0,'clig'_0]",
                filter === f.key
                  ? "border-[#4ADE80]/60 bg-white/15 font-semibold text-white"
                  : "border-white/10 bg-transparent text-white/80 hover:bg-white/10 hover:text-white"
              )}
            >
              {f.label}
              <span className={cn("min-w-[1.35rem] rounded-full px-1.5 text-[11.5px] font-semibold leading-[1.35rem] tabular-nums", filter === f.key ? "bg-[#4ADE80] text-[#0B1A12]" : "bg-white/15 text-white")}>{f.count}</span>
            </button>
          ))}
        </div>
      )}

      {/* The padding gives the outline of the chosen row room, so the list's scroll box does not clip it. */}
      <ul role="listbox" aria-label={label} className={cn("scrollbar-thin -mx-1 mt-2 flex flex-col gap-1 overflow-y-auto p-1", roomy ? "min-h-0 flex-1" : "max-h-[300px]")}>
        {visible.length === 0 && <li className="px-2 py-6 text-center text-[13px] text-white/60">{t("superAdmin.tenants.empty2", "No tenants match.")}</li>}
        {visible.map((x, index) => {
          const isSelected = x.id === value;
          return (
            <li key={x.id} role="presentation" className="animate-dropdown-item motion-reduce:animate-none" style={{ animationDelay: `${Math.min(index, 6) * 30 + 40}ms` }}>
              <button
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(x.id);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl px-2.5 text-left transition-colors", roomy ? "min-h-[60px] py-2.5" : "py-2",
                  isSelected ? "bg-white/15" : "hover:bg-white/10"
                )}
              >
                <AdminAvatar name={x.name} />
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate font-semibold text-white", roomy ? "text-[15.5px]" : "text-[13.5px]")}>{x.name}</span>
                  <span className={cn("block truncate text-white/60", roomy ? "text-[13.5px]" : "text-[12px]")}>{x.detail}</span>
                </span>
                {x.status && <Tag tone={x.status.tone}>{x.status.label}</Tag>}
                <span aria-hidden="true" className={cn("flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full", isSelected ? "bg-transparent text-[#4ADE80]" : "bg-transparent")}>
                  {isSelected && <Check size={13} strokeWidth={3} />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mt-2 shrink-0 border-t border-white/10 pt-2">
        <Link
          href={SUPER_ADMIN_MANAGE_TENANTS_PATH}
          onClick={() => setOpen(false)}
          className={cn("flex items-center gap-2.5 rounded-xl px-2.5 font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white", roomy ? "h-12 text-[15px]" : "py-2 text-[13.5px]")}
        >
          <Settings size={16} className="text-white/60" />
          {t("sidebar.nav.manageTenants", "Manage Tenants")}
        </Link>
      </div>
    </>
  );

  return (
    <div ref={boxRef} className="relative min-w-0 flex-1">
      <div
        className={cn(
          "flex min-h-[52px] w-full flex-wrap items-center max-sm:flex-nowrap glass-pill rounded-full border-2 transition-shadow focus-within:shadow-neu-raised hover:shadow-neu-raised",
          open ? "border-[#CDEFDB]" : "border-transparent"
        )}
      >
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={label}
          disabled={empty}
          onClick={() => setOpen((o) => !o)}
          className="ts-pick flex min-h-[52px] min-w-0 flex-1 basis-[10rem] items-center gap-3 rounded-full py-2 pl-2 pr-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-violet-500 disabled:cursor-default"
        >
          {selected ? (
            <>
              <AdminAvatar name={selected.name} size="sm" />
              <span className="ts-lines">
                <span title={selected.name} className="ts-name truncate whitespace-nowrap text-[14px] font-semibold text-ink">{selected.name}</span>
                <span className="ts-sep h-4 w-px shrink-0 bg-ink/15" aria-hidden="true" />
                <span title={selected.detail} className="ts-detail min-w-0 truncate text-[13px] text-ink-muted">{selected.detail}</span>
              </span>
            </>
          ) : (
            <span className="flex-1 text-[13.5px] text-ink-muted">{placeholder}</span>
          )}
          <span className="h-6 w-px shrink-0 bg-[#CDEFDB]" aria-hidden="true" />
          <ChevronDown size={16} className={cn("shrink-0 text-ink transition-transform duration-200", open && "rotate-180")} />
        </button>
        {selected?.status && (
          // Only shows the status. Tenant status is changed on the Manage Tenants page.
          <div className="flex shrink-0 items-center border-l border-[#CDEFDB] px-3 sm:px-4 max-sm:border-l-0 max-sm:py-1 max-sm:pl-0 max-sm:pr-2.5">
            <span aria-live="polite" className="whitespace-nowrap text-[12px] font-medium">
              <Tag tone={selected.status.tone}>{selected.status.label}</Tag>
            </span>
          </div>
        )}
      </div>

      {listPresent && (phone ? (
        <Portal>
          <div data-state={open ? "open" : "closed"} aria-hidden={!open} className="fixed inset-0 z-[80]">
            <button type="button" tabIndex={-1} aria-label={t("sidebar.close", "Close")} onClick={() => setOpen(false)} className={cn("absolute inset-0 bg-[#0f2a1d]/50 backdrop-blur-[2px] motion-reduce:animate-none", open ? "animate-fade-in" : "pointer-events-none animate-fade-out")} />
            <div
              ref={sheetRef}
              role="dialog"
              aria-modal="true"
              aria-label={label}
              className={cn(
                "absolute inset-x-0 bottom-0 flex max-h-[86dvh] flex-col rounded-t-[28px] border-t border-white/10 bg-[#121614] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 text-white shadow-[0_-18px_44px_rgba(0,0,0,0.4)] motion-reduce:animate-none",
                open ? "animate-sheet-in" : "pointer-events-none animate-sheet-out"
              )}
            >
              <span aria-hidden="true" className="mx-auto mb-2 h-1.5 w-11 shrink-0 rounded-full bg-white/25" />
              <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
                <h2 className="text-[17px] font-semibold text-white">{label}</h2>
                <button type="button" onClick={() => setOpen(false)} aria-label={t("sidebar.close", "Close")} className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#ef4444]/50 bg-white/95 text-[#dc2626]">
                  <X size={18} strokeWidth={2.4} aria-hidden="true" />
                </button>
              </div>
              {panel(true)}
            </div>
          </div>
        </Portal>
      ) : (
        <div
          data-state={open ? "open" : "closed"}
          aria-hidden={!open}
          className={cn(
            "absolute left-0 top-full z-50 mt-2 w-full min-w-[min(340px,100%)] max-w-[34rem] origin-top rounded-2xl border border-white/10 bg-[#121614] p-3 shadow-[0_18px_44px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.08)] motion-reduce:animate-none",
            open ? "animate-dropdown-in" : "pointer-events-none animate-dropdown-out"
          )}
        >
          {panel(false)}
        </div>
      ))}
    </div>
  );
}
