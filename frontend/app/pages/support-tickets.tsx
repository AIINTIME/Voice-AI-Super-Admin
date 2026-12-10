"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpDown, Calendar, Eye, EyeClosed, Headset, Search } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { DateRangePicker } from "@/app/components/founder/date-range-picker";
import { FilterSelect } from "@/app/components/founder/ui";
import { TopBar } from "@/app/components/layout/top-bar";
import { DEFAULT_PAGE_SIZE, PaginationBar } from "@/app/components/ui/pagination-bar";
import { TENANT_DB_STATUS_LABEL, listTenants, type Tenant, type TenantDbStatus } from "@/app/components/tenants/tenant-api";
import { TenantSwitcher, type SwitcherItem } from "@/app/components/tenants/tenant-switcher";
import { InProgressCard, PriorityCard, ResolvedCard, TotalCard } from "@/app/components/support/ticket-kpis";
import { TicketDrawer } from "@/app/components/support/ticket-drawer";
import { CategoryPill, PriorityPill, StatusPill } from "@/app/components/support/ticket-pills";
import {
  CATEGORIES, CATEGORY_LABEL, PRIORITIES, PRIORITY_LABEL, STATUSES, STATUS_LABEL, categoryKey, categoryLabel, changeTicket, formatWhen, getTicket, isoDay, listTickets, sendChat,
  type TicketDetail, type TicketPriority, type TicketRow, type TicketStatus,
} from "@/app/components/support/ticket-api";

const NO_DATE = "Select Date";
/** New tickets arrive from the tenant app while this page is open, so the list is read again this often. */
const REFRESH_MS = 60_000;

const TH = "px-3 py-3.5 text-[13.5px] font-bold text-ink";

/** Column widths shared by the header table and the row table. */
function ColGroup() {
  return (
    <colgroup>
      <col className="w-[6%]" />
      <col className="w-[11%]" />
      <col className="w-[15%]" />
      <col className="w-[14%]" />
      <col className="w-[15%]" />
      <col className="w-[10%]" />
      <col className="w-[17%]" />
      <col className="w-[12%]" />
    </colgroup>
  );
}

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** The status chip of a tenant in the switcher. Only an active tenant is live. */
const tenantChip = (s: TenantDbStatus): NonNullable<SwitcherItem["status"]> => ({
  label: TENANT_DB_STATUS_LABEL[s],
  tone: ({ active: "success", onboarding: "warning", suspended: "danger" } as const)[s],
  live: s === "active",
});

/** Operations > Support Tickets. Tenant admins raise tickets in the Hi and Hello app; this page lists them from the database. */
export default function SupportTicketsPage() {
  const t = useT();
  // null until the first answer arrives.
  const [tickets, setTickets] = useState<TicketRow[] | null>(null);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [viewId, setViewId] = useState<string | null>(null);
  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [tenant, setTenant] = useState("all");
  const [priority, setPriority] = useState("all");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");
  // Off until the user picks a date: the button reads "Select Date" and the list is not filtered by day.
  const [range, setRange] = useState<string>(NO_DATE);
  const [days, setDays] = useState<{ start: Date; end: Date } | null>(null);
  const [sort, setSort] = useState<"latest" | "oldest">("latest");
  // The table grows with its rows. The page's one scroll box (under the title card) scrolls them, so there is no second scrollbar.

  // The tickets and the tenants. The first read shows its error; a later silent reload keeps what is on screen if it fails.
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    let cancelled = false;
    // The tenants load on their own, so the switcher still lists them when the tickets call fails.
    const run = (silent: boolean) => {
      listTenants()
        .then((rows) => !cancelled && setTenants(rows))
        .catch(() => undefined);
      return listTickets()
        .then((rows) => {
          if (cancelled) return;
          setTickets(rows);
          setLoadError(null);
        })
        .catch((e) => !cancelled && !silent && setLoadError(messageOf(e, "The tickets could not be loaded")));
    };
    void run(false);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void run(true);
    }, REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [reloadKey]);

  // The tenant switcher lists every tenant in the tenants table, with its real ticket count and status.
  const tenantOptions = useMemo<SwitcherItem[]>(() => {
    const all = tickets ?? [];
    const plural = (k: number) => `${k} ticket${k === 1 ? "" : "s"}`;
    const count = new Map<string, number>();
    for (const x of all) count.set(x.tenant_id, (count.get(x.tenant_id) ?? 0) + 1);
    const known = new Set(tenants.map((x) => x.id));
    // A tenant the tenants call did not return (a failed call) is still listed from its tickets, so no ticket is unreachable.
    const fromTickets = all.filter((x, i) => !known.has(x.tenant_id) && all.findIndex((y) => y.tenant_id === x.tenant_id) === i);
    const rows: SwitcherItem[] = [
      ...tenants.map((x) => ({ id: x.id, name: x.name, detail: plural(count.get(x.id) ?? 0), status: tenantChip(x.status) })),
      ...fromTickets.map((x) => ({ id: x.tenant_id, name: x.tenant_name, detail: plural(count.get(x.tenant_id) ?? 0), status: tenantChip(x.tenant_status) })),
    ].sort((a, b) => a.name.localeCompare(b.name));
    return [{ id: "all", name: t("support.tickets.allTenants", "All tenants"), detail: `Every tenant · ${plural(all.length)}` }, ...rows];
  }, [tickets, tenants, t]);

  // The cards follow the tenant picked at the top.
  const scoped = useMemo(() => (tickets ?? []).filter((x) => tenant === "all" || x.tenant_id === tenant), [tickets, tenant]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = scoped.filter((x) => {
      if (priority !== "all" && x.priority !== priority) return false;
      if (category !== "all" && categoryKey(x.category) !== category) return false;
      if (status !== "all" && x.status !== status) return false;
      if (days) {
        const day = isoDay(new Date(x.date_created));
        if (day < isoDay(days.start) || day > isoDay(days.end)) return false;
      }
      return !q || [x.ticket_id, x.title, x.tenant_name, categoryLabel(x.category)].some((v) => v.toLowerCase().includes(q));
    });
    const when = (x: TicketRow) => Date.parse(x.date_created) || 0;
    return [...rows].sort((a, b) => (sort === "latest" ? when(b) - when(a) : when(a) - when(b)));
  }, [scoped, query, priority, category, status, days, sort]);

  // Opening a ticket reads it fresh: the chat is decrypted and the attachment links are made at this moment (they last 15 minutes).
  const openId = useRef<string | null>(null);
  const openTicket = useCallback(async (id: string) => {
    openId.current = id;
    setViewId(id);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const d = await getTicket(id);
      if (openId.current === id) setDetail(d);
    } catch (e) {
      if (openId.current === id) setDetailError(messageOf(e, "The ticket could not be loaded"));
    } finally {
      if (openId.current === id) setDetailLoading(false);
    }
  }, []);
  const closeTicket = () => {
    openId.current = null;
    setViewId(null);
    setDetail(null);
  };

  /** Shows the answer of a save in the panel and in the list line. A failed save throws, and the panel shows the message. */
  const saved = (d: TicketDetail) => {
    setDetail(d);
    setTickets((all) => (all ?? []).map((x) => (x.ticket_id === d.ticket_id ? { ...x, status: d.status, priority: d.priority, attachment_count: d.attachment_count, message_count: d.message_count } : x)));
  };
  const onChange = async (change: { status?: TicketStatus; priority?: TicketPriority }) => {
    if (viewId) saved(await changeTicket(viewId, change));
  };
  const onChat = async (text: string) => {
    if (viewId) saved(await sendChat(viewId, text));
  };

  // Paging is done here: the list is read in one go. The page goes back to 1 whenever a filter, the search or the sort changes, because the saved page belongs to one set of filters.
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [paging, setPaging] = useState({ sig: "", page: 1 });
  const cardRef = useRef<HTMLElement | null>(null);
  const filterSig = [query, tenant, priority, category, status, range, sort, pageSize].join("|");
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(paging.sig === filterSig ? paging.page : 1, pageCount);
  const first = (current - 1) * pageSize;
  const pageRows = filtered.slice(first, first + pageSize);
  const goTo = (next: number) => {
    setPaging({ sig: filterSig, page: Math.min(Math.max(1, next), pageCount) });
    // A new page starts at the top of the table, under the fixed filters, not in the middle of the old rows.
    const card = cardRef.current;
    const box = card?.closest<HTMLElement>(".sa-scroll");
    if (card && box) {
      const gap = card.getBoundingClientRect().top - box.getBoundingClientRect().top;
      if (gap < 0) box.scrollTop += gap;
    }
  };

  const list = tickets ?? [];
  return (
    <div className="sa-page flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("support.tickets.title", "Support Tickets")}
        subtitle={t("support.tickets.subtitle", "Manage, track, and resolve support tickets across all tenants.")}
        icon={<Headset size={22} strokeWidth={2} />}
        center={<TenantSwitcher items={tenantOptions} value={tenant} onChange={setTenant} loading={tickets === null && !loadError} label={t("support.tickets.pickTenant", "Choose a tenant")} />}
      />
      {/* No padding at the top or bottom: scrolled to the end, the card meets the title card and the bottom edge, with no strip of the summary cards showing above it. The gap above the summary cards is their own padding. the table card is as tall as this box (see .tk-scroll), so once the summary cards are scrolled away the card fills the box and only its rows scroll, inside the card. */}
      <div className="sa-scroll tk-scroll scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2.5 sm:px-4">
        <div className="mx-auto flex w-full max-w-[1760px] flex-col gap-3 pt-2.5 sm:gap-4 sm:pt-4">
          {/* Headline numbers */}
          <div className="tk-kpiwrap">
            <div className="tk-kpis">
              <TotalCard tickets={scoped} />
              <PriorityCard tickets={scoped} />
              <InProgressCard tickets={scoped} />
              <ResolvedCard tickets={scoped} />
            </div>
          </div>

          <div>
            {/* List */}
            <section ref={cardRef} aria-label={t("support.tickets.list", "Tickets")} className="tk-card flex min-w-0 flex-col overflow-clip rounded-[22px] bg-[#FAFDFB] shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]">
              {/* Fixed: the filters stay at the top of the card. On a phone or a short window they get their own scroll so they never fill the screen. */}
              <div className="scrollbar-thin flex shrink-0 flex-wrap items-center gap-2.5 px-3 py-3 max-sm:max-h-[24dvh] max-sm:overflow-y-auto sm:gap-3 sm:px-5 sm:py-4 [@media(max-height:640px)]:max-h-[34dvh] [@media(max-height:640px)]:overflow-y-auto">
                <label className="flex h-11 min-w-[min(100%,12.5rem)] flex-1 items-center gap-2.5 rounded-xl border border-[#BFD9CA] bg-white px-3.5 text-ink-muted transition-shadow focus-within:border-[#1E9E5A] focus-within:shadow-[0_0_0_4px_rgba(30,158,90,0.12)]">
                  <Search size={17} aria-hidden="true" className="shrink-0" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    aria-label={t("support.tickets.search", "Search tickets")}
                    placeholder={t("support.tickets.searchPlaceholder", "Search tickets...")}
                    className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-muted"
                  />
                </label>
                <FilterSelect
                  label={t("support.tickets.status", "Status")}
                  value={status}
                  onChange={setStatus}
                  options={[{ value: "all", label: "Status: All" }, ...STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))]}
                  fixedWidth="w-full sm:w-[160px]"
                  rootClassName="min-w-[9.5rem] flex-1 sm:flex-none"
                  toneClass="border-[#BFD9CA] bg-white text-ink"
                />
                <FilterSelect
                  label={t("support.tickets.priority", "Priority")}
                  value={priority}
                  onChange={setPriority}
                  options={[{ value: "all", label: "Priority: All" }, ...PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))]}
                  fixedWidth="w-full sm:w-[160px]"
                  rootClassName="min-w-[9.5rem] flex-1 sm:flex-none"
                  toneClass="border-[#BFD9CA] bg-white text-ink"
                />
                <FilterSelect
                  label={t("support.tickets.category", "Category")}
                  value={category}
                  onChange={setCategory}
                  options={[{ value: "all", label: "Category: All" }, ...CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))]}
                  fixedWidth="w-full sm:w-[190px]"
                  rootClassName="min-w-[9.5rem] flex-1 sm:flex-none"
                  toneClass="border-[#BFD9CA] bg-white text-ink"
                />
                <FilterSelect
                  label={t("support.tickets.sort", "Sort by date")}
                  value={sort}
                  onChange={(v) => {
                    setSort(v as "latest" | "oldest");
                  }}
                  options={[
                    { value: "latest", label: t("support.tickets.sort.latest", "Latest to Oldest") },
                    { value: "oldest", label: t("support.tickets.sort.oldest", "Oldest to Latest") },
                  ]}
                  icon={<ArrowUpDown size={16} className="text-[#1E9E5A]" aria-hidden="true" />}
                  fixedWidth="w-full sm:w-[205px]"
                  rootClassName="min-w-[9.5rem] flex-1 sm:flex-none"
                  toneClass="border-[#BFD9CA] bg-white text-ink"
                />
                <DateRangePicker label={t("support.tickets.range", "Date range")} value={range} onChange={setRange} onRange={setDays} defaultValue={NO_DATE} className="!border-[#BFD9CA] w-full min-w-0 sm:w-fit sm:min-w-[240px]" rootClassName="w-full sm:w-auto sm:flex-none" icon={<Calendar size={16} className="text-[#1E9E5A]" aria-hidden="true" />} />
              </div>

              {/* The rows scroll here, inside the card. The column headings stay at the top of this box, so they line up with the rows. */}
              <div className="scrollbar-thin tk-rows flex-1 px-2.5 pb-3 [min-height:0] [overflow-y:auto] sm:px-4 sm:pb-4">
                <div className="tk-headwrap sticky top-0 z-[2] bg-[#FAFDFB] pb-3">
                <div className="tk-head overflow-hidden rounded-xl bg-[#F1F6F3]">
                  <table className="w-full table-fixed border-collapse text-[13.5px]">
                    <ColGroup />
                    <thead>
                      <tr className="text-left">
                        <th scope="col" className={cn(TH, "pl-4")}>{t("support.tickets.col.serial", "S.No")}</th>
                        <th scope="col" className={TH}>{t("support.tickets.col.id", "Ticket ID")}</th>
                        <th scope="col" className={TH}>{t("support.tickets.col.subject", "Subject")}</th>
                        <th scope="col" className={TH}>{t("support.tickets.category", "Category")}</th>
                        <th scope="col" className={TH}>{t("support.tickets.status", "Status")}</th>
                        <th scope="col" className={TH}>{t("support.tickets.priority", "Priority")}</th>
                        <th scope="col" className={TH}>{t("support.tickets.col.created", "Created")}</th>
                        <th scope="col" className={cn(TH, "px-3 text-center")}>{t("support.tickets.col.action", "Action")}</th>
                      </tr>
                    </thead>
                  </table>
                </div>
                </div>
                <div className="tk-body overflow-x-hidden">
                  <table className="w-full table-fixed border-collapse text-[13.5px]">
                    <ColGroup />
                    <tbody>
                      {pageRows.map((x, i) => (
                        <tr key={x.ticket_id} className="border-b border-[#EDF3EF] text-ink transition-colors last:border-b-0 hover:bg-[#F4FAF7]">
                          <td className="whitespace-nowrap py-3.5 pl-4 pr-3 font-medium text-ink-muted">{first + i + 1}</td>
                          <td className="whitespace-nowrap px-3 py-3.5">
                            <span className="rounded-lg bg-[#DFF4E8] px-2.5 py-1 text-[12.5px] font-bold text-[#1B7A47]">#{x.ticket_id}</span>
                          </td>
                          <td className="px-3 py-3.5"><span className="block truncate" title={x.title}>{x.title}</span></td>
                          <td className="px-3 py-3.5"><CategoryPill category={x.category} /></td>
                          <td className="px-3 py-3.5"><StatusPill status={x.status} /></td>
                          <td className="px-3 py-3.5"><PriorityPill priority={x.priority} /></td>
                          <td className="px-3 py-3.5 text-ink-muted"><span className="block truncate" title={formatWhen(x.date_created)}>{formatWhen(x.date_created)}</span></td>
                          <td className="px-3 py-2.5 text-center">
                            {/* Same button as View on Manage Tenants: the eye stays closed until the pointer or keyboard focus reaches it. */}
                            <button
                              type="button"
                              onClick={() => void openTicket(x.ticket_id)}
                              aria-label={`${t("support.tickets.view", "View")} ${x.ticket_id}`}
                              className="group inline-flex h-10 items-center gap-2 rounded-xl border border-accent-violet-500/25 bg-white/60 px-4 text-[13.5px] font-semibold text-[#345746] transition-all duration-200 hover:-translate-y-px hover:border-accent-violet-500 focus-visible:-translate-y-px [@media(pointer:coarse)]:h-11"
                            >
                              <span className="relative h-4 w-4 shrink-0" aria-hidden="true">
                                <EyeClosed size={16} className="absolute inset-0 transition-opacity duration-200 group-hover:opacity-0 group-focus-visible:opacity-0" />
                                <Eye size={16} className="absolute inset-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100" />
                              </span>
                              {t("support.tickets.view", "View")}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {tickets === null && !loadError && <p className="px-4 py-12 text-center text-[14px] font-semibold text-ink-muted">{t("support.tickets.loadingList", "Loading tickets...")}</p>}
                  {loadError && (
                    <div className="px-4 py-12 text-center">
                      <p role="alert" className="text-[14px] font-semibold text-[#B42318]">{loadError}</p>
                      <button type="button" onClick={() => {
                        setLoadError(null);
                        setReloadKey((k) => k + 1);
                      }} className="mt-3 h-10 rounded-xl border border-ink/15 bg-white px-4 text-[13.5px] font-semibold text-ink">{t("support.tickets.retry", "Try again")}</button>
                    </div>
                  )}
                  {tickets !== null && list.length === 0 && <p className="px-4 py-12 text-center text-[14px] font-semibold text-ink">{t("support.tickets.none", "No tickets have been raised yet.")}</p>}
                  {tickets !== null && list.length > 0 && filtered.length === 0 && <p className="px-4 py-12 text-center text-[14px] font-semibold text-ink">{t("support.tickets.empty", "No tickets match these filters.")}</p>}
                </div>
              </div>

              {/* Fixed: the count and the page buttons stay at the bottom of the card while the rows scroll. */}
              {tickets !== null && list.length > 0 && (
                <div className="shrink-0 border-t border-ink/10 bg-[#FAFDFB] px-3 py-2.5 sm:px-5">
                  <PaginationBar
                    total={filtered.length}
                    totalAll={scoped.length}
                    page={current}
                    pageSize={pageSize}
                    onPage={goTo}
                    onPageSize={(n) => {
                      setPageSize(n);
                    }}
                    noun={t("support.tickets.tickets", "tickets")}
                    label={t("support.tickets.pagination", "Ticket pages")}
                  />
                </div>
              )}
            </section>
          </div>
        </div>
      </div>

      <TicketDrawer
        id={viewId}
        detail={detail}
        loading={detailLoading}
        error={detailError}
        onClose={closeTicket}
        onRetry={() => viewId && void openTicket(viewId)}
        onChange={onChange}
        onChat={onChat}
      />
    </div>
  );
}
