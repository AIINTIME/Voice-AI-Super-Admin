"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, Search, Settings } from "lucide-react";
import { AdminAvatar, Tag } from "@/app/components/agent-studio/controls";
import { TENANT_DB_STATUS_LABEL, type Tenant, type TenantDbStatus } from "@/app/components/tenants/tenant-api";
import { SUPER_ADMIN_MANAGE_TENANTS_PATH } from "@/app/common/lib/routes";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { usePresence } from "@/app/common/lib/use-presence";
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
  const selected = items.find((x) => x.id === value);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const away = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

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

  return (
    <div ref={boxRef} className="relative min-w-0 flex-1">
      <div
        className={cn(
          "flex min-h-[52px] w-full flex-wrap items-center rounded-2xl border bg-white/75 shadow-[0_6px_18px_rgba(41,123,85,0.1)] backdrop-blur-xl transition-shadow focus-within:shadow-neu-raised hover:shadow-neu-raised",
          open ? "border-accent-violet-500" : "border-accent-violet-500/35"
        )}
      >
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={label}
          disabled={empty}
          onClick={() => setOpen((o) => !o)}
          className="flex min-h-[52px] min-w-0 flex-1 basis-[10rem] items-center gap-3 rounded-2xl px-2.5 py-1.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-violet-500 disabled:cursor-default"
        >
          {selected ? (
            <>
              <AdminAvatar name={selected.name} />
              <span className="flex min-w-0 flex-1 items-center gap-3 max-sm:flex-col max-sm:items-start max-sm:gap-0">
                <span title={selected.name} className="min-w-0 truncate whitespace-nowrap text-[14px] font-semibold text-ink">{selected.name}</span>
                <span className="h-4 w-px shrink-0 bg-ink/15 max-sm:hidden" aria-hidden="true" />
                <span title={selected.detail} className="min-w-0 truncate text-[13px] text-ink-muted">{selected.detail}</span>
              </span>
            </>
          ) : (
            <span className="flex-1 text-[13.5px] text-ink-muted">{placeholder}</span>
          )}
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white bg-white/80 text-[#345746]">
            <ChevronDown size={15} className={cn("transition-transform duration-200", open && "rotate-180")} />
          </span>
        </button>
        {selected?.status && (
          // Only shows the status. Tenant status is changed on the Manage Tenants page.
          <div className="flex shrink-0 items-center border-l border-accent-violet-500/15 px-3 sm:px-4 max-sm:basis-full max-sm:border-l-0 max-sm:border-t max-sm:py-1.5 max-sm:pl-3.5">
            <span aria-live="polite" className="whitespace-nowrap text-[12px] font-medium">
              <Tag tone={selected.status.tone}>{selected.status.label}</Tag>
            </span>
          </div>
        )}
      </div>

      {listPresent && (
        <div
          data-state={open ? "open" : "closed"}
          aria-hidden={!open}
          className={cn(
            "absolute left-0 top-full z-50 mt-2 w-full min-w-[min(340px,100%)] max-w-[34rem] origin-top rounded-[18px] border border-[#DCEBE2] bg-white p-3 shadow-glass-lg motion-reduce:animate-none",
            open ? "animate-dropdown-in" : "pointer-events-none animate-dropdown-out"
          )}
        >
          <label className="flex h-10 items-center gap-2.5 rounded-xl border border-ink/10 bg-white px-3 text-ink-muted transition-shadow focus-within:border-accent-violet-500 focus-within:shadow-[0_0_0_4px_rgba(41,123,85,0.1)]">
            <Search size={15} />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("superAdmin.tenants.search", "Search tenants...")}
              aria-label={t("superAdmin.tenants.search", "Search tenants...")}
              className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted"
            />
          </label>

          {chips.length > 0 && (
            <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(5.75rem,1fr))] gap-2">
              {chips.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setFilter(f.key)}
                  aria-pressed={filter === f.key}
                  className={cn(
                    "whitespace-nowrap rounded-full border px-2 py-[6px] text-[12.5px] transition-all duration-200",
                    filter === f.key
                      ? "border-accent-violet-500 bg-accent-violet-500/10 font-semibold text-accent-violet-600"
                      : "border-ink/10 bg-white text-[#345746] hover:border-accent-violet-500/50"
                  )}
                >
                  {f.label} ({f.count})
                </button>
              ))}
            </div>
          )}

          {/* The padding gives the outline of the chosen row room, so the list's scroll box does not clip it. */}
          <ul role="listbox" aria-label={label} className="scrollbar-thin -mx-1 mt-2 flex max-h-[300px] flex-col gap-1 overflow-y-auto p-1">
            {visible.length === 0 && <li className="px-2 py-6 text-center text-[13px] text-ink-muted">{t("superAdmin.tenants.empty2", "No tenants match.")}</li>}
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
                      "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors",
                      isSelected ? "bg-accent-violet-500/10 ring-1 ring-accent-violet-500/30" : "hover:bg-accent-violet-500/5"
                    )}
                  >
                    <AdminAvatar name={x.name} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold text-ink">{x.name}</span>
                      <span className="block truncate text-[12px] text-ink-muted">{x.detail}</span>
                    </span>
                    {x.status && <Tag tone={x.status.tone}>{x.status.label}</Tag>}
                    <span aria-hidden="true" className={cn("flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full", isSelected ? "bg-accent-violet-500 text-white" : "bg-transparent")}>
                      {isSelected && <Check size={13} strokeWidth={3} />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="mt-2 border-t border-ink/10 pt-2">
            <Link
              href={SUPER_ADMIN_MANAGE_TENANTS_PATH}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13.5px] font-medium text-ink transition-colors hover:bg-accent-violet-500/10"
            >
              <Settings size={16} className="text-ink-muted" />
              {t("sidebar.nav.manageTenants", "Manage Tenants")}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
