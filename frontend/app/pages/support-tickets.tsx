"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpDown, Calendar, Eye, EyeClosed, Headset, Search } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { DateRangePicker } from "@/app/components/founder/date-range-picker";
import { FilterSelect } from "@/app/components/founder/ui";
import { TopBar } from "@/app/components/layout/top-bar";
import { TENANT_DB_STATUS_LABEL } from "@/app/components/tenants/tenant-api";
import { TenantSwitcher, type SwitcherItem } from "@/app/components/tenants/tenant-switcher";
import { InProgressCard, PriorityCard, ResolvedCard, TotalCard } from "@/app/components/support/ticket-kpis";
import { TicketDrawer } from "@/app/components/support/ticket-drawer";
import { PriorityPill, StatusPill } from "@/app/components/support/ticket-pills";
import {
  CURRENT_USER, KPI_TRENDS, TENANT_STATUS, PRIORITIES, PRIORITY_LABEL, STATUSES, STATUS_LABEL, SUPPORT_TICKETS,
  type SupportTicket, type TicketStatus,
} from "@/app/mockup-data/support-tickets";

const NO_DATE = "Select Date";
/** Space the layout keeps under the list box: the card padding, the page padding and the shell edge. Any more than this shows as an extra gap under the card, any less makes the page scroll. */
const BOTTOM_GAP = 40;
const MIN_LIST_HEIGHT = 220;

/** A day as yyyy-mm-dd in local time, to compare with the ticket dates. */
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const TH = "px-3 py-3.5 text-[13.5px] font-bold text-ink";

/** Column widths shared by the header table and the row table. */
function ColGroup() {
  return (
    <colgroup>
      <col className="w-[7%]" />
      <col className="w-[11%]" />
      <col className="w-[22%]" />
      <col className="w-[15%]" />
      <col className="w-[12%]" />
      <col className="w-[11%]" />
      <col className="w-[9%]" />
      <col className="w-[13%]" />
    </colgroup>
  );
}

/** Operations > Support Tickets. Sample data only (app/mockup-data/support-tickets.ts): nothing is saved to a server. */
export default function SupportTicketsPage() {
  const t = useT();
  const [tickets, setTickets] = useState<SupportTicket[]>(SUPPORT_TICKETS);
  const [viewId, setViewId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [tenant, setTenant] = useState("all");
  const [priority, setPriority] = useState("all");
  const [status, setStatus] = useState("all");
  // Off until the user picks a date: the button reads "Select Date" and the list is not filtered by day.
  const [range, setRange] = useState<string>(NO_DATE);
  const [days, setDays] = useState<{ start: Date; end: Date } | null>(null);
  // The row box is as tall as the window allows, so at full screen the whole table shows without scrolling the page,
  // and the rows scroll inside it. On a short window it keeps a minimum height and the page scrolls instead.
  const listRef = useRef<HTMLDivElement>(null);
  const [listHeight, setListHeight] = useState(340);
  useEffect(() => {
    const fit = () => {
      const el = listRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setListHeight(Math.max(MIN_LIST_HEIGHT, Math.floor(window.innerHeight - top - BOTTOM_GAP)));
    };
    // The observer reports once when it starts and again whenever the layout above the list changes size.
    const observer = new ResizeObserver(fit);
    observer.observe(document.body);
    window.addEventListener("resize", fit);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, []);
  const [sort, setSort] = useState<"latest" | "oldest">("latest");

  const tenants = useMemo(() => [...new Set(tickets.map((x) => x.tenant))].sort(), [tickets]);
  const tenantOptions = useMemo<SwitcherItem[]>(() => {
    const n = (name: string) => tickets.filter((x) => x.tenant === name).length;
    const plural = (k: number) => `${k} ticket${k === 1 ? "" : "s"}`;
    return [{ id: "all", name: t("support.tickets.allTenants", "All tenants"), detail: `Every tenant · ${plural(tickets.length)}` }, ...tenants.map((x) => {
      const st = TENANT_STATUS[x] ?? "active";
      return { id: x, name: x, detail: plural(n(x)), status: { label: TENANT_DB_STATUS_LABEL[st], tone: ({ active: "success", onboarding: "warning", suspended: "danger" } as const)[st], live: st === "active" } };
    })];
  }, [tickets, tenants, t]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = tickets.filter((x) => {
      if (tenant !== "all" && x.tenant !== tenant) return false;
      if (priority !== "all" && x.priority !== priority) return false;
      if (status !== "all" && x.status !== status) return false;
      if (days && (x.date < isoDay(days.start) || x.date > isoDay(days.end))) return false;
      return !q || [x.id, x.subject, x.tenant, x.reportedBy].some((v) => v.toLowerCase().includes(q));
    });
    // Newest day first; on the same day the higher ticket number is the newer ticket.
    const order = (x: (typeof rows)[number]) => `${x.date}-${x.id.slice(3).padStart(6, "0")}`;
    return [...rows].sort((a, b) => (sort === "latest" ? order(b).localeCompare(order(a)) : order(a).localeCompare(order(b))));
  }, [tickets, query, tenant, priority, status, days, sort]);

  const viewing = tickets.find((x) => x.id === viewId);
  const stamp = () => new Date().toLocaleString("en-IN", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  /** A resolved ticket has met its SLA, and a reopened one starts a fresh timer. */
  const setStatusOf = (id: string, next: TicketStatus) => {
    const ticket = tickets.find((x) => x.id === id);
    if (!ticket || ticket.status === next) return;
    const sla: SupportTicket["sla"] = next === "resolved" ? { state: "met" } : ticket.sla.state === "due" ? ticket.sla : { state: "due", hours: ticket.priority === "high" ? 2 : ticket.priority === "medium" ? 6 : 12 };
    const now = stamp();
    setTickets((all) =>
      all.map((x) =>
        x.id === id
          ? { ...x, status: next, sla, updated: "Just now", activity: [...x.activity, { kind: "status", status: next, title: "Status changed", text: `Status changed from "${STATUS_LABEL[x.status]}" to "${STATUS_LABEL[next]}".`, time: now }] }
          : x,
      ),
    );
  };

  /** Opens a resolved ticket again, with a fresh SLA timer. */
  const reopen = (id: string) => {
    const ticket = tickets.find((x) => x.id === id);
    if (!ticket || ticket.status !== "resolved") return;
    const now = stamp();
    setTickets((all) =>
      all.map((x) =>
        x.id === id
          ? { ...x, status: "open", sla: { state: "due", hours: x.priority === "high" ? 2 : x.priority === "medium" ? 6 : 12 }, updated: "Just now", activity: [...x.activity, { kind: "status", status: "reopened", title: "Ticket re-opened", text: 'Status changed from "Resolved" to "Open".', time: now }] }
          : x,
      ),
    );
  };

  /** The sample chat only keeps the message on this page. Nothing is sent to the tenant. */
  const sendChat = (id: string, text: string) => {
    const time = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true }).toUpperCase();
    setTickets((all) => all.map((x) => (x.id === id ? { ...x, chat: [...x.chat, { from: "support", text, time }] } : x)));
  };

  const addRemark = (id: string, text: string) => {
    const now = stamp();
    setTickets((all) =>
      all.map((x) =>
        x.id === id
          ? { ...x, updated: "Just now", comments: [...x.comments, { author: CURRENT_USER, text, time: now }], activity: [...x.activity, { kind: "remark", title: "Remark added", text: `${CURRENT_USER} added a remark.`, time: now }] }
          : x,
      ),
    );
  };


  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("support.tickets.title", "Support Tickets")}
        subtitle={t("support.tickets.subtitle", "Manage, track, and resolve support tickets across all tenants.")}
        icon={<Headset size={22} strokeWidth={2} />}
        center={<TenantSwitcher items={tenantOptions} value={tenant} onChange={setTenant} label={t("support.tickets.pickTenant", "Choose a tenant")} />}
      />
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-4">
        <div className="flex flex-col gap-4">
          {/* Headline numbers */}
          <div className="flex flex-wrap gap-4">
            <TotalCard tickets={tickets} />
            <PriorityCard tickets={tickets} />
            <InProgressCard tickets={tickets} />
            <ResolvedCard tickets={tickets} trend={KPI_TRENDS.resolved} />
          </div>

          <div>
            {/* List */}
            <section aria-label={t("support.tickets.list", "Tickets")} className="min-w-0 rounded-[22px] bg-white/90 shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]">
              <div className="flex flex-wrap items-center gap-3 px-5 py-4">
                <label className="flex h-11 min-w-[200px] flex-1 items-center gap-2.5 rounded-xl border border-[#BFD9CA] bg-white px-3.5 text-ink-muted transition-shadow focus-within:border-[#1E9E5A] focus-within:shadow-[0_0_0_4px_rgba(30,158,90,0.12)]">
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
                  fixedWidth="w-[160px]"
                  toneClass="border-[#BFD9CA] bg-white text-ink"
                />
                <FilterSelect
                  label={t("support.tickets.priority", "Priority")}
                  value={priority}
                  onChange={setPriority}
                  options={[{ value: "all", label: "Priority: All" }, ...PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))]}
                  fixedWidth="w-[160px]"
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
                  fixedWidth="w-[205px]"
                  toneClass="border-[#BFD9CA] bg-white text-ink"
                />
                <DateRangePicker label={t("support.tickets.range", "Date range")} value={range} onChange={setRange} onRange={setDays} defaultValue={NO_DATE} className="!border-[#BFD9CA]" icon={<Calendar size={16} className="text-[#1E9E5A]" aria-hidden="true" />} />
              </div>

              {/* The header sits above the scroll area, so the scrollbar starts just below it. Its own invisible scrollbar keeps the columns lined up with the rows. */}
              <div className="px-4 pb-4">
                <div style={{ scrollbarColor: "transparent transparent" }} className="scrollbar-visible overflow-y-scroll overflow-x-hidden rounded-xl bg-[#F1F6F3] pr-2 [&::-webkit-scrollbar-thumb]:bg-transparent [&::-webkit-scrollbar-track]:bg-transparent">
                  <table className="w-full table-fixed border-collapse text-[13.5px]">
                    <ColGroup />
                    <thead>
                      <tr className="text-left">
                        <th scope="col" className={cn(TH, "pl-4")}>{t("support.tickets.col.serial", "S.No")}</th>
                        <th scope="col" className={TH}>{t("support.tickets.col.id", "Ticket ID")}</th>
                        <th scope="col" className={TH}>{t("support.tickets.col.subject", "Subject")}</th>
                        <th scope="col" className={TH}>{t("support.tickets.tenant", "Tenant")}</th>
                        <th scope="col" className={TH}>{t("support.tickets.status", "Status")}</th>
                        <th scope="col" className={TH}>{t("support.tickets.priority", "Priority")}</th>
                        <th scope="col" className={TH}>{t("support.tickets.col.updated", "Updated")}</th>
                        <th scope="col" className={cn(TH, "px-3 text-center")}>{t("support.tickets.col.action", "Action")}</th>
                      </tr>
                    </thead>
                  </table>
                </div>
                <div ref={listRef} style={{ height: listHeight }} className="scrollbar-visible overflow-x-hidden overflow-y-scroll overscroll-contain pr-2">
                  <table className="w-full table-fixed border-collapse text-[13.5px]">
                    <ColGroup />
                    <tbody>
                      {filtered.map((x, i) => (
                        <tr key={x.id} className="border-b border-[#EDF3EF] text-ink transition-colors last:border-b-0 hover:bg-[#F4FAF7]">
                          <td className="whitespace-nowrap py-3.5 pl-4 pr-3 font-medium text-ink-muted">{i + 1}</td>
                          <td className="whitespace-nowrap px-3 py-3.5">
                            <span className="rounded-lg bg-[#DFF4E8] px-2.5 py-1 text-[12.5px] font-bold text-[#1B7A47]">#{x.id}</span>
                          </td>
                          <td className="px-3 py-3.5"><span className="block truncate" title={x.subject}>{x.subject}</span></td>
                          <td className="px-3 py-3.5"><span className="block truncate" title={x.tenant}>{x.tenant}</span></td>
                          <td className="px-3 py-3.5"><StatusPill status={x.status} /></td>
                          <td className="px-3 py-3.5"><PriorityPill priority={x.priority} /></td>
                          <td className="whitespace-nowrap px-3 py-3.5 text-ink-muted">{x.updated}</td>
                          <td className="px-3 py-2.5 text-center">
                            {/* Same button as View on Manage Tenants: the eye stays closed until the pointer or keyboard focus reaches it. */}
                            <button
                              type="button"
                              onClick={() => setViewId(x.id)}
                              aria-label={`${t("support.tickets.view", "View")} ${x.id}`}
                              className="group inline-flex h-10 items-center gap-2 rounded-xl border border-accent-violet-500/25 bg-white/60 px-4 text-[13.5px] font-semibold text-[#345746] transition-all duration-200 hover:-translate-y-px hover:border-accent-violet-500 focus-visible:-translate-y-px"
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
                  {filtered.length === 0 && <p className="px-4 py-12 text-center text-[14px] font-semibold text-ink">{t("support.tickets.empty", "No tickets match these filters.")}</p>}
                </div>
              </div>
            </section>

          </div>
        </div>
      </div>

      <TicketDrawer ticket={viewing} onClose={() => setViewId(null)} onStatus={(next) => viewing && setStatusOf(viewing.id, next)} onReopen={() => viewing && reopen(viewing.id)} onChat={(text) => viewing && sendChat(viewing.id, text)} onRemark={(text) => viewing && addRemark(viewing.id, text)} />
    </div>
  );
}
