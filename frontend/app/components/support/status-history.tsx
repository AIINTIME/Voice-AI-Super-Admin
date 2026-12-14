"use client";

import { CircleDot, Hourglass, LoaderCircle, Lock, RotateCcw, Ticket, CircleCheck, type LucideIcon } from "lucide-react";
import { cn } from "@/app/common/lib/utils";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { STATUS_LABEL, formatGap, formatWhen, type StatusStep, type TicketStatus } from "@/app/components/support/ticket-api";

/** Icon and colours of one step. The colours follow the status chips on this page. */
const STEP_STYLE: Record<string, { icon: LucideIcon; tone: string }> = {
  opened: { icon: Ticket, tone: "bg-[#FBE1E1] text-[#B42318]" },
  "in-progress": { icon: LoaderCircle, tone: "bg-[#E1ECFD] text-[#2F6FD6]" },
  "waiting-on-client": { icon: Hourglass, tone: "bg-[#FDF1D6] text-[#9A5B00]" },
  resolved: { icon: CircleCheck, tone: "bg-[#DFF4E8] text-[#1B7A47]" },
  closed: { icon: Lock, tone: "bg-[#ECEEF1] text-[#5B6470]" },
  reopened: { icon: RotateCcw, tone: "bg-[#EBDDFB] text-[#6B3FC2]" },
  other: { icon: CircleDot, tone: "bg-[#ECEEF1] text-[#5B6470]" },
};

const label = (s: string | null) => (s ? (STATUS_LABEL[s as TicketStatus] ?? s) : "");

/** Which kind of step this is. The first step is the ticket being raised. Going back to open from any other status is a re-open. */
function kindOf(step: StatusStep): keyof typeof STEP_STYLE {
  if (step.previous === null) return "opened";
  if (step.status === "open") return "reopened";
  return step.status in STEP_STYLE ? step.status : "other";
}

/** The status history of one ticket as a vertical timeline. Every step is a row of support_ticket_events (and the first one is the ticket
 *  itself), so nothing here is sample data. */
export function StatusHistory({ steps }: { steps: StatusStep[] }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[14px] max-sm:text-[16px] font-bold text-ink">
        {t("support.tickets.statusHistory", "Status history")}{" "}
        <span className="font-normal text-ink-muted">
          {steps.length} {steps.length === 1 ? t("support.tickets.step", "step") : t("support.tickets.steps", "steps")}
        </span>
      </p>
      <ol className="flex flex-col">
        {steps.map((s, i) => {
          const kind = kindOf(s);
          const { icon: Icon, tone } = STEP_STYLE[kind];
          const last = i === steps.length - 1;
          const title =
            kind === "opened" ? t("support.tickets.step.opened", "Ticket opened")
            : kind === "reopened" ? t("support.tickets.step.reopened", "Ticket re-opened")
            : kind === "closed" ? t("support.tickets.step.closed", "Ticket closed")
            : label(s.status);
          const note =
            kind === "opened" ? t("support.tickets.step.openedNote", "Ticket raised from the app")
            : `${t("support.tickets.step.from", "From")} ${label(s.previous)} ${t("support.tickets.step.to", "to")} ${label(s.status)}`;
          const gap = i > 0 ? formatGap(steps[i - 1].at, s.at) : "";
          return (
            <li key={`${s.at}-${i}`} className="flex gap-4">
              <div className="flex shrink-0 flex-col items-center">
                <span className={cn("flex h-12 w-12 items-center justify-center rounded-full ring-4 ring-white shadow-[0_2px_8px_rgba(41,123,85,0.12)]", tone)} aria-hidden="true">
                  <Icon size={20} />
                </span>
                {!last && <span className="my-1 w-0.5 flex-1 bg-[#BFD9CA]" aria-hidden="true" />}
              </div>
              <div className={cn("min-w-0 flex-1", !last && "pb-4")}>
                <div className="rounded-2xl border border-ink/10 bg-white px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-[14px] max-sm:text-[16px] font-bold text-ink">{title}</p>
                    {gap && <span className="shrink-0 rounded-full bg-[#ECF3EF] px-2.5 py-0.5 text-[11.5px] max-sm:text-[13px] font-semibold text-ink-muted">{gap}</span>}
                  </div>
                  <p className="mt-0.5 text-[13px] max-sm:text-[15px] text-ink-muted">{note}</p>
                  <p className="mt-2 flex flex-wrap items-center gap-x-2 text-[12.5px] max-sm:text-[14px]">
                    <span className="min-w-0 truncate font-semibold text-ink" title={s.by ?? ""}>{s.by || t("support.tickets.unknown", "Unknown")}</span>
                    <span className="text-ink-muted" aria-hidden="true">&middot;</span>
                    <span className="font-semibold text-[#1B7A47]">{formatWhen(s.at)}</span>
                  </p>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
