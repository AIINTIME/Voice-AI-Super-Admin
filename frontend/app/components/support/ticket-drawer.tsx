"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Eye, EyeClosed, FileText, Flag, History, ImageIcon, MessagesSquare, RefreshCw, Send, Download, Ticket } from "lucide-react";
import { cn } from "@/app/common/lib/utils";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Drawer } from "@/app/components/ui/drawer";
import { ImageViewer } from "@/app/components/support/image-viewer";
import { FilterSelect } from "@/app/components/founder/ui";
import { Initials, PriorityPill, StatusPill } from "@/app/components/support/ticket-pills";
import { StatusHistory } from "@/app/components/support/status-history";
import {
  PRIORITIES, PRIORITY_LABEL, STATUSES, STATUS_LABEL, formatClock, formatSize, formatWhen,
  type TicketDetail, type TicketFile, type TicketPriority, type TicketStatus,
} from "@/app/components/support/ticket-api";

type Tab = "details" | "status" | "chat";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 min-[420px]:max-sm:first:col-span-2 sm:border-l sm:border-ink/10 sm:px-4 sm:first:border-l-0 sm:first:pl-0 sm:last:pr-0">
      <p className="mb-1.5 text-[12.5px] max-sm:text-[14px] text-ink-muted">{label}</p>
      <div className="flex min-h-[28px] items-center gap-2 text-[13.5px] max-sm:text-[15.5px] font-medium text-ink">{children}</div>
    </div>
  );
}

/** One ticket in a side panel, opened from the View button. Three tabs: details (with the attachments and the status and priority
 *  controls), the status history, and the live chat with the tenant. Everything comes from the server and every change is saved there. */
export function TicketDrawer({
  id,
  detail,
  loading,
  error,
  onClose,
  onRetry,
  onChange,
  onChat,
}: {
  /** The ticket being opened, or null when the panel is closed. */
  id: string | null;
  detail: TicketDetail | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onRetry: () => void;
  onChange: (change: { status?: TicketStatus; priority?: TicketPriority }) => Promise<void>;
  onChat: (text: string) => Promise<void>;
}) {
  const t = useT();
  return (
    <Drawer open={!!id} glass icon={<Ticket size={22} strokeWidth={2} aria-hidden="true" />} onClose={onClose} title={id ? `${t("support.tickets.number", "Ticket Number")}: #${id}` : ""} width="w-full sm:w-[620px]">
      {id && loading && !detail && <p className="px-5 py-10 text-center text-[14px] max-sm:text-[16px] text-ink-muted">{t("support.tickets.loading", "Loading the ticket...")}</p>}
      {id && error && !detail && (
        <div className="px-5 py-10 text-center">
          <p role="alert" className="text-[14px] max-sm:text-[16px] font-semibold text-[#B42318]">{error}</p>
          <button type="button" onClick={onRetry} className="mt-3 h-10 rounded-xl border border-ink/15 bg-white px-4 text-[13.5px] max-sm:text-[15.5px] font-semibold text-ink">{t("support.tickets.retry", "Try again")}</button>
        </div>
      )}
      {/* Keyed by ticket, so opening another ticket starts on Ticket Details with an empty message box. */}
      {id && detail && detail.ticket_id === id && <TicketBody key={id} ticket={detail} onChange={onChange} onChat={onChat} />}
    </Drawer>
  );
}

function TicketBody({
  ticket,
  onChange,
  onChat,
}: {
  ticket: TicketDetail;
  onChange: (change: { status?: TicketStatus; priority?: TicketPriority }) => Promise<void>;
  onChat: (text: string) => Promise<void>;
}) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("details");
  const [chatDraft, setChatDraft] = useState("");
  const [viewing, setViewing] = useState<{ src: string; name: string } | null>(null);
  // One action runs at a time. The message of a failed save stays on screen until the next try.
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const chatEnd = useRef<HTMLDivElement>(null);

  // Show the newest message when the chat opens and whenever one is added.
  useEffect(() => {
    if (tab === "chat") chatEnd.current?.scrollIntoView({ block: "end" });
  }, [tab, ticket.chat.length]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "The change could not be saved");
    } finally {
      setBusy(false);
    }
  };

  const sendChat = () => {
    const text = chatDraft.trim();
    if (!text || busy) return;
    void run(async () => {
      await onChat(text);
      setChatDraft("");
    });
  };

  const tabs: { id: Tab; label: string; icon: typeof FileText; badge?: number }[] = [
    { id: "details", label: t("support.tickets.tab.details", "Ticket Details"), icon: FileText },
    { id: "status", label: t("support.tickets.tab.status", "Status"), icon: History },
    { id: "chat", label: t("support.tickets.tab.chat", "Live Chat"), icon: MessagesSquare, badge: ticket.chat.length },
  ];

  const openFile = (f: TicketFile) => f.url && setViewing({ src: f.url, name: f.file_name ?? "image" });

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
            className={cn("-mb-px flex items-center gap-2 whitespace-nowrap border-b-[3px] py-3 text-[13.5px] max-sm:text-[15.5px] font-semibold transition-colors", tab === id ? "border-[#1E9E5A] text-[#1B7A47]" : "border-transparent text-ink-muted hover:text-ink")}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
            {!!badge && <span className="rounded-full bg-[#DFF4E8] px-1.5 text-[11px] max-sm:text-[13px] font-bold text-[#1B7A47]">{badge}</span>}
          </button>
        ))}
      </div>

      <div className={cn("min-h-[280px] flex-1", tab === "chat" ? "flex flex-col" : "px-5 py-4")}>
        {tab === "details" && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-y-3 min-[420px]:grid-cols-2 sm:grid-cols-3 sm:gap-y-0">
              <Fact label={t("support.tickets.tenant", "Tenant")}>
                <span className="truncate" title={ticket.tenant_name}>{ticket.tenant_name}</span>
              </Fact>
              <Fact label={t("support.tickets.status", "Status")}>
                <StatusPill status={ticket.status} />
              </Fact>
              <Fact label={t("support.tickets.priority", "Priority")}>
                <PriorityPill priority={ticket.priority} />
              </Fact>
            </div>
            <p className="text-[12.5px] max-sm:text-[14px] text-ink-muted">{t("support.tickets.raised", "Raised")}: {formatWhen(ticket.date_created)}</p>
            <div>
              <h4 className="mb-2 text-[14px] max-sm:text-[16px] font-bold text-ink">{t("support.tickets.ticketTitle", "Ticket Title")}</h4>
              <p className="break-words rounded-xl border border-ink/10 bg-[#F4F8F6] px-3.5 py-3 text-[14px] max-sm:text-[16px] font-semibold text-ink">{ticket.title}</p>
            </div>
            <div>
              <h4 className="mb-2 text-[14px] max-sm:text-[16px] font-bold text-ink">{t("support.tickets.description", "Description")}</h4>
              <textarea
                readOnly
                aria-label={t("support.tickets.description", "Description")}
                value={ticket.description}
                rows={7}
                className="scrollbar-thin block min-h-[180px] w-full resize-y rounded-xl border border-ink/10 bg-[#F4F8F6] p-3.5 text-[13.5px] max-sm:text-[15.5px] leading-relaxed text-ink-muted outline-none focus-visible:ring-2 focus-visible:ring-[#1E9E5A]/40"
              />
            </div>
            <div>
              <h4 className="mb-2 text-[14px] max-sm:text-[16px] font-bold text-ink">{t("support.tickets.attachment", "Attachment")}</h4>
              {ticket.files.length === 0 && <p className="text-[13.5px] max-sm:text-[15.5px] text-ink-muted">{t("support.tickets.noAttachment", "No attachment.")}</p>}
              <ul className="flex flex-col gap-3">
                {ticket.files.map((f, i) => (
                  <li key={`${f.file_name}-${i}`} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-xl border border-ink/10 bg-[#F4F8F6] p-3">
                    {f.kind === "image" && f.url ? (
                      // The link is private and works for 15 minutes, so it is not a next/image source.
                      // eslint-disable-next-line @next/next/no-img-element -- a short-lived private link from storage
                      <img src={f.url} alt={`${t("support.tickets.preview", "Preview of")} ${f.file_name ?? ""}`} className="h-[72px] w-[112px] shrink-0 rounded-lg border border-ink/10 bg-white object-cover object-top sm:h-[84px] sm:w-[134px]" />
                    ) : (
                      <span className="flex h-[72px] w-[112px] shrink-0 items-center justify-center rounded-lg sm:h-[84px] sm:w-[134px] border border-ink/10 bg-white text-[#1E9E5A]" aria-hidden="true">
                        <FileText size={30} />
                      </span>
                    )}
                    <div className="min-w-0 flex-[1_1_8rem]">
                      <p className="flex items-center gap-1.5 truncate text-[13.5px] max-sm:text-[15.5px] font-semibold text-ink">
                        {f.kind === "image" ? <ImageIcon size={15} className="shrink-0 text-[#1E9E5A]" aria-hidden="true" /> : <FileText size={15} className="shrink-0 text-[#1E9E5A]" aria-hidden="true" />}
                        <span className="truncate" title={f.file_name ?? ""}>{f.file_name}</span>
                      </p>
                      <p className="mt-0.5 text-[12px] max-sm:text-[14px] text-ink-muted">{formatSize(f.size)}</p>
                      {!f.url && <p className="mt-0.5 text-[12px] max-sm:text-[14px] text-[#B42318]">{t("support.tickets.noLink", "The link could not be made. Try again later.")}</p>}
                    </div>
                    {f.url && f.kind === "image" && (
                      // Same button as View on the ticket list: the eye opens on hover or focus.
                      <button
                        type="button"
                        onClick={() => openFile(f)}
                        aria-label={`${t("support.tickets.view", "View")} ${f.file_name ?? ""}`}
                        className="group inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-accent-violet-500/25 bg-white/60 px-4 text-[13.5px] max-sm:text-[15.5px] font-semibold text-[#345746] transition-all duration-200 hover:-translate-y-px hover:border-accent-violet-500 focus-visible:-translate-y-px"
                      >
                        <span className="relative h-4 w-4 shrink-0" aria-hidden="true">
                          <EyeClosed size={16} className="absolute inset-0 transition-opacity duration-200 group-hover:opacity-0 group-focus-visible:opacity-0 max-sm:hidden [@media(pointer:coarse)]:hidden" />
                          <Eye size={16} className="absolute inset-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 max-sm:opacity-100 [@media(pointer:coarse)]:opacity-100" />
                        </span>
                        {t("support.tickets.view", "View")}
                      </button>
                    )}
                    {f.url && f.kind !== "image" && (
                      <a
                        href={f.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${t("support.tickets.open", "Open")} ${f.file_name ?? ""}`}
                        className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-accent-violet-500/25 bg-white/60 px-4 text-[13.5px] max-sm:text-[15.5px] font-semibold text-[#345746] transition-all duration-200 hover:-translate-y-px hover:border-accent-violet-500"
                      >
                        <Download size={16} aria-hidden="true" />
                        {t("support.tickets.open", "Open")}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {tab === "chat" && (
          // A chat in the app's own colours: a plain header, a soft grey wall, white bubbles for the tenant and brand green for support.
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-3 border-b border-ink/10 bg-white/90 px-5 py-3">
              <Initials name={ticket.tenant_name} size={38} />
              <div className="min-w-0">
                <p className="truncate text-[14.5px] max-sm:text-[16.5px] font-semibold leading-tight text-ink">{ticket.tenant_name}</p>
                <p className="truncate text-[12px] max-sm:text-[14px] leading-tight text-ink-muted">{t("support.tickets.chatNote", "Messages are stored encrypted.")}</p>
              </div>
            </div>
            <div className="flex min-h-[300px] flex-1 flex-col gap-1.5 bg-[#F1F6F3] px-5 py-4">
              {ticket.chat.length === 0 && <p className="m-auto text-[13.5px] max-sm:text-[15.5px] text-ink-muted">{t("support.tickets.noChat", "No messages yet.")}</p>}
              {ticket.chat.map((m, i) => {
                const mine = m.sender === "support";
                const prevSame = i > 0 && ticket.chat[i - 1].sender === m.sender;
                return (
                  <div key={`${m.seq}-${i}`} className={cn("flex", mine ? "justify-end" : "justify-start", !prevSame && i > 0 && "mt-1.5")}>
                    <div className={cn("max-w-[80%] rounded-2xl px-3.5 pb-1.5 pt-2", mine ? "rounded-br-md bg-[#1E9E5A] text-white" : "rounded-bl-md border border-ink/10 bg-white text-ink", m.unreadable && "italic opacity-70")}>
                      <p className="whitespace-pre-wrap break-words text-[13.5px] max-sm:text-[15.5px] leading-snug">{m.text}</p>
                      <p className={cn("mt-1 flex items-center justify-end gap-1 text-[11px] max-sm:text-[13px] leading-none", mine ? "text-white/80" : "text-ink-muted")}>{formatClock(m.at)}</p>
                    </div>
                  </div>
                );
              })}
              <div ref={chatEnd} />
            </div>
          </div>
        )}

        {tab === "status" && <StatusHistory steps={ticket.history} />}
      </div>

      {problem && <p role="alert" className="border-t border-[#F3C6C2] bg-[#FDECEA] px-5 py-2 text-[12.5px] max-sm:text-[14px] font-semibold text-[#B42318]">{problem}</p>}

      {/* The bottom bar follows the tab: status and priority on Ticket Details, the message box on Live Chat. Status has no bar. */}
      {tab === "details" && (
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 border-t-2 border-t-[#2B9561]/70 bg-[linear-gradient(180deg,#ffffff_0%,#f6faf8_100%)] px-5 py-4 shadow-[0_-12px_26px_-16px_rgba(41,123,85,0.4)] max-sm:px-4 pb-[max(1rem,env(safe-area-inset-bottom))] max-sm:pb-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.5rem))]">
          <div className="min-w-[180px] flex-1">
            <FilterSelect
              label={t("support.tickets.updateStatus", "Update Status")}
              buttonLabel={t("support.tickets.updateStatus", "Update Status")}
              value={ticket.status}
              options={STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))}
              onChange={(v) => !busy && v !== ticket.status && void run(() => onChange({ status: v as TicketStatus }))}
              icon={<RefreshCw size={16} aria-hidden="true" />}
              toneClass="border-ink/10 bg-white text-[#1B7A47] max-sm:text-[16px]"
              fixedWidth="w-full"
              rootClassName="w-full"
              openUp
            />
          </div>
          <div className="min-w-[180px] flex-1">
            <FilterSelect
              label={t("support.tickets.updatePriority", "Update Priority")}
              buttonLabel={t("support.tickets.updatePriority", "Update Priority")}
              value={ticket.priority}
              options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
              onChange={(v) => !busy && v !== ticket.priority && void run(() => onChange({ priority: v as TicketPriority }))}
              icon={<Flag size={16} aria-hidden="true" />}
              toneClass="border-ink/10 bg-white text-[#1B7A47] max-sm:text-[16px]"
              fixedWidth="w-full"
              rootClassName="w-full"
              openUp
            />
          </div>
        </div>
      )}

      {tab === "chat" && (
        <div className="sticky bottom-0 z-10 flex items-center gap-2.5 border-t-2 border-t-[#2B9561]/70 bg-[linear-gradient(180deg,#ffffff_0%,#f6faf8_100%)] px-5 py-3.5 shadow-[0_-12px_26px_-16px_rgba(41,123,85,0.4)] max-sm:px-4 pb-[max(0.875rem,env(safe-area-inset-bottom))] max-sm:pb-[max(1.1rem,calc(env(safe-area-inset-bottom)+0.5rem))]">
          <input
            value={chatDraft}
            onChange={(e) => setChatDraft(e.target.value)}
            maxLength={4000}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                sendChat();
              }
            }}
            aria-label={t("support.tickets.typeMessage", "Type a message")}
            placeholder={t("support.tickets.typeMessage", "Type a message")}
            className="h-11 min-w-0 flex-1 rounded-xl border border-ink/10 bg-white px-3.5 text-[14px] max-sm:text-[16px] text-ink outline-none transition-shadow placeholder:text-ink-muted focus-visible:border-[#1E9E5A] focus-visible:shadow-[0_0_0_4px_rgba(30,158,90,0.12)]"
          />
          <button type="button" onClick={sendChat} disabled={!chatDraft.trim() || busy} aria-label={t("support.tickets.sendMessage", "Send message")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1E9E5A] text-white transition-opacity disabled:opacity-40">
            <Send size={18} />
          </button>
        </div>
      )}

      {viewing && <ImageViewer src={viewing.src} name={viewing.name} onClose={() => setViewing(null)} />}
    </div>
  );
}
