import { Bot, Bug, CreditCard, Lightbulb, Tag, type LucideIcon } from "lucide-react";
import { cn } from "@/app/common/lib/utils";
import { PRIORITY_LABEL, STATUS_LABEL, categoryKey, categoryLabel, type TicketPriority, type TicketStatus } from "@/app/components/support/ticket-api";

/** Fill and text per status and priority. The dot colour follows the text. */
export const STATUS_TONE: Record<TicketStatus, string> = {
  open: "bg-[#FBE1E1] text-[#B42318]",
  "in-progress": "bg-[#E1ECFD] text-[#2F6FD6]",
  "waiting-on-client": "bg-[#FDF1D6] text-[#9A5B00]",
  resolved: "bg-[#DFF4E8] text-[#1B7A47]",
  closed: "bg-[#ECEEF1] text-[#5B6470]",
};

export const PRIORITY_TONE: Record<TicketPriority, string> = {
  urgent: "bg-[#B42318] text-white",
  high: "bg-[#FBE1E1] text-[#B42318]",
  medium: "bg-[#FDF1D6] text-[#9A5B00]",
  low: "bg-[#E1ECFD] text-[#2F6FD6]",
};

/** Colour and icon per category, the same as the tenant admin app: bug pink, billing teal, feature request violet, agent quality orange, general grey. */
export const CATEGORY_STYLE: Record<string, { tone: string; icon: LucideIcon }> = {
  bug: { tone: "bg-[#FCE4EC] text-[#BE185D]", icon: Bug },
  billing: { tone: "bg-[#D5F2EE] text-[#0F766E]", icon: CreditCard },
  "feature-request": { tone: "bg-[#EBDDFB] text-[#7C3AED]", icon: Lightbulb },
  "agent-quality": { tone: "bg-[#FFE6CC] text-[#C2570C]", icon: Bot },
  general: { tone: "bg-[#E5E9F0] text-[#475569]", icon: Tag },
};

/** The API returns plain text, so a word this screen does not know yet is shown as it is, in a neutral colour. */
const NEUTRAL_TONE = "bg-[#ECEEF1] text-[#5B6470]";

const PILL = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-[12.5px] max-sm:text-[14px] font-semibold";

function Dot() {
  return <span className="h-2 w-2 shrink-0 rounded-full bg-current" aria-hidden="true" />;
}

export function StatusPill({ status }: { status: TicketStatus }) {
  return (
    <span className={cn(PILL, STATUS_TONE[status] ?? NEUTRAL_TONE)}>
      <Dot />
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

export function PriorityPill({ priority }: { priority: TicketPriority }) {
  return (
    <span className={cn(PILL, PRIORITY_TONE[priority] ?? NEUTRAL_TONE)}>
      <Dot />
      {PRIORITY_LABEL[priority] ?? priority}
    </span>
  );
}

/** The category chip of a ticket: the icon of its category, then its name. */
export function CategoryPill({ category }: { category: string }) {
  const style = CATEGORY_STYLE[categoryKey(category)];
  const Icon = style?.icon ?? Tag;
  return (
    <span className={cn(PILL, "max-w-full", style?.tone ?? NEUTRAL_TONE)} title={categoryLabel(category)}>
      <Icon size={14} className="shrink-0" aria-hidden="true" />
      <span className="truncate">{categoryLabel(category)}</span>
    </span>
  );
}

const AVATAR_TONE =["bg-[#DCE7F7] text-[#2F5FA8]", "bg-[#D6F0E0] text-[#1B7A47]", "bg-[#FDE3C8] text-[#B25A0A]", "bg-[#EBDDFB] text-[#6B3FC2]"];

/** Round initials for a person. The colour comes from the name, so it stays the same every time. */
export function Initials({ name, size = 30 }: { name: string; size?: number }) {
  const letters = name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const tone = AVATAR_TONE[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_TONE.length];
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-full text-[11px] max-sm:text-[13px] font-bold", tone)} style={{ width: size, height: size }} aria-hidden="true">
      {letters}
    </span>
  );
}
