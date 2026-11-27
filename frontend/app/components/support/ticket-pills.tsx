import { CircleCheck, Clock } from "lucide-react";
import { cn } from "@/app/common/lib/utils";
import { PRIORITY_LABEL, STATUS_LABEL, type TicketPriority, type TicketSla, type TicketStatus } from "@/app/mockup-data/support-tickets";

/** Fill and text per status and priority. The dot colour follows the text. */
export const STATUS_TONE: Record<TicketStatus, string> = {
  open: "bg-[#FBE1E1] text-[#B42318]",
  "in-progress": "bg-[#E1ECFD] text-[#2F6FD6]",
  resolved: "bg-[#DFF4E8] text-[#1B7A47]",
};

export const PRIORITY_TONE: Record<TicketPriority, string> = {
  high: "bg-[#FBE1E1] text-[#B42318]",
  medium: "bg-[#FDF1D6] text-[#9A5B00]",
  low: "bg-[#E1ECFD] text-[#2F6FD6]",
};

const PILL = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-[12.5px] font-semibold";

function Dot() {
  return <span className="h-2 w-2 shrink-0 rounded-full bg-current" aria-hidden="true" />;
}

export function StatusPill({ status }: { status: TicketStatus }) {
  return (
    <span className={cn(PILL, STATUS_TONE[status])}>
      <Dot />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function PriorityPill({ priority }: { priority: TicketPriority }) {
  return (
    <span className={cn(PILL, PRIORITY_TONE[priority])}>
      <Dot />
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

/** Time left on the SLA: a clock and hours, or a tick once it is met. Shown on the SLA Watch tab. */
export function SlaCell({ sla }: { sla: TicketSla }) {
  if (sla.state === "met") return <CircleCheck size={18} className="text-[#1E9E5A]" aria-label="SLA met" />;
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
