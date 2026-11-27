"use client";

import { useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, Calendar, ChartColumn, ChevronLeft, ChevronRight, CircleCheck, Clock, FolderOpen, Headset, ListChecks, Pause, Plus, Search, Ticket, UserRound } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { DateRangePicker } from "@/app/components/founder/date-range-picker";
import { FilterSelect } from "@/app/components/founder/ui";
import { Sparkline } from "@/app/components/founder/ue-charts";
import { TopBar } from "@/app/components/layout/top-bar";
import { CreateTicketModal, type NewTicket } from "@/app/components/support/create-ticket-modal";
import { TicketDetail } from "@/app/components/support/ticket-detail";
import { Initials, PriorityPill, SlaCell, StatusPill } from "@/app/components/support/ticket-pills";
import {
  CURRENT_USER, KPI_TRENDS, PRIORITIES, PRIORITY_LABEL, STATUSES, STATUS_LABEL, SUPPORT_TICKETS,
  type SupportTicket, type TicketPriority, type TicketStatus,
} from "@/app/mockup-data/support-tickets";

const PAGE_SIZE = 8;

type TabId = "all" | "mine" | "sla" | "escalations" | "reports";

const KPI_TONES = {
  green: { tile: "bg-[#DFF4E8] text-[#1E9E5A]", glow: "from-[#E3F6EC] to-white", line: "#1E9E5A" },
  blue: { tile: "bg-[#E2EDFD] text-[#4A83E8]", glow: "from-[#E6F0FD] to-white", line: "#4A9BF5" },
  orange: { tile: "bg-[#FDEBDD] text-[#F27B2B]", glow: "from-[#FDEFE2] to-white", line: "#F7B731" },
  violet: { tile: "bg-[#EFE6FD] text-[#8B5CF6]", glow: "from-[#F1EAFD] to-white", line: "#A56EEF" },
} as const;

function Kpi({ tone, icon, label, value, spark }: { tone: keyof typeof KPI_TONES; icon: ReactNode; label: string; value: number; spark: readonly number[] }) {
  const s = KPI_TONES[tone];
  return (
    <div className={cn("flex min-w-[180px] flex-1 basis-[180px] flex-col overflow-hidden rounded-[22px] bg-gradient-to-br shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]", s.glow)}>
      <div className="flex items-center gap-3.5 px-5 pt-5">
        <span className={cn("flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl shadow-[0_6px_16px_rgba(0,0,0,0.06)]", s.tile)}>{icon}</span>
        <div className="min-w-0">
          <p className="truncate text-[14px] text-ink-muted">{label}</p>
          <p className="font-display text-[28px] font-bold leading-tight tracking-[-0.02em] text-ink">{value}</p>
        </div>
      </div>
      <div className="mt-1">
        <Sparkline values={spark} color={s.line} label={`${label} trend`} />
      </div>
    </div>
  );
}

const TH = "px-3 py-3.5 text-[13.5px] font-bold text-ink";

/** Operations > Support Tickets. Sample data only (app/mockup-data/support-tickets.ts): nothing is saved to a server,
 *  and the date range does not change the list yet. */
export default function SupportTicketsPage() {
  const t = useT();
  const [tickets, setTickets] = useState<SupportTicket[]>(SUPPORT_TICKETS);
  const [tab, setTab] = useState<TabId>("all");
  const [query, setQuery] = useState("");
  const [tenant, setTenant] = useState("all");
  const [priority, setPriority] = useState("all");
  const [status, setStatus] = useState("all");
  const [range, setRange] = useState("Last 30 Days");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(SUPPORT_TICKETS[0].id);
  const [createOpen, setCreateOpen] = useState(false);

  const tenants = useMemo(() => [...new Set(tickets.map((x) => x.tenant))].sort(), [tickets]);
  const count = (s: TicketStatus) => tickets.filter((x) => x.status === s).length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = tickets.filter((x) => {
      if (tab === "mine" && x.assignee !== CURRENT_USER) return false;
      if (tab === "sla" && x.sla.state !== "due") return false;
      if (tab === "escalations" && !(x.priority === "high" && x.status !== "resolved")) return false;
      if (tenant !== "all" && x.tenant !== tenant) return false;
      if (priority !== "all" && x.priority !== priority) return false;
      if (status !== "all" && x.status !== status) return false;
      return !q || [x.id, x.subject, x.tenant, x.reportedBy].some((v) => v.toLowerCase().includes(q));
    });
    // The SLA monitor puts the ticket closest to breach first.
    return tab === "sla" ? [...rows].sort((a, b) => (a.sla.state === "due" && b.sla.state === "due" ? a.sla.hours - b.sla.hours : 0)) : rows;
  }, [tickets, tab, query, tenant, priority, status]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const selected = tickets.find((x) => x.id === selectedId) ?? null;

  const update = (id: string, patch: Partial<SupportTicket>, event?: string) =>
    setTickets((all) =>
      all.map((x) => (x.id === id ? { ...x, ...patch, updated: "Just now", activity: event ? [...x.activity, { text: event, time: "Just now" }] : x.activity } : x)),
    );

  /** A resolved ticket has met its SLA, an on-hold one pauses it, and a reopened one starts a fresh timer. */
  const setStatusOf = (id: string, next: TicketStatus) => {
    const ticket = tickets.find((x) => x.id === id);
    if (!ticket) return;
    const sla: SupportTicket["sla"] =
      next === "resolved" ? { state: "met" } : next === "on-hold" ? { state: "paused" } : ticket.sla.state === "due" ? ticket.sla : { state: "due", hours: ticket.priority === "high" ? 2 : ticket.priority === "medium" ? 6 : 12 };
    update(id, { status: next, sla }, `Status set to ${STATUS_LABEL[next]}`);
  };

  const create = (n: NewTicket) => {
    const num = Math.max(...tickets.map((x) => Number(x.id.slice(3)))) + 1;
    const now = new Date().toLocaleString("en-IN", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
    const ticket: SupportTicket = {
      id: `HH-${num}`,
      subject: n.subject,
      tenant: n.tenant,
      category: n.category,
      priority: n.priority,
      status: "open",
      sla: { state: "due", hours: n.priority === "high" ? 2 : n.priority === "medium" ? 6 : 12 },
      assignee: CURRENT_USER,
      updated: "Just now",
      created: now,
      reportedBy: "Raised by Super Admin",
      description: n.description,
      comments: [],
      activity: [{ text: "Ticket created by Super Admin", time: now }, { text: `Assigned to ${CURRENT_USER}`, time: now }],
    };
    setTickets((all) => [ticket, ...all]);
    setTab("all");
    setQuery("");
    setTenant("all");
    setPriority("all");
    setStatus("all");
    setPage(1);
    setSelectedId(ticket.id);
    setCreateOpen(false);
  };

  const tabs: { id: TabId; label: string; icon: typeof ListChecks }[] = [
    { id: "all", label: t("support.tickets.tab.all", "All Tickets"), icon: ListChecks },
    { id: "mine", label: t("support.tickets.tab.mine", "My Assignments"), icon: UserRound },
    { id: "sla", label: t("support.tickets.tab.sla", "SLA Monitor"), icon: Clock },
    { id: "escalations", label: t("support.tickets.tab.escalations", "Escalations"), icon: AlertTriangle },
    { id: "reports", label: t("support.tickets.tab.reports", "Reports"), icon: ChartColumn },
  ];

  const resetPage = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };
  const filtersOn = tab !== "reports";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("support.tickets.title", "Support Tickets")}
        subtitle={t("support.tickets.subtitle", "Manage, assign and resolve support requests across all tenants.")}
        icon={<Headset size={22} strokeWidth={2} />}
        actions={
          <button type="button" onClick={() => setCreateOpen(true)} className="flex h-11 items-center gap-2 rounded-xl bg-[#1E9E5A] px-5 text-[14px] font-semibold text-white shadow-[0_8px_18px_rgba(30,158,90,0.28)] transition-all duration-200 hover:-translate-y-px">
            <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
            {t("support.tickets.create", "Create Ticket")}
          </button>
        }
      />
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-4">
        <div className="flex flex-col gap-4">
          {/* Headline numbers */}
          <div className="flex flex-wrap gap-4">
            <Kpi tone="green" icon={<Ticket size={25} strokeWidth={1.9} />} label={t("support.tickets.kpi.total", "Total Tickets")} value={tickets.length} spark={KPI_TRENDS.total} />
            <Kpi tone="blue" icon={<FolderOpen size={25} strokeWidth={1.9} />} label={t("support.tickets.kpi.open", "Open")} value={count("open")} spark={KPI_TRENDS.open} />
            <Kpi tone="orange" icon={<Clock size={25} strokeWidth={1.9} />} label={t("support.tickets.kpi.inProgress", "In Progress")} value={count("in-progress")} spark={KPI_TRENDS.inProgress} />
            <Kpi tone="violet" icon={<Pause size={25} strokeWidth={1.9} />} label={t("support.tickets.kpi.onHold", "On Hold")} value={count("on-hold")} spark={KPI_TRENDS.onHold} />
            <Kpi tone="green" icon={<CircleCheck size={25} strokeWidth={1.9} />} label={t("support.tickets.kpi.resolved", "Resolved (30 Days)")} value={count("resolved")} spark={KPI_TRENDS.resolved} />
          </div>

          <div className={cn("grid items-start gap-4", selected && filtersOn && "xl:grid-cols-[minmax(0,1fr)_400px]")}>
            {/* List */}
            <section aria-label={t("support.tickets.list", "Tickets")} className="min-w-0 rounded-[22px] bg-white/90 shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]">
              <div role="tablist" aria-label={t("support.tickets.views", "Ticket views")} className="scrollbar-thin flex gap-1 overflow-x-auto border-b border-ink/10 px-3">
                {tabs.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    onClick={() => {
                      setTab(id);
                      setPage(1);
                    }}
                    className={cn("-mb-px flex items-center gap-2 whitespace-nowrap border-b-[3px] px-4 py-4 text-[14px] font-semibold transition-colors", tab === id ? "border-[#1E9E5A] text-[#1B7A47]" : "border-transparent text-ink-muted hover:text-ink")}
                  >
                    <Icon size={17} aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>

              {tab === "reports" ? (
                <Reports tickets={tickets} />
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-3 px-5 py-4">
                    <label className="flex h-11 min-w-[220px] flex-1 items-center gap-2.5 rounded-xl border border-ink/10 bg-white px-3.5 text-ink-muted transition-shadow focus-within:border-[#1E9E5A] focus-within:shadow-[0_0_0_4px_rgba(30,158,90,0.12)]">
                      <Search size={16} aria-hidden="true" className="shrink-0" />
                      <input
                        type="search"
                        value={query}
                        onChange={(e) => resetPage(setQuery)(e.target.value)}
                        aria-label={t("support.tickets.search", "Search tickets")}
                        placeholder={t("support.tickets.searchPlaceholder", "Search by Ticket ID, Subject, Tenant or User...")}
                        className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-muted"
                      />
                    </label>
                    <FilterSelect
                      label={t("support.tickets.tenant", "Tenant")}
                      value={tenant}
                      onChange={resetPage(setTenant)}
                      options={[{ value: "all", label: "Tenant: All" }, ...tenants.map((x) => ({ value: x, label: x }))]}
                      fixedWidth="w-[170px]"
                    />
                    <FilterSelect
                      label={t("support.tickets.priority", "Priority")}
                      value={priority}
                      onChange={resetPage(setPriority)}
                      options={[{ value: "all", label: "Priority: All" }, ...PRIORITIES.map((p: TicketPriority) => ({ value: p, label: PRIORITY_LABEL[p] }))]}
                      fixedWidth="w-[160px]"
                    />
                    <FilterSelect
                      label={t("support.tickets.status", "Status")}
                      value={status}
                      onChange={resetPage(setStatus)}
                      options={[{ value: "all", label: "Status: All" }, ...STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))]}
                      fixedWidth="w-[160px]"
                    />
                    <DateRangePicker label={t("support.tickets.range", "Date range")} value={range} onChange={setRange} defaultValue="Last 30 Days" icon={<Calendar size={16} className="text-[#1E9E5A]" aria-hidden="true" />} className="!h-11 !min-w-[190px]" clearClassName="h-11 w-11" />
                  </div>

                  <div className="overflow-x-auto px-3">
                    <table className="w-full min-w-[860px] border-collapse text-[13.5px]">
                      <thead>
                        <tr className="bg-[#F1F6F3] text-left">
                          <th scope="col" className={cn(TH, "rounded-l-xl pl-4")}>{t("support.tickets.col.id", "Ticket ID")}</th>
                          <th scope="col" className={TH}>{t("support.tickets.col.subject", "Subject")}</th>
                          <th scope="col" className={TH}>{t("support.tickets.tenant", "Tenant")}</th>
                          <th scope="col" className={TH}>{t("support.tickets.category", "Category")}</th>
                          <th scope="col" className={TH}>{t("support.tickets.priority", "Priority")}</th>
                          <th scope="col" className={TH}>{t("support.tickets.status", "Status")}</th>
                          <th scope="col" className={cn(TH, "text-center")}>SLA</th>
                          <th scope="col" className={TH}>{t("support.tickets.assignedTo", "Assigned To")}</th>
                          <th scope="col" className={cn(TH, "rounded-r-xl pr-4")}>{t("support.tickets.col.updated", "Updated")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visible.map((x) => {
                          const active = x.id === selectedId;
                          return (
                            <tr
                              key={x.id}
                              onClick={() => setSelectedId(x.id)}
                              className={cn("cursor-pointer border-b border-[#EDF3EF] text-ink transition-colors last:border-b-0", active ? "bg-[#E8F6EE]" : "hover:bg-[#F4FAF7]")}
                            >
                              <td className="whitespace-nowrap py-3 pl-4 pr-3">
                                <button type="button" onClick={() => setSelectedId(x.id)} aria-pressed={active} aria-label={`${t("support.tickets.open", "Open ticket")} ${x.id}`} className="rounded-full bg-[#DFF4E8] px-2.5 py-1 text-[12.5px] font-bold text-[#1B7A47] outline-none focus-visible:ring-2 focus-visible:ring-[#1E9E5A]">
                                  {x.id}
                                </button>
                              </td>
                              <td className="max-w-[240px] px-3 py-3 font-medium"><span className="block truncate" title={x.subject}>{x.subject}</span></td>
                              <td className="whitespace-nowrap px-3 py-3">{x.tenant}</td>
                              <td className="whitespace-nowrap px-3 py-3">{x.category}</td>
                              <td className="px-3 py-3"><PriorityPill priority={x.priority} /></td>
                              <td className="px-3 py-3"><StatusPill status={x.status} /></td>
                              <td className="px-3 py-3 text-center"><SlaCell sla={x.sla} /></td>
                              <td className="px-3 py-3"><span title={x.assignee} className="inline-flex"><Initials name={x.assignee} /></span></td>
                              <td className="whitespace-nowrap py-3 pl-3 pr-4 text-ink-muted">{x.updated}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {visible.length === 0 && <p className="px-4 py-12 text-center text-[14px] font-semibold text-ink">{t("support.tickets.empty", "No tickets match these filters.")}</p>}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/10 px-5 py-4">
                    <p aria-live="polite" className="text-[13px] text-ink-muted">
                      {filtered.length === 0 ? "Showing 0 tickets" : `Showing ${(current - 1) * PAGE_SIZE + 1}-${Math.min(current * PAGE_SIZE, filtered.length)} of ${filtered.length} tickets`}
                    </p>
                    {pages > 1 && (
                      <nav aria-label={t("support.tickets.pages", "Pages")} className="flex items-center gap-1.5">
                        <button type="button" onClick={() => setPage(current - 1)} disabled={current === 1} aria-label={t("support.tickets.prev", "Previous page")} className="flex h-9 w-9 items-center justify-center rounded-lg border border-ink/10 bg-white text-ink transition-colors hover:border-[#1E9E5A]/50 disabled:opacity-40">
                          <ChevronLeft size={16} />
                        </button>
                        {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                          <button key={n} type="button" onClick={() => setPage(n)} aria-current={n === current ? "page" : undefined} className={cn("h-9 min-w-9 rounded-lg border px-2 text-[13.5px] font-semibold transition-colors", n === current ? "border-[#1E9E5A] bg-[#1E9E5A] text-white" : "border-ink/10 bg-white text-ink hover:border-[#1E9E5A]/50")}>
                            {n}
                          </button>
                        ))}
                        <button type="button" onClick={() => setPage(current + 1)} disabled={current === pages} aria-label={t("support.tickets.next", "Next page")} className="flex h-9 w-9 items-center justify-center rounded-lg border border-ink/10 bg-white text-ink transition-colors hover:border-[#1E9E5A]/50 disabled:opacity-40">
                          <ChevronRight size={16} />
                        </button>
                      </nav>
                    )}
                  </div>
                </>
              )}
            </section>

            {/* Selected ticket */}
            {selected && filtersOn && (
              <div className="xl:sticky xl:top-0">
                <TicketDetail
                  key={selected.id}
                  ticket={selected}
                  related={tickets.filter((x) => x.tenant === selected.tenant && x.id !== selected.id)}
                  onClose={() => setSelectedId(null)}
                  onStatus={(s) => setStatusOf(selected.id, s)}
                  onPriority={(p) => update(selected.id, { priority: p }, `Priority set to ${PRIORITY_LABEL[p]}`)}
                  onComment={(text) => {
                    const time = new Date().toLocaleString("en-IN", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
                    update(selected.id, { comments: [...selected.comments, { author: CURRENT_USER, text, time }] }, "Comment added");
                  }}
                  onSelect={setSelectedId}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <CreateTicketModal open={createOpen} tenants={tenants} onClose={() => setCreateOpen(false)} onCreate={create} />
    </div>
  );
}

/** Counts worked out from the tickets on screen. */
function Reports({ tickets }: { tickets: SupportTicket[] }) {
  const t = useT();
  const groups: { title: string; rows: { label: string; value: number; color: string }[] }[] = [
    { title: t("support.tickets.report.byStatus", "By status"), rows: STATUSES.map((s, i) => ({ label: STATUS_LABEL[s], value: tickets.filter((x) => x.status === s).length, color: ["#E5484D", "#4A9BF5", "#A56EEF", "#1E9E5A"][i] })) },
    { title: t("support.tickets.report.byPriority", "By priority"), rows: PRIORITIES.map((p, i) => ({ label: PRIORITY_LABEL[p], value: tickets.filter((x) => x.priority === p).length, color: ["#E5484D", "#F7B731", "#4A9BF5"][i] })) },
    { title: t("support.tickets.report.byCategory", "By category"), rows: [...new Set(tickets.map((x) => x.category))].sort().map((c) => ({ label: c, value: tickets.filter((x) => x.category === c).length, color: "#1E9E5A" })) },
  ];
  const peak = Math.max(1, ...groups.flatMap((g) => g.rows.map((r) => r.value)));
  return (
    <div className="grid gap-6 p-5 lg:grid-cols-3">
      {groups.map((g) => (
        <div key={g.title}>
          <h3 className="mb-3 text-[15px] font-bold text-ink">{g.title}</h3>
          <ul className="flex flex-col gap-3">
            {g.rows.map((r) => (
              <li key={r.label}>
                <div className="flex items-baseline justify-between gap-3 text-[13px] text-ink">
                  <span className="truncate">{r.label}</span>
                  <span className="font-semibold">{r.value}</span>
                </div>
                <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-[#E6EAEA]" role="progressbar" aria-label={`${g.title}: ${r.label}`} aria-valuenow={r.value} aria-valuemin={0} aria-valuemax={peak}>
                  <div className="h-full rounded-full" style={{ width: `${(r.value / peak) * 100}%`, background: r.color }} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
