import { CircleCheck, Clock, Flag, Ticket } from "lucide-react";
import { cn } from "@/app/common/lib/utils";
import { PRIORITY_LABEL, PRIORITIES, type SupportTicket, type TicketPriority } from "@/app/mockup-data/support-tickets";

/** The four headline cards of Support Tickets. Each has its own layout, and all numbers are worked out from the tickets.
 *  They are kept short so the list below shows five tickets at once. */

const CARD = "relative flex h-[96px] min-w-[220px] flex-1 basis-[220px] items-center overflow-hidden rounded-[22px] shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]";
const PRIORITY_BAR: Record<TicketPriority, string> = { high: "#E5484D", medium: "#E0A100", low: "#4A83E8" };
const percent = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 100));

/** Total: the number on the left with an accent stripe, and the split by status on the right. */
export function TotalCard({ tickets }: { tickets: SupportTicket[] }) {
  const split = [
    { label: "Open", n: tickets.filter((x) => x.status === "open").length, color: "#4A83E8" },
    { label: "In Progress", n: tickets.filter((x) => x.status === "in-progress").length, color: "#F27B2B" },
    { label: "Resolved", n: tickets.filter((x) => x.status === "resolved").length, color: "#1E9E5A" },
  ];
  return (
    <div className={cn(CARD, "gap-4 border-l-[5px] border-[#1E9E5A] bg-white/90 pl-4 pr-4")}>
      <span className="flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-xl bg-[#DFF4E8] text-[#1E9E5A]">
        <Ticket size={24} strokeWidth={1.9} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-[14px] font-medium text-ink">Total Tickets</p>
        <p className="font-display text-[30px] font-bold leading-tight tracking-[-0.02em] text-ink">{tickets.length}</p>
      </div>
      <ul className="ml-auto flex shrink-0 flex-col gap-1 border-l border-ink/10 pl-4 text-[12.5px]" aria-label="Tickets by status">
        {split.map((x) => (
          <li key={x.label} className="flex items-center gap-2 text-ink-muted">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: x.color }} aria-hidden="true" />
            <span className="min-w-[68px]">{x.label}</span>
            <span className="font-bold text-ink">{x.n}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Priority: every ticket counted by priority, as three tiles. */
export function PriorityCard({ tickets }: { tickets: SupportTicket[] }) {
  return (
    <div className={cn(CARD, "flex-col items-stretch justify-center gap-1.5 bg-gradient-to-br from-[#E6F0FD] to-white px-4")}>
      <div className="flex items-center gap-2">
        <Flag size={16} strokeWidth={2} className="text-[#4A83E8]" aria-hidden="true" />
        <p className="truncate text-[14px] font-medium text-ink">Priority</p>
      </div>
      <ul className="grid grid-cols-3 gap-2" aria-label="Tickets by priority">
        {PRIORITIES.map((p) => (
          <li key={p} className="flex items-center gap-2 rounded-xl bg-white/80 px-2.5 py-1.5 shadow-[inset_0_0_0_1px_rgba(19,43,32,0.06)]">
            <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: PRIORITY_BAR[p] }} aria-hidden="true" />
            <span className="min-w-0">
              <span className="block font-display text-[22px] font-bold leading-none text-ink">{tickets.filter((x) => x.priority === p).length}</span>
              <span className="block truncate text-[11.5px] text-ink-muted">{PRIORITY_LABEL[p]}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** In Progress: the number, and a bar split by priority with the count inside each part, so the urgent ones stand out. */
export function InProgressCard({ tickets }: { tickets: SupportTicket[] }) {
  const rows = tickets.filter((x) => x.status === "in-progress");
  const byPriority = PRIORITIES.map((p) => ({ p, n: rows.filter((x) => x.priority === p).length })).filter((x) => x.n > 0);
  return (
    <div className={cn(CARD, "flex-col items-stretch justify-center gap-1 bg-gradient-to-br from-[#FDEFE2] to-white px-4")}>
      <div className="flex items-center gap-2">
        <Clock size={17} strokeWidth={2} className="text-[#F27B2B]" aria-hidden="true" />
        <p className="truncate text-[14px] font-medium text-ink">In Progress</p>
      </div>
      <div className="flex items-center gap-4">
        <p className="font-display text-[28px] font-bold leading-tight tracking-[-0.02em] text-ink">{rows.length}</p>
        <div className="flex h-[22px] flex-1 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={byPriority.map(({ p, n }) => `${n} ${PRIORITY_LABEL[p]}`).join(", ") || "None"}>
          {byPriority.map(({ p, n }) => (
            <span key={p} title={`${PRIORITY_LABEL[p]}: ${n}`} className="flex items-center justify-center text-[11px] font-bold text-white" style={{ flexGrow: n, background: PRIORITY_BAR[p] }}>
              {n}
            </span>
          ))}
        </div>
      </div>
      <p className="text-[11.5px] text-ink-muted">By priority: {byPriority.map(({ p }) => PRIORITY_LABEL[p]).join(" · ") || "none"}</p>
    </div>
  );
}

/** Resolved: a solid green card with the resolution rate and a small bar chart. */
export function ResolvedCard({ tickets, trend }: { tickets: SupportTicket[]; trend: readonly number[] }) {
  const resolved = tickets.filter((x) => x.status === "resolved").length;
  const rate = percent(resolved, tickets.length);
  const bars = trend.slice(-8);
  const peak = Math.max(...bars, 1);
  return (
    <div className={cn(CARD, "gap-3 bg-gradient-to-br from-[#1E9E5A] to-[#127A43] px-4 text-white")}>
      <div className="min-w-0">
        <p className="flex items-center gap-2 truncate text-[14px] font-medium text-white/90">
          <CircleCheck size={16} aria-hidden="true" />
          Resolved
        </p>
        <p className="font-display text-[28px] font-bold leading-tight tracking-[-0.02em]">{resolved}</p>
      </div>
      <div className="ml-2 flex min-w-[90px] flex-1 flex-col items-end gap-1.5">
        <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[12px] font-bold">{rate}% resolved</span>
        <div className="flex h-[26px] w-full items-end gap-1" role="img" aria-label="Resolved tickets, recent trend">
          {bars.map((v, i) => (
            <span key={i} className={cn("flex-1 rounded-sm", i === bars.length - 1 ? "bg-white" : "bg-white/40")} style={{ height: `${Math.max(14, (v / peak) * 100)}%` }} />
          ))}
        </div>
      </div>
    </div>
  );
}
