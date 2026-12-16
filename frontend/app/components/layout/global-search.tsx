"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, Blocks, Bot, Building2, ChartNoAxesColumn, Coins, CornerDownLeft, Headset, LayoutDashboard, Search, SlidersHorizontal, User, type LucideIcon } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { useMediaQuery } from "@/app/common/lib/use-media-query";
import { cn } from "@/app/common/lib/utils";
import {
  FOUNDER_REVENUE_PATH,
  SUPER_ADMIN_AGENT_STUDIO_PATH,
  SUPER_ADMIN_MANAGE_TENANTS_PATH,
  SUPER_ADMIN_MODULES_PATH,
  SUPER_ADMIN_PATH,
  SUPER_ADMIN_PROFILE_PATH,
  SUPER_ADMIN_SETTINGS_PATH,
  SUPER_ADMIN_SUPPORT_TICKETS_PATH,
  SUPER_ADMIN_TENANT_ACTIVITY_PATH,
  SUPER_ADMIN_TOKENS_PATH,
} from "@/app/common/lib/routes";
import { listTenants, TENANT_DB_STATUS_LABEL, type Tenant } from "@/app/components/tenants/tenant-api";
import { listTickets, STATUS_LABEL, type TicketRow } from "@/app/components/support/ticket-api";
import { Portal } from "@/app/components/ui/portal";
import { focusHref } from "@/app/components/layout/search-focus";
import { PAGES, rank, searchIndex, type PageKey } from "@/app/components/layout/search-index";

type Group = "pages" | "tenants" | "tickets";

interface Item {
  id: string;
  group: Group;
  title: string;
  sub?: string;
  href: string;
  icon: LucideIcon;
  /** More words that find this row but are not shown. */
  keys?: string;
}

/** Tenants and tickets are read once when the box is first used, then again when they are older than this. */
const STALE_MS = 60_000;
const PER_GROUP = 5;
/** Pages and the parts inside them share one group, so a word that is in many places (LLM) lists all of them. */
const PER_PAGES = 10;
let cache: { at: number; tenants: Tenant[]; tickets: TicketRow[] } | null = null;

/** Where each page is, and its icon. The pages and their parts themselves are in search-index.ts. */
const PAGE_AT: Record<PageKey, { id: string; href: string; icon: LucideIcon }> = {
  dashboard: { id: "p-dash", href: SUPER_ADMIN_PATH, icon: LayoutDashboard },
  revenue: { id: "p-rev", href: FOUNDER_REVENUE_PATH, icon: ChartNoAxesColumn },
  tenants: { id: "p-ten", href: SUPER_ADMIN_MANAGE_TENANTS_PATH, icon: Building2 },
  studio: { id: "p-studio", href: SUPER_ADMIN_AGENT_STUDIO_PATH, icon: SlidersHorizontal },
  credits: { id: "p-tok", href: SUPER_ADMIN_TOKENS_PATH, icon: Coins },
  modules: { id: "p-mod", href: SUPER_ADMIN_MODULES_PATH, icon: Blocks },
  activity: { id: "p-act", href: SUPER_ADMIN_TENANT_ACTIVITY_PATH, icon: Activity },
  console: { id: "p-ai", href: SUPER_ADMIN_SETTINGS_PATH, icon: Bot },
  profile: { id: "p-prof", href: SUPER_ADMIN_PROFILE_PATH, icon: User },
  tickets: { id: "p-sup", href: SUPER_ADMIN_SUPPORT_TICKETS_PATH, icon: Headset },
};

/**
 * The search box in the Super Admin top bar. It finds the pages of this app, tenants (by name, admin, email, billing ID or GSTIN) and support tickets
 * (by number, title or tenant), and the parts inside the pages (a tab, a card). Picking a result opens it and brings it into focus: the page with the part scrolled to
 * and flashed, the tenant's panel, the ticket's panel. Audit Logs is not searched here (it has its own search box). Agents and calls are not searched: this app holds no list of them.
 */
export function GlobalSearch({ className }: { className?: string }) {
  const t = useT();
  const router = useRouter();
  const phone = useMediaQuery("(max-width: 479.98px)");
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [data, setData] = useState<{ tenants: Tenant[]; tickets: TicketRow[] } | null>(cache);
  const [loading, setLoading] = useState(false);
  const field = useRef<HTMLLabelElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();

  const q = value.trim();
  const words = useMemo(() => q.toLowerCase().split(/\s+/).filter(Boolean), [q]);

  const items = useMemo<Item[]>(() => {
    // A page's name as the Super Admin sees it, in the language that is on.
    const nameOf = (page: { nameKey: string; name: string }) => t(page.nameKey, page.name);
    // The pages and their parts come from search-index.ts, which leaves out the pages that have their own search (Audit Logs).
    if (words.length === 0) {
      return PAGES.slice(0, 6).map((p): Item => ({ id: PAGE_AT[p.key].id, group: "pages", title: t(p.nameKey, p.name), sub: p.sub, href: PAGE_AT[p.key].href, icon: PAGE_AT[p.key].icon }));
    }
    const best = <T,>(rows: T[], score: (row: T) => number | null, cap: number) =>
      rows
        .map((row) => ({ row, s: score(row) }))
        .filter((x): x is { row: T; s: number } => x.s !== null)
        .sort((a, b) => a.s - b.s)
        .slice(0, cap)
        .map((x) => x.row);
    const found: Item[] = [
      ...searchIndex(words, PER_PAGES).map((hit, i): Item => {
        const at = PAGE_AT[hit.page.key];
        return hit.kind === "page"
          ? { id: at.id, group: "pages", title: nameOf(hit.page), sub: hit.page.sub, href: at.href, icon: at.icon }
          : { id: `${at.id}-${hit.section.focus}-${i}`, group: "pages", title: hit.section.title, sub: nameOf(hit.page), href: focusHref(at.href, hit.section.focus), icon: at.icon };
      }),
      ...best(data?.tenants ?? [], (x) => rank(words, x.name, [x.admin_name, x.admin_email, x.id, x.gstin].filter(Boolean).join(" ")), PER_GROUP).map(
        (x): Item => ({
          id: `t-${x.id}`,
          group: "tenants",
          title: x.name,
          sub: [TENANT_DB_STATUS_LABEL[x.status], x.admin_email].filter(Boolean).join(" · "),
          href: `${SUPER_ADMIN_MANAGE_TENANTS_PATH}?open=${encodeURIComponent(x.id)}`,
          icon: Building2,
        })
      ),
      ...best(data?.tickets ?? [], (x) => rank(words, x.title, `${x.ticket_id} ${x.tenant_name} ${x.category}`), PER_GROUP).map(
        (x): Item => ({
          id: `k-${x.ticket_id}`,
          group: "tickets",
          title: `#${x.ticket_id} ${x.title}`,
          sub: [x.tenant_name, STATUS_LABEL[x.status]].filter(Boolean).join(" · "),
          href: `${SUPER_ADMIN_SUPPORT_TICKETS_PATH}?open=${encodeURIComponent(x.ticket_id)}`,
          icon: Headset,
        })
      ),
    ];
    return found;
  }, [words, data, t]);

  const activeIndex = Math.max(0, Math.min(active, items.length - 1));

  // Tenants and tickets are fetched the first time the box is used. A failed read leaves those groups out; pages still work.
  const ensureData = () => {
    if (cache && Date.now() - cache.at < STALE_MS) {
      setData(cache);
      return;
    }
    setLoading(true);
    Promise.allSettled([listTenants(), listTickets()]).then(([a, b]) => {
      cache = { at: Date.now(), tenants: a.status === "fulfilled" ? a.value : (cache?.tenants ?? []), tickets: b.status === "fulfilled" ? b.value : (cache?.tickets ?? []) };
      setData(cache);
      setLoading(false);
    });
  };

  const choose = (item: Item) => {
    setOpen(false);
    setValue("");
    input.current?.blur();
    router.push(item.href);
  };

  // The list is drawn on the page itself, under the box, so no panel around the top bar can cut it. It stays inside the window.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const box = field.current;
      const el = list.current;
      if (!box || !el) return;
      const r = box.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const w = Math.min(Math.max(r.width, 380), vw - 16);
      el.style.width = `${w}px`;
      el.style.top = `${r.bottom + 8}px`;
      el.style.left = `${Math.max(8, Math.min(r.left, vw - 8 - w))}px`;
      el.style.maxHeight = `${Math.max(160, Math.min(440, window.innerHeight - r.bottom - 24))}px`;
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, items.length]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!field.current?.contains(target) && !list.current?.contains(target)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      if (items.length === 0) return;
      setActive((i) => (Math.min(i, items.length - 1) + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length);
    } else if (e.key === "Enter") {
      if (open && items[activeIndex]) {
        e.preventDefault();
        choose(items[activeIndex]);
      }
    } else if (e.key === "Escape") {
      if (open) {
        e.stopPropagation();
        setOpen(false);
      } else {
        setValue("");
      }
    }
  };

  const headings: Record<Group, string> = {
    pages: words.length === 0 ? t("search.go", "Go to") : t("search.pages", "Pages"),
    tenants: t("search.tenants", "Tenants"),
    tickets: t("search.tickets", "Support tickets"),
  };
  const showNoMatch = words.length > 0 && items.length === 0 && !loading;

  return (
    <>
      <label ref={field} className={cn("glass-pill flex h-10 min-w-0 items-center gap-2.5 rounded-[14px] px-3.5 text-ink-muted focus-within:ring-2 focus-within:ring-[#1E9E5A]/40 sm:h-[46px] sm:rounded-2xl sm:gap-3 sm:px-4", className ?? "flex-1")}>
        <Search size={18} strokeWidth={2} aria-hidden="true" className="shrink-0" />
        <input
          ref={input}
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && items[activeIndex] ? `${listId}-${activeIndex}` : undefined}
          aria-label={t("founder.search", "Search")}
          autoComplete="off"
          spellCheck={false}
          maxLength={100}
          value={value}
          onFocus={() => {
            ensureData();
            setOpen(true);
          }}
          onChange={(e) => {
            setValue(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          placeholder={phone ? t("founder.search", "Search") : t("search.placeholder", "Search pages, tenants, tickets")}
          className="min-w-0 flex-1 text-ellipsis bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-muted"
        />
      </label>
      {open && (
        <Portal>
          <div
            ref={list}
            id={listId}
            role="listbox"
            aria-label={t("founder.search", "Search")}
            className="scrollbar-thin fixed z-[70] overflow-y-auto rounded-2xl border border-white/10 bg-[#121614] p-1.5 text-white shadow-[0_18px_44px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.08)]"
          >
            {showNoMatch && <p role="status" className="px-2.5 py-3 text-[12.5px] text-white/55">{t("search.noMatch", "No page, tenant or ticket matches.")}</p>}
            {items.map((item, i) => {
              const Icon = item.icon;
              const heading = i === 0 || items[i - 1].group !== item.group;
              return (
                <div key={item.id}>
                  {heading && <p role="presentation" className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-white/45">{headings[item.group]}</p>}
                  <button
                    type="button"
                    role="option"
                    id={`${listId}-${i}`}
                    data-index={i}
                    aria-selected={i === activeIndex}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseMove={() => setActive(i)}
                    onClick={() => choose(item)}
                    className={cn("flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors", i === activeIndex ? "bg-white/10" : "hover:bg-white/5")}
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-[#4ADE80]">
                      <Icon size={16} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium text-white/90">{item.title}</span>
                      {item.sub && <span className="block truncate text-[12px] text-white/50">{item.sub}</span>}
                    </span>
                    {i === activeIndex && <CornerDownLeft size={14} aria-hidden="true" className="shrink-0 text-white/40 max-sm:hidden" />}
                  </button>
                </div>
              );
            })}
            {loading && words.length > 0 && <p role="status" className="px-2.5 py-2 text-[12px] text-white/50">{t("search.loading", "Looking through tenants and tickets...")}</p>}
          </div>
        </Portal>
      )}
    </>
  );
}
