"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CheckCheck, Eye, EyeClosed, ImageIcon, CircleCheck, CircleDot, Clock3, FileText, Flag, Loader, MessageSquare, MessagesSquare, NotebookText, RefreshCw, RotateCcw, Send, SquarePlus, UserRound, type LucideIcon } from "lucide-react";
import { cn } from "@/app/common/lib/utils";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Drawer } from "@/app/components/ui/drawer";
import { ImageViewer } from "@/app/components/support/image-viewer";
import { FilterSelect } from "@/app/components/founder/ui";
import { Initials, PriorityPill, StatusPill } from "@/app/components/support/ticket-pills";
import { STATUSES, STATUS_LABEL, type SupportTicket, type TicketAttachment, type TicketEvent, type TicketStatus } from "@/app/mockup-data/support-tickets";

type Tab = "details" | "timeline" | "chat" | "remarks";

const REOPEN = "reopen";

/** Icon and colours of a Timeline entry. A status change takes the look of the status it moved to. */
interface EventLook {
  icon: LucideIcon;
  tile: string;
  node: string;
}
const LOOK = {
  created: { icon: SquarePlus, tile: "bg-[#E1ECFD] text-[#2F6FD6]", node: "border-[#4A83E8]" },
  assigned: { icon: UserRound, tile: "bg-[#EFE6FD] text-[#7B4BD6]", node: "border-[#A56EEF]" },
  open: { icon: CircleDot, tile: "bg-[#FBE1E1] text-[#B42318]", node: "border-[#E5484D]" },
  "in-progress": { icon: Loader, tile: "bg-[#FDEBDD] text-[#C26A12]", node: "border-[#F27B2B]" },
  resolved: { icon: CircleCheck, tile: "bg-[#DFF4E8] text-[#1B7A47]", node: "border-[#1E9E5A]" },
  reopened: { icon: RotateCcw, tile: "bg-[#FDF1D6] text-[#9A5B00]", node: "border-[#E0A100]" },
  remark: { icon: MessageSquare, tile: "bg-[#DDF3F3] text-[#0F7C7C]", node: "border-[#14B8B8]" },
  priority: { icon: Flag, tile: "bg-[#FDE6EE] text-[#C2335F]", node: "border-[#E8467C]" },
} satisfies Record<string, EventLook>;

function lookOf(e: TicketEvent): EventLook {
  if (e.kind === "status") return LOOK[e.status ?? "open"];
  return LOOK[e.kind];
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 px-4 first:pl-0 last:pr-0">
      <p className="mb-1.5 text-[12.5px] text-ink-muted">{label}</p>
      <div className="flex min-h-[28px] items-center gap-2 text-[13.5px] font-medium text-ink">{children}</div>
    </div>
  );
}

/** One ticket in a side panel, opened from the View button. The header holds the ticket number; four tabs
 *  hold the rest, and the bar at the bottom changes with the tab. Status can be changed here and the list follows at once.
 *  Sample data: nothing is saved to a server. */
export function TicketDrawer({
  ticket,
  onClose,
  onStatus,
  onReopen,
  onChat,
  onRemark,
}: {
  ticket: SupportTicket | undefined;
  onClose: () => void;
  onStatus: (status: TicketStatus) => void;
  onReopen: () => void;
  onChat: (text: string) => void;
  onRemark: (text: string) => void;
}) {
  return (
    <Drawer open={!!ticket} onClose={onClose} title={ticket ? `Ticket Number: ${ticket.id}` : ""} width="w-full sm:w-[620px]">
      {/* Keyed by ticket, so opening another ticket starts on Ticket Details with an empty note box. */}
      {ticket && <TicketBody key={ticket.id} ticket={ticket} onStatus={onStatus} onReopen={onReopen} onChat={onChat} onRemark={onRemark} />}
    </Drawer>
  );
}

function TicketBody({ ticket, onStatus, onReopen, onChat, onRemark }: { ticket: SupportTicket; onStatus: (status: TicketStatus) => void; onReopen: () => void; onChat: (text: string) => void; onRemark: (text: string) => void }) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("details");
  const [draft, setDraft] = useState("");
  const [chatDraft, setChatDraft] = useState("");
  const [viewing, setViewing] = useState<TicketAttachment | null>(null);
  const chatEnd = useRef<HTMLDivElement>(null);
  // Show the newest message when the chat opens and whenever one is added.
  useEffect(() => {
    if (tab === "chat") chatEnd.current?.scrollIntoView({ block: "end" });
  }, [tab, ticket.chat.length]);

  const sendChat = () => {
    const text = chatDraft.trim();
    if (!text) return;
    onChat(text);
    setChatDraft("");
  };

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    onRemark(text);
    setDraft("");
  };

  const tabs: { id: Tab; label: string; icon: typeof Clock3; badge?: number }[] = [
    { id: "details", label: t("support.tickets.tab.details", "Ticket Details"), icon: FileText },
    { id: "timeline", label: t("support.tickets.tab.timeline", "Timeline"), icon: Clock3 },
    { id: "chat", label: t("support.tickets.tab.chat", "Live Chat"), icon: MessagesSquare },
    { id: "remarks", label: t("support.tickets.tab.remarks", "Remarks"), icon: NotebookText, badge: ticket.comments.length },
  ];

  const updateStatus = (
    <FilterSelect
      label={t("support.tickets.updateStatus", "Update Status")}
      buttonLabel={t("support.tickets.updateStatus", "Update Status")}
      value={ticket.status}
      options={[
        ...STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] })),
        // Greyed out until the ticket is resolved: only a resolved ticket can be opened again.
        { value: REOPEN, label: t("support.tickets.reopen", "Re-open"), disabled: ticket.status !== "resolved" },
      ]}
      onChange={(v) => (v === REOPEN ? onReopen() : onStatus(v as TicketStatus))}
      icon={<RefreshCw size={16} aria-hidden="true" />}
      toneClass="border-ink/10 bg-white text-[#1B7A47]"
      fixedWidth="w-full"
      rootClassName="w-full"
      openUp
    />
  );
  return (
    <div className="flex min-h-full flex-col">
      <div role="tablist" aria-label={t("support.tickets.detail", "Ticket")} className="scrollbar-none mx-5 mt-3 flex gap-4 overflow-x-auto overflow-y-hidden border-b border-ink/10">
        {tabs.map(({ id, label, icon: Icon, badge }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn("-mb-px flex items-center gap-2 whitespace-nowrap border-b-[3px] py-3 text-[13.5px] font-semibold transition-colors", tab === id ? "border-[#1E9E5A] text-[#1B7A47]" : "border-transparent text-ink-muted hover:text-ink")}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
            {!!badge && <span className="rounded-full bg-[#DFF4E8] px-1.5 text-[11px] font-bold text-[#1B7A47]">{badge}</span>}
          </button>
        ))}
      </div>

      <div className={cn("min-h-[280px] flex-1", tab === "chat" ? "flex flex-col" : "px-5 py-4")}>
        {tab === "details" && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-3 divide-x divide-ink/10">
              <Fact label={t("support.tickets.tenant", "Tenant")}>
                <span className="truncate">{ticket.tenant}</span>
              </Fact>
              <Fact label={t("support.tickets.status", "Status")}>
                <StatusPill status={ticket.status} />
              </Fact>
              <Fact label={t("support.tickets.priority", "Priority")}>
                <PriorityPill priority={ticket.priority} />
              </Fact>
            </div>
            <div>
              <h4 className="mb-2 text-[14px] font-bold text-ink">{t("support.tickets.ticketTitle", "Ticket Title")}</h4>
              <p className="rounded-xl border border-ink/10 bg-[#F4F8F6] px-3.5 py-3 text-[14px] font-semibold text-ink">{ticket.subject}</p>
            </div>
            <div>
              <h4 className="mb-2 text-[14px] font-bold text-ink">{t("support.tickets.description", "Description")}</h4>
              <p className="rounded-xl border border-ink/10 bg-[#F4F8F6] p-3.5 text-[13.5px] leading-relaxed text-ink-muted">{ticket.description}</p>
            </div>
            <div>
              <h4 className="mb-2 text-[14px] font-bold text-ink">{t("support.tickets.attachment", "Attachment")}</h4>
              {ticket.attachments.length === 0 && <p className="text-[13.5px] text-ink-muted">{t("support.tickets.noAttachment", "No attachment.")}</p>}
              <ul className="flex flex-col gap-3">
                {ticket.attachments.map((a) => (
                  <li key={a.url} className="flex items-center gap-4 rounded-xl border border-ink/10 bg-[#F4F8F6] p-3">
                    {/* The live preview: the picture itself, scaled down. */}
                    {/* eslint-disable-next-line @next/next/no-img-element -- a sample attachment from the public folder; real ones would come from storage */}
                    <img src={a.url} alt={`${t("support.tickets.preview", "Preview of")} ${a.name}`} className="h-[84px] w-[134px] shrink-0 rounded-lg border border-ink/10 bg-white object-cover object-top" />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate text-[13.5px] font-semibold text-ink">
                        <ImageIcon size={15} className="shrink-0 text-[#1E9E5A]" aria-hidden="true" />
                        <span className="truncate">{a.name}</span>
                      </p>
                      <p className="mt-0.5 text-[12px] text-ink-muted">{a.size}</p>
                    </div>
                    {/* Same button as View on the ticket list: the eye opens on hover or focus. */}
                    <button
                      type="button"
                      onClick={() => setViewing(a)}
                      aria-label={`${t("support.tickets.view", "View")} ${a.name}`}
                      className="group inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-accent-violet-500/25 bg-white/60 px-4 text-[13.5px] font-semibold text-[#345746] transition-all duration-200 hover:-translate-y-px hover:border-accent-violet-500 focus-visible:-translate-y-px"
                    >
                      <span className="relative h-4 w-4 shrink-0" aria-hidden="true">
                        <EyeClosed size={16} className="absolute inset-0 transition-opacity duration-200 group-hover:opacity-0 group-focus-visible:opacity-0" />
                        <Eye size={16} className="absolute inset-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100" />
                      </span>
                      {t("support.tickets.view", "View")}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {tab === "timeline" && (
          <ol className="relative flex flex-col gap-4">
            <span className="absolute bottom-3 left-[7px] top-3 w-px bg-ink/15" aria-hidden="true" />
            {ticket.activity.map((e, i) => {
              const look = lookOf(e);
              const Icon = look.icon;
              return (
                <li key={`${e.time}-${i}`} className="relative flex items-start gap-3">
                  <span className={cn("z-10 mt-3 h-[15px] w-[15px] shrink-0 rounded-full border-2 bg-white", look.node)} aria-hidden="true" />
                  <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", look.tile)}>
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold text-ink">{e.title}</p>
                    <p className="break-words text-[12.5px] text-ink-muted">{e.text}</p>
                  </div>
                  <span className="shrink-0 text-right text-[12px] text-ink-muted">{e.time}</span>
                </li>
              );
            })}
          </ol>
        )}

        {tab === "chat" && (
          // A chat in the app's own colours: a plain header, a soft grey wall, white bubbles for the tenant and brand green for support.
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-3 border-b border-ink/10 bg-white/90 px-5 py-3">
              <Initials name={ticket.tenant} size={38} />
              <div className="min-w-0">
                <p className="truncate text-[14.5px] font-semibold leading-tight text-ink">{ticket.tenant}</p>
                <p className="truncate text-[12px] leading-tight text-ink-muted">{t("support.tickets.chatSample", "Sample conversation. Messages are not sent.")}</p>
              </div>
            </div>
            <div className="flex min-h-[300px] flex-1 flex-col gap-1.5 bg-[#F1F6F3] px-5 py-4">
              <p className="mx-auto mb-1 rounded-full border border-ink/10 bg-white px-3 py-1 text-[11.5px] font-medium text-ink-muted">{ticket.created.split(",").slice(0, 2).join(",")}</p>
              {ticket.chat.map((m, i) => {
                const mine = m.from === "support";
                const prevSame = i > 0 && ticket.chat[i - 1].from === m.from;
                return (
                  <div key={`${m.time}-${i}`} className={cn("flex", mine ? "justify-end" : "justify-start", !prevSame && i > 0 && "mt-1.5")}>
                    <div className={cn("max-w-[80%] rounded-2xl px-3.5 pb-1.5 pt-2", mine ? "rounded-br-md bg-[#1E9E5A] text-white" : "rounded-bl-md border border-ink/10 bg-white text-ink")}>
                      <p className="whitespace-pre-wrap break-words text-[13.5px] leading-snug">{m.text}</p>
                      <p className={cn("mt-1 flex items-center justify-end gap-1 text-[11px] leading-none", mine ? "text-white/80" : "text-ink-muted")}>
                        {m.time}
                        {mine && <CheckCheck size={14} aria-label="Delivered" />}
                      </p>
                    </div>
                  </div>
                );
              })}
              <div ref={chatEnd} />
            </div>
          </div>
        )}

        {tab === "remarks" && (
          <div className="flex flex-col gap-3">
            {ticket.comments.length === 0 && <p className="text-[13.5px] text-ink-muted">{t("support.tickets.noRemarks", "No remarks yet.")}</p>}
            {ticket.comments.map((c, i) => (
              <div key={`${c.time}-${i}`} className="flex gap-2.5">
                <Initials name={c.author} size={30} />
                <div className="min-w-0 flex-1 rounded-xl border border-ink/10 bg-white/80 px-3 py-2">
                  <p className="text-[12.5px] font-semibold text-ink">{c.author} <span className="font-normal text-ink-muted">&bull; {c.time}</span></p>
                  <p className="mt-0.5 break-words text-[13.5px] text-ink">{c.text}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* The bottom bar follows the tab: status on Timeline, the note box on Remarks,
          and nothing on Ticket Details or Live Chat. */}
      {tab === "chat" && (
        <div className="sticky bottom-0 flex items-center gap-2.5 border-t border-ink/10 bg-[#f7faff]/95 px-5 py-3.5">
          <input
            value={chatDraft}
            onChange={(e) => setChatDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                sendChat();
              }
            }}
            aria-label={t("support.tickets.typeMessage", "Type a message")}
            placeholder={t("support.tickets.typeMessage", "Type a message")}
            className="h-11 min-w-0 flex-1 rounded-xl border border-ink/10 bg-white px-3.5 text-[14px] text-ink outline-none transition-shadow placeholder:text-ink-muted focus-visible:border-[#1E9E5A] focus-visible:shadow-[0_0_0_4px_rgba(30,158,90,0.12)]"
          />
          <button type="button" onClick={sendChat} disabled={!chatDraft.trim()} aria-label={t("support.tickets.sendMessage", "Send message")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1E9E5A] text-white transition-opacity disabled:opacity-40">
            <Send size={18} />
          </button>
        </div>
      )}

      {(tab === "timeline" || tab === "remarks") && (
        <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-ink/10 bg-[#f7faff]/95 px-5 py-4">
          {tab === "timeline" && (
            updateStatus
          )}
          {tab === "remarks" && (
            <div className="flex w-full items-stretch gap-2">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={2}
                autoFocus
                aria-label={t("support.tickets.writeRemark", "Write a remark")}
                placeholder={t("support.tickets.writeRemark", "Write a remark")}
                className="min-h-[56px] flex-1 resize-none rounded-xl border border-ink/10 bg-white px-3 py-2 text-[13.5px] text-ink outline-none transition-shadow placeholder:text-ink-muted focus-visible:border-[#1E9E5A] focus-visible:shadow-[0_0_0_4px_rgba(30,158,90,0.12)]"
              />
              <button type="button" onClick={send} disabled={!draft.trim()} aria-label={t("support.tickets.postRemark", "Post remark")} className="flex w-14 shrink-0 items-center justify-center rounded-xl bg-[#1E9E5A] text-white transition-opacity disabled:opacity-40">
                <Send size={19} />
              </button>
            </div>
          )}
        </div>
      )}

      {viewing && <ImageViewer src={viewing.url} name={viewing.name} onClose={() => setViewing(null)} />}
    </div>
  );
}
