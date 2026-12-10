"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Check, CheckCircle2, ChevronDown, Search, Settings } from "lucide-react";
import { AdminAvatar, Tag } from "@/app/components/agent-studio/controls";
import { useSuperAdmin } from "@/app/components/context/super-admin-context";
import { TENANT_STATUS_LABEL, isTenantLive } from "@/app/components/tenants/tenant-status";
import { SUPER_ADMIN_PATH } from "@/app/common/lib/routes";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { usePresence } from "@/app/common/lib/use-presence";
import { cn } from "@/app/common/lib/utils";
import type { AdminAccount } from "@/app/components/agent-studio/types";

type StatusFilter = "all" | "active" | "inactive";

const TAG_TONE = { trial: "brand", active: "success", suspended: "warning", offboarding: "muted" } as const;

export function StatusTag({ admin }: { admin: AdminAccount }) {
  const t = useT();
  return (
    <Tag tone={TAG_TONE[admin.status]}>
      {admin.status === "active" && <CheckCircle2 size={11} className="mr-1" aria-hidden="true" />}
      {t(`superAdmin.tenants.status.${admin.status}`, TENANT_STATUS_LABEL[admin.status])}
    </Tag>
  );
}

/** The admin picker in the Super Admin top bar. It decides which admin (client) every permissions page shows and edits. */
export function AdminSwitcher() {
  const t = useT();
  const { admins, selectedAdmin, selectAdmin } = useSuperAdmin();
  const [open, setOpen] = useState(false);
  // The list stays in the page while it plays its closing animation.
  const listPresent = usePresence(open);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const boxRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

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

  const counts = useMemo(
    () => ({
      all: admins.length,
      active: admins.filter((a) => isTenantLive(a.status)).length,
      inactive: admins.filter((a) => !isTenantLive(a.status)).length,
    }),
    [admins]
  );

  const visible = admins.filter((a) => {
    if (filter === "active" && !isTenantLive(a.status)) return false;
    if (filter === "inactive" && isTenantLive(a.status)) return false;
    const q = query.trim().toLowerCase();
    return !q || a.name.toLowerCase().includes(q) || (a.email ?? "").toLowerCase().includes(q) || a.workspace.toLowerCase().includes(q);
  });

  const filters: { key: StatusFilter; label: string }[] = [
    { key: "all", label: t("superAdmin.admins.filterAll", "All") },
    { key: "active", label: t("superAdmin.admins.filterActive", "Active") },
    { key: "inactive", label: t("superAdmin.admins.filterInactive", "Inactive") },
  ];

  const agentsLabel = t("superAdmin.admins.agents", "agents");

  return (
    <div ref={boxRef} className="relative min-w-0 flex-1">
      <div
        className={cn(
          "flex min-h-[52px] w-full items-center rounded-2xl border bg-white/75 shadow-[0_6px_18px_rgba(41,123,85,0.1)] backdrop-blur-xl transition-shadow focus-within:shadow-neu-raised hover:shadow-neu-raised",
          open ? "border-accent-violet-500" : "border-accent-violet-500/35"
        )}
      >
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={t("superAdmin.admins.choose", "Choose an admin")}
          onClick={() => setOpen((o) => !o)}
          className="flex min-h-[52px] min-w-0 flex-1 items-center gap-3 rounded-2xl px-2.5 py-1.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-violet-500"
        >
          {selectedAdmin ? (
            <>
              <AdminAvatar name={selectedAdmin.name} />
              <span className="flex min-w-0 flex-1 items-center gap-3">
                <span className="shrink-0 whitespace-nowrap text-[14px] font-semibold text-ink">{selectedAdmin.name}</span>
                <span className="h-4 w-px shrink-0 bg-ink/15" aria-hidden="true" />
                <span className="min-w-0 truncate text-[13px] text-ink-muted">
                  {selectedAdmin.workspace} · {selectedAdmin.agentCount} {agentsLabel}
                </span>
              </span>
            </>
          ) : (
            <span className="flex-1 text-[13.5px] text-ink-muted">{t("superAdmin.admins.choose", "Choose an admin")}</span>
          )}
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white bg-white/80 text-[#345746]">
            <ChevronDown size={15} className={cn("transition-transform duration-200", open && "rotate-180")} />
          </span>
        </button>
        {selectedAdmin && (
          // Only shows the status. It is changed on the Manage Tenants page.
          <div className="flex shrink-0 items-center border-l border-accent-violet-500/15 px-3 sm:px-4">
            <span aria-live="polite" className="whitespace-nowrap text-[12px] font-medium">
              <StatusTag admin={selectedAdmin} />
            </span>
          </div>
        )}
      </div>

      {listPresent && (
        <div
          data-state={open ? "open" : "closed"}
          aria-hidden={!open}
          className={cn(
            "absolute left-0 top-full z-50 mt-2 w-full min-w-[min(340px,100%)] origin-top rounded-[18px] border border-[#DCEBE2] bg-white p-3 shadow-glass-lg motion-reduce:animate-none",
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
              placeholder={t("superAdmin.admins.search", "Search admins...")}
              aria-label={t("superAdmin.admins.search", "Search admins...")}
              className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-muted"
            />
          </label>

          <div className="mt-3 grid grid-cols-3 gap-2">
            {filters.map((f) => (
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
                {f.label} ({counts[f.key]})
              </button>
            ))}
          </div>

          <ul role="listbox" aria-label={t("superAdmin.admins.title", "Admins")} className="scrollbar-thin -mx-1 mt-2 flex max-h-[300px] flex-col gap-1 overflow-y-auto p-1">
            {visible.length === 0 && <li className="px-2 py-6 text-center text-[13px] text-ink-muted">{t("superAdmin.admins.empty", "No admins match.")}</li>}
            {visible.map((admin, index) => {
              const selected = admin.id === selectedAdmin?.id;
              return (
                <li
                  key={admin.id}
                  role="presentation"
                  className="animate-dropdown-item motion-reduce:animate-none"
                  style={{ animationDelay: `${Math.min(index, 6) * 30 + 40}ms` }}
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      selectAdmin(admin.id);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors",
                      selected ? "bg-accent-violet-500/10 ring-1 ring-accent-violet-500/30" : "hover:bg-accent-violet-500/5"
                    )}
                  >
                    <AdminAvatar name={admin.name} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold text-ink">{admin.name}</span>
                      <span className="block truncate text-[12px] text-ink-muted">
                        {admin.workspace} · {admin.agentCount} {agentsLabel}
                      </span>
                    </span>
                    <StatusTag admin={admin} />
                    <span
                      aria-hidden="true"
                      className={cn("flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full", selected ? "bg-accent-violet-500 text-white" : "bg-transparent")}
                    >
                      {selected && <Check size={13} strokeWidth={3} />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="mt-2 border-t border-ink/10 pt-2">
            <Link
              href={`${SUPER_ADMIN_PATH}/manage-tenants`}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13.5px] font-medium text-ink transition-colors hover:bg-accent-violet-500/10"
            >
              <Settings size={16} className="text-ink-muted" />
              {t("superAdmin.admins.manage", "Manage Accounts")}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
