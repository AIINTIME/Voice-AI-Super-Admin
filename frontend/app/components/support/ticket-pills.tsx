import { ArrowDown, ArrowUp, CircleCheck, Clock, Equal, Minus } from "lucide-react";
import { cn } from "@/app/common/lib/utils";
import { PRIORITY_LABEL, STATUS_LABEL, type TicketPriority, type TicketSla, type TicketStatus } from "@/app/mockup-data/support-tickets";

/** Fill, border and text per status and priority. Also used to colour the dropdowns in the detail panel. */
export const STATUS_TONE: Record<TicketStatus, string> = {
  open: "border-[#F0A3A3] bg-[#FBE1E1] text-[#B42318]",
  "in-progress": "border-[#9CC2F5] bg-[#E1ECFD] text-[#2F6FD6]",
  "on-hold": "border-[#CDB5F5] bg-[#EFE6FD] text-[#7B4BD6]",
  resolved: "border-[#7FD1A3] bg-[#DFF4E8] text-[#1B7A47]",
};

export const PRIORITY_TONE: Record<TicketPriority, string> = {
  high: "border-[#F0A3A3] bg-[#FBE1E1] text-[#B42318]",
  medium: "border-[#F2C46D] bg-[#FDF1D6] text-[#9A5B00]",
  low: "border-[#9CC2F5] bg-[#E1ECFD] text-[#2F6FD6]",
};

const PILL = "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-[12px] font-semibold";

export function StatusPill({ status }: { status: TicketStatus }) {
  return <span className={cn(PILL, STATUS_TONE[status])}>{STATUS_LABEL[status]}</span>;
}

export function PriorityPill({ priority }: { priority: TicketPriority }) {
  const Icon = priority === "high" ? ArrowUp : priority === "low" ? ArrowDown : Equal;
  return (
    <span className={cn(PILL, PRIORITY_TONE[priority])}>
      <Icon size={12} strokeWidth={2.6} aria-hidden="true" />
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

/** Time left on the SLA in the list: a clock and hours, a tick when met, a dash when paused. */
export function SlaCell({ sla }: { sla: TicketSla }) {
  if (sla.state === "met") return <CircleCheck size={18} className="text-[#1E9E5A]" aria-label="SLA met" />;
  if (sla.state === "paused") return <Minus size={16} className="text-ink-muted" aria-label="SLA paused" />;
  const tone = sla.hours <= 2 ? "text-[#B42318]" : sla.hours <= 4 ? "text-[#C26A12]" : "text-ink-muted";
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[13px] font-semibold", tone)}>
      <Clock size={15} aria-hidden="true" />
      {sla.hours}h
    </span>
  );
}

const AVATAR_TONE = ["bg-[#DCE7F7] text-[#2F5FA8]", "bg-[#D6F0E0] text-[#1B7A47]", "bg-[#FDE3C8] text-[#B25A0A]", "bg-[#EBDDFB] text-[#6B3FC2]"];

/** Round initials for a person. The colour comes from the name, so it stays the same every time. */
export function Initials({ name, size = 30 }: { name: string; size?: number }) {
  const letters = name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const tone = AVATAR_TONE[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_TONE.length];
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-full text-[11px] font-bold", tone)} style={{ width: size, height: size }} aria-hidden="true">
      {letters}
    </span>
  );
}
