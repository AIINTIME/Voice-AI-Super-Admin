"use client";

import { useState, type ReactNode } from "react";
import { Check, Clock, Copy, Mail, Send, Tag, X } from "lucide-react";
import { cn } from "@/app/common/lib/utils";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { FilterSelect } from "@/app/components/founder/ui";
import { Initials, PRIORITY_TONE, STATUS_TONE } from "@/app/components/support/ticket-pills";
import { PRIORITIES, PRIORITY_LABEL, STATUSES, STATUS_LABEL, type SupportTicket, type TicketPriority, type TicketStatus } from "@/app/mockup-data/support-tickets";

type Tab = "details" | "activity" | "comments" | "related";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="mb-1.5 text-[13px] text-ink-muted">{label}</p>
      <div className="flex h-11 items-center gap-2.5 rounded-xl border border-ink/10 bg-white/80 px-3 text-[13.5px] font-medium text-ink">{children}</div>
    </div>
  );
}

/** The ticket on the right of the list. Status and priority can be changed here; the change shows in the list straight away.
 *  Sample data: nothing is saved to a server. */
export function TicketDetail({
  ticket,
  related,
  onClose,
  onStatus,
  onPriority,
  onComment,
  onSelect,
}: {
  ticket: SupportTicket;
  related: SupportTicket[];
  onClose: () => void;
  onStatus: (status: TicketStatus) => void;
  onPriority: (priority: TicketPriority) => void;
  onComment: (text: string) => void;
  onSelect: (id: string) => void;
}) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("details");
  const [draft, setDraft] = useState("");
  const [copied, setCopied] = useState(false);

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(ticket.id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked. Nothing else to do.
    }
  };

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    onComment(text);
    setDraft("");
  };

  const tabs: { id: Tab; label: string }[] = [
    { id: "details", label: t("support.tickets.tab.details", "Details") },
    { id: "activity", label: t("support.tickets.tab.activity", "Activity") },
    { id: "comments", label: `${t("support.tickets.tab.comments", "Comments")} (${ticket.comments.length})` },
    { id: "related", label: t("support.tickets.tab.related", "Related") },
  ];

  return (
    <aside aria-label={`${t("support.tickets.detail", "Ticket")} ${ticket.id}`} className="flex flex-col overflow-hidden rounded-[22px] bg-white/90 shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]">
      <div className="flex items-center justify-between gap-3 px-5 pt-5">
        <span className="rounded-full bg-[#DFF4E8] px-3 py-1 text-[14px] font-bold text-[#1B7A47]">#{ticket.id}</span>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => void copyId()} aria-label={t("support.tickets.copyId", "Copy ticket ID")} title={t("support.tickets.copyId", "Copy ticket ID")} className="rounded-lg p-2 text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink">
            {copied ? <Check size={17} className="text-[#1E9E5A]" /> : <Copy size={17} />}
          </button>
          <button type="button" onClick={onClose} aria-label={t("ui.drawer.close", "Close")} className="rounded-lg p-2 text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink">
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="px-5 pt-2">
        <h2 className="font-display text-[20px] font-bold leading-snug tracking-[-0.01em] text-ink">{ticket.subject}</h2>
        <p className="mt-1 text-[12.5px] text-ink-muted">
          {t("support.tickets.tenant", "Tenant")}: <span className="font-semibold text-ink">{ticket.tenant}</span> <span aria-hidden="true">&bull;</span> {t("support.tickets.created", "Created")}: {ticket.created}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <FilterSelect
            label={t("support.tickets.status", "Status")}
            value={ticket.status}
            options={STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))}
            onChange={(v) => onStatus(v as TicketStatus)}
            fixedWidth="w-[160px]"
            toneClass={STATUS_TONE[ticket.status]}
          />
          <FilterSelect
            label={t("support.tickets.priority", "Priority")}
            value={ticket.priority}
            options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
            onChange={(v) => onPriority(v as TicketPriority)}
            fixedWidth="w-[160px]"
            toneClass={PRIORITY_TONE[ticket.priority]}
          />
        </div>
      </div>

      <div role="tablist" aria-label={t("support.tickets.detail", "Ticket")} className="mt-4 flex gap-5 overflow-x-auto border-b border-ink/10 px-5">
        {tabs.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={tab === x.id}
            onClick={() => setTab(x.id)}
            className={cn("-mb-px whitespace-nowrap border-b-2 py-2.5 text-[13.5px] font-semibold transition-colors", tab === x.id ? "border-[#1E9E5A] text-[#1B7A47]" : "border-transparent text-ink-muted hover:text-ink")}
          >
            {x.label}
          </button>
        ))}
      </div>

      <div className="scrollbar-thin max-h-[360px] min-h-[300px] overflow-y-auto px-5 py-4">
        {tab === "details" && (
          <div className="flex flex-col gap-4">
            <div>
              <h3 className="mb-2 text-[14px] font-bold text-ink">{t("support.tickets.description", "Description")}</h3>
              <p className="rounded-xl border border-ink/10 bg-white/80 p-3.5 text-[13.5px] leading-relaxed text-ink-muted">{ticket.description}</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("support.tickets.category", "Category")}>
                <Tag size={16} className="shrink-0 text-ink-muted" aria-hidden="true" />
                <span className="truncate">{ticket.category}</span>
              </Field>
              <Field label="SLA">
                <Clock size={16} className="shrink-0 text-[#B42318]" aria-hidden="true" />
                <span className="truncate">{ticket.sla.state === "due" ? `${ticket.sla.hours} ${ticket.sla.hours === 1 ? "hour" : "hours"}` : ticket.sla.state === "met" ? t("support.tickets.slaMet", "Met") : t("support.tickets.slaPaused", "Paused")}</span>
              </Field>
              <Field label={t("support.tickets.assignedTo", "Assigned To")}>
                <Initials name={ticket.assignee} size={26} />
                <span className="truncate">{ticket.assignee}</span>
              </Field>
              <Field label={t("support.tickets.reportedBy", "Reported By")}>
                <Mail size={16} className="shrink-0 text-ink-muted" aria-hidden="true" />
                <span className="truncate" title={ticket.reportedBy}>{ticket.reportedBy}</span>
              </Field>
            </div>
          </div>
        )}

        {tab === "activity" && (
          <ol className="flex flex-col gap-3.5">
            {[...ticket.activity].reverse().map((e, i) => (
              <li key={`${e.time}-${i}`} className="flex gap-3">
                <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[#1E9E5A]" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-[13.5px] text-ink">{e.text}</p>
                  <p className="text-[12px] text-ink-muted">{e.time}</p>
                </div>
              </li>
            ))}
          </ol>
        )}

        {tab === "comments" && (
          <div className="flex flex-col gap-3">
            {ticket.comments.length === 0 && <p className="text-[13.5px] text-ink-muted">{t("support.tickets.noComments", "No comments yet.")}</p>}
            {ticket.comments.map((c, i) => (
              <div key={`${c.time}-${i}`} className="flex gap-2.5">
                <Initials name={c.author} size={30} />
                <div className="min-w-0 flex-1 rounded-xl border border-ink/10 bg-white/80 px-3 py-2">
                  <p className="text-[12.5px] font-semibold text-ink">{c.author} <span className="font-normal text-ink-muted">&bull; {c.time}</span></p>
                  <p className="mt-0.5 break-words text-[13.5px] text-ink">{c.text}</p>
                </div>
              </div>
            ))}
            <div className="flex items-end gap-2 pt-1">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={2}
                autoFocus
                aria-label={t("support.tickets.writeComment", "Write a comment")}
                placeholder={t("support.tickets.writeComment", "Write a comment")}
                className="min-h-[56px] flex-1 resize-none rounded-xl border border-ink/10 bg-white px-3 py-2 text-[13.5px] text-ink outline-none transition-shadow placeholder:text-ink-muted focus-visible:border-[#1E9E5A] focus-visible:shadow-[0_0_0_4px_rgba(30,158,90,0.12)]"
              />
              <button type="button" onClick={send} disabled={!draft.trim()} aria-label={t("support.tickets.postComment", "Post comment")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1E9E5A] text-white transition-opacity disabled:opacity-40">
                <Send size={17} />
              </button>
            </div>
          </div>
        )}

        {tab === "related" && (
          <ul className="flex flex-col gap-2">
            {related.length === 0 && <li className="text-[13.5px] text-ink-muted">{t("support.tickets.noRelated", "No other tickets from this tenant.")}</li>}
            {related.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onSelect(r.id)} className="flex w-full items-center gap-3 rounded-xl border border-ink/10 bg-white/80 px-3 py-2.5 text-left transition-colors hover:border-[#1E9E5A]/50">
                  <span className="rounded-full bg-[#DFF4E8] px-2 py-0.5 text-[12px] font-bold text-[#1B7A47]">{r.id}</span>
                  <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink">{r.subject}</span>
                  <span className="text-[12px] text-ink-muted">{STATUS_LABEL[r.status]}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-auto flex items-center gap-3 border-t border-ink/10 px-5 py-4">
        <button type="button" onClick={() => setTab("comments")} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-ink/10 bg-white text-[14px] font-semibold text-[#1B7A47] transition-colors hover:border-[#1E9E5A]/60">
          {t("support.tickets.addComment", "Add Comment")}
        </button>
        <button
          type="button"
          onClick={() => onStatus("resolved")}
          disabled={ticket.status === "resolved"}
          className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#1E9E5A] text-[14px] font-semibold text-white shadow-[0_8px_18px_rgba(30,158,90,0.28)] transition-opacity hover:opacity-95 disabled:cursor-default disabled:opacity-45 disabled:shadow-none"
        >
          {ticket.status === "resolved" ? t("support.tickets.resolved", "Resolved") : t("support.tickets.resolve", "Mark Resolved")}
        </button>
      </div>
    </aside>
  );
}
