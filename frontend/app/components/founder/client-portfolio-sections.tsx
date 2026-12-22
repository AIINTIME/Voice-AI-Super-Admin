"use client";

import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Blocks,
  Bot,
  CircleAlert,
  CircleCheck,
  Coins,
  Download,
  Eye,
  Headset,
  Info,
  Layers,
  LayoutGrid,
  Mic,
  PhoneCall,
  RefreshCw,
  Settings,
  SquarePen,
  Upload,
  Users,
  Volume2,
  type LucideIcon,
} from "lucide-react";
import { ProviderBadge } from "@/app/components/agent-studio/provider-icon";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { SUPER_ADMIN_AGENT_STUDIO_PATH, SUPER_ADMIN_MODULES_PATH, SUPER_ADMIN_SUPPORT_TICKETS_PATH, SUPER_ADMIN_TOKENS_PATH } from "@/app/common/lib/routes";
import type { ClientDetail, Part } from "@/app/components/founder/client-portfolio-api";
import {
  carriersInUse,
  formatAmount,
  formatCompactIn,
  formatCount,
  llmCredits,
  moduleUsage,
  speechCredits,
  type DemoFigures,
  type RecentTicket,
  type SpeechCredit,
  type TicketStats,
} from "@/app/components/founder/client-portfolio-model";

/**
 * The sections of one client, laid out as a dashboard: Agent, Support and Support Feedback, Credit and Usage, Module Usage, TTS and STT
 * allocation, and Telephone Provider. The Client Portfolio page shows them for the client picked in the header, and the All clients list shows
 * them in an open card. The client's name is not repeated here, because the header picker already shows it. Each reads only what the page
 * already loaded.
 */

export type Tone = "green" | "amber" | "blue" | "violet" | "muted";
export const TONE: Record<Tone, string> = {
  green: "bg-[#DFF4E8] text-[#1B7A47]",
  amber: "bg-[#FDF1D6] text-[#9A5B00]",
  blue: "bg-[#E2EDFD] text-[#2F63C0]",
  violet: "bg-[#EFE6FD] text-[#6B3FC9]",
  muted: "bg-[#EEF3F0] text-ink-muted",
};

const TONE_TEXT: Record<Tone, string> = {
  green: "text-[#1B7A47]",
  amber: "text-[#9A5B00]",
  blue: "text-[#2F63C0]",
  violet: "text-[#6B3FC9]",
  muted: "text-ink-muted",
};

/** What a section needs of a client's detail: the detail itself (or "loading") and a way to read it again after an error. */
export interface DetailProps {
  detail: ClientDetail | "loading";
  onRetryDetail: () => void;
}

export interface SupportProps {
  /** The client's ticket counts, or null while the ticket list loads or when it failed (see ticketsError). */
  tickets: TicketStats | null;
  ticketsError: string | null;
  ticketsLoading: boolean;
  onRetryTickets: () => void;
  /** The client's newest tickets, with their subjects. */
  recent: RecentTicket[];
}

type WithClass = { className?: string };

const DASH = "\u2013";

/** A number with its icon and label. A missing number is a dash: the page never shows a zero it does not know. */
export function Tile({ icon: Icon, label, value, tone = "muted", hint, className }: { icon: LucideIcon; label: string; value: string | number | null; tone?: Tone; hint?: string } & WithClass) {
  return (
    <div title={hint} className={cn("flex min-w-[104px] flex-1 items-center gap-3 rounded-xl border border-[#E3EFE8] bg-white/80 px-3 py-2.5", className)}>
      <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full", value === null ? TONE.muted : TONE[tone])}>
        <Icon size={17} strokeWidth={2} aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className={cn("block font-display text-[20px] font-bold leading-none", value === null ? TONE_TEXT.muted : "text-ink")}>{value ?? DASH}</span>
        <span className="mt-1 block text-[12.5px] leading-tight text-ink-muted">{label}</span>
      </span>
    </div>
  );
}

/** A plain number with its label above, no box. Used where the dashboard shows a row of figures with thin rules between them. */
function Figure({ label, value, tone = "muted", hint, bold, align = "left" }: { label: string; value: string | number | null; tone?: Tone; hint?: string; bold?: boolean; align?: "left" | "center" | "right" }) {
  return (
    <div className={cn("min-w-0 flex-1 px-4 first:pl-0 last:pr-0", align === "center" ? "text-center" : align === "right" ? "text-right" : "text-left")} title={hint}>
      <p className={cn("leading-tight", bold ? "text-[13px] font-bold text-ink" : "text-[12.5px] text-ink-muted")}>{label}</p>
      <p className={cn("mt-1.5 font-display text-[24px] font-bold leading-none", value === null ? TONE_TEXT.muted : TONE_TEXT[tone])}>{value ?? DASH}</p>
    </div>
  );
}

function FigureRow({ children }: { children: ReactNode }) {
  return <div className="flex divide-x divide-[#DCEBE2]">{children}</div>;
}

/** A group title inside a card: Config, Agent Overview, Tickets Raised. */
function Group({ title, children, className }: { title: string; children: ReactNode } & WithClass) {
  return (
    <div className={cn("min-w-0", className)}>
      <h4 className="mb-2 text-[15px] font-bold tracking-[-0.01em] text-ink">{title}</h4>
      <div className="flex flex-wrap gap-2.5">{children}</div>
    </div>
  );
}

/** What the API does not hold. Said once, plainly, in place of a number. */
export function Unavailable({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-[12.5px] leading-snug text-ink-muted">
      <CircleAlert size={14} className="mt-px shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/** A quiet line on a pale band, as in the dashboard ("This client has not raised a ticket."). */
function Note({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 rounded-xl bg-[#EAF5EF] px-3.5 py-2.5 text-[13px] text-ink">
      <Info size={15} className="shrink-0 text-[#1E9E5A]" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function CardLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#E4F5EB] px-3.5 py-1.5 text-[13px] font-semibold text-[#1B7A47] hover:bg-[#D6EFE0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E9E5A]">
      {children}
      <ArrowRight size={14} aria-hidden="true" />
    </Link>
  );
}

/** A section card: white, a white border, a soft shadow, the glass icon tile, a title and a one-line hint, and an optional link at the right. */
export function SectionCard({ icon: Icon, title, hint, action, className, spread, children }: { icon: LucideIcon; title: string; hint?: string; action?: ReactNode; /** When the card is taller than its content, share the spare height between the parts of the card instead of leaving it at the bottom. */ spread?: boolean; children?: ReactNode } & WithClass) {
  return (
    <section aria-label={title} className={cn("flex min-w-0 flex-col rounded-[22px] border border-white bg-white/75 p-4 shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff] sm:p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3.5">
          <span className="glass-tile flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-[#1E9E5A]">
            <Icon size={21} strokeWidth={2} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-[17px] font-bold tracking-[-0.015em] text-ink">{title}</h3>
            {hint && <p className="mt-0.5 text-[13px] leading-snug text-ink-muted">{hint}</p>}
          </div>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children && <div className={cn("mt-4 flex min-w-0 flex-1 flex-col gap-4", spread && "justify-evenly")}>{children}</div>}
    </section>
  );
}

export function Skeleton() {
  return (
    <div role="status" aria-busy="true" className="space-y-3">
      <div className="h-4 w-1/3 animate-pulse rounded bg-[#DCEBE2] motion-reduce:animate-none" />
      <div className="flex gap-2">
        <div className="h-14 flex-1 animate-pulse rounded-xl bg-[#E6F1EA] motion-reduce:animate-none" />
        <div className="h-14 flex-1 animate-pulse rounded-xl bg-[#E6F1EA] motion-reduce:animate-none" />
        <div className="h-14 flex-1 animate-pulse rounded-xl bg-[#E6F1EA] motion-reduce:animate-none" />
      </div>
      <div className="h-4 w-2/3 animate-pulse rounded bg-[#DCEBE2] motion-reduce:animate-none" />
    </div>
  );
}

export function PartError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const t = useT();
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl bg-status-danger-bg px-3 py-2.5 text-[13px] text-status-danger-text">
      <span className="min-w-0 flex-1">{message}</span>
      <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 rounded-lg border border-current px-2.5 py-1 text-[12.5px] font-semibold hover:bg-white/60">
        <RefreshCw size={12} aria-hidden="true" />
        {t("founder.portfolio.retry", "Try again")}
      </button>
    </div>
  );
}

/** One call's body: the skeleton while the client's detail loads, the error of this call if it failed, or the content. */
export function Body<T>({ detail, pick, onRetry, children }: { detail: ClientDetail | "loading"; pick: (d: ClientDetail) => Part<T>; onRetry: () => void; children: (data: T) => ReactNode }) {
  if (detail === "loading") return <Skeleton />;
  const part = pick(detail);
  return part.ok ? <>{children(part.data)}</> : <PartError message={part.error} onRetry={onRetry} />;
}

/**
 * The lists in the Agent and Support cards keep a fixed height. More rows than fit scroll inside the list, so a client with many
 * providers or tickets never makes the card taller. Each height is a whole number of rows plus half a row, so a longer list shows
 * that it goes on. A credit row is 41 px.
 */
const SCROLL = "overflow-y-auto overscroll-contain scrollbar-thin focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1E9E5A]";
const SCROLL_LIST = `absolute inset-0 pr-1 ${SCROLL}`;

/** The box a provider list scrolls in. It is at least 184 px tall and takes any height the card has to spare, so the card never ends in a blank strip; its rows never make the card taller. */
function ListBox({ children }: { children: ReactNode }) {
  return <div className="relative min-h-[184px] flex-1">{children}</div>;
}

export function CreditRow({ name, value, unit, note }: { name: string; value: string; unit?: string; note?: string }) {
  return (
    <li className="flex items-center justify-between gap-3 border-b border-[#E3EFE8] py-1.5 text-[13.5px] last:border-0">
      <span className="flex min-w-0 items-center gap-2.5 text-ink" title={name}>
        <ProviderBadge name={name} />
        <span className="min-w-0 truncate">{name}{note && <span className="ml-1.5 text-[12px] text-ink-muted">{note}</span>}</span>
      </span>
      {unit ? (
        <span className="shrink-0 text-right leading-tight">
          <span className="block font-semibold text-ink">{value}</span>
          <span className="block text-[11.5px] text-ink-muted">{unit}</span>
        </span>
      ) : (
        <span className="shrink-0 font-semibold text-ink">{value}</span>
      )}
    </li>
  );
}

/** The small "View Details" link at the right of a panel or sub-section heading. */
function ViewDetailsLink({ href }: { href: string }) {
  const t = useT();
  return (
    <Link href={href} className="inline-flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-1 text-[13px] font-semibold text-[#1B7A47] hover:bg-[#E4F5EB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1E9E5A]">
      {t("founder.portfolio.viewDetails", "View Details")}
      <ArrowRight size={14} aria-hidden="true" />
    </Link>
  );
}

/** A panel inside the Agent Section: a round icon, a title and a link at the right. */
function Panel({ icon: Icon, title, link, children }: { icon: LucideIcon; title: string; link?: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-white bg-white/60 p-3.5 shadow-[0_4px_14px_rgba(41,123,85,0.06)]">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h4 className="flex min-w-0 items-center gap-2.5 text-[16px] font-bold tracking-[-0.01em] text-ink">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E4F5EB] text-[#1E9E5A]">
            <Icon size={16} strokeWidth={2.1} aria-hidden="true" />
          </span>
          <span className="truncate">{title}</span>
        </h4>
        {link && <ViewDetailsLink href={link} />}
      </div>
      {children}
    </div>
  );
}

/** One limit: a round icon, the number and its label. */
function LimitTile({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-[#E6DFF8] bg-gradient-to-r from-white/90 to-[#F4EFFD] px-3.5 py-3">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#EFE6FD] text-[#6B3FC9]">
        <Icon size={22} strokeWidth={1.9} aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block font-display text-[28px] font-bold leading-none text-ink">{value}</span>
        <span className="mt-1 block text-[13px] text-ink-muted">{label}</span>
      </span>
    </div>
  );
}

/** The agents as one ring (the active share in the middle) with a legend: Active and Inactive with their share, and the Total under a rule. */
function AgentRing({ agents }: { agents: DemoFigures["agents"] | null }) {
  const t = useT();
  const R = 40;
  const C = 2 * Math.PI * R;
  const total = agents?.total ?? 0;
  const activeShare = agents && total > 0 ? agents.active / total : 0;
  const inactiveShare = agents && total > 0 ? agents.inactive / total : 0;
  const percent = (n: number) => (total > 0 ? `${Math.round((n / total) * 100)}%` : DASH);
  const rows: { dot: string; label: string; value: number | null; share: string }[] = [
    { dot: "bg-[#1FBF84]", label: t("founder.portfolio.active", "Active"), value: agents ? agents.active : null, share: agents ? percent(agents.active) : DASH },
    { dot: "bg-[#F5B83D]", label: t("founder.portfolio.inactive", "Inactive"), value: agents ? agents.inactive : null, share: agents ? percent(agents.inactive) : DASH },
  ];
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-4 py-1 sm:justify-start">
      <div className="relative h-[136px] w-[136px] shrink-0">
        <svg viewBox="0 0 100 100" role="img" aria-label={agents ? `${agents.active} ${t("founder.portfolio.active", "Active")}, ${agents.inactive} ${t("founder.portfolio.inactive", "Inactive")}` : t("founder.portfolio.agentsNone", "No agent counts")} className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r={R} fill="none" stroke="#E3EFE8" strokeWidth="10" />
          <circle cx="50" cy="50" r={R} fill="none" stroke="#F5B83D" strokeWidth="10" strokeDasharray={`${C * inactiveShare} ${C}`} strokeDashoffset={-C * activeShare} />
          <circle cx="50" cy="50" r={R} fill="none" stroke="#1FBF84" strokeWidth="10" strokeDasharray={`${C * activeShare} ${C}`} />
        </svg>
        <span className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-[28px] font-bold leading-none text-ink">{agents && total > 0 ? `${Math.round(activeShare * 100)}%` : DASH}</span>
          <span className="mt-1 text-[12px] text-ink-muted">{t("founder.portfolio.active", "Active")}</span>
        </span>
      </div>
      <div className="min-w-[200px] flex-1 sm:max-w-[320px]">
        <ul className="divide-y divide-[#E3EFE8]">
          {rows.map((r) => (
            <li key={r.label} className="flex items-center gap-3 py-2.5 text-[14px]">
              <span aria-hidden="true" className={cn("h-3 w-3 shrink-0 rounded-full", r.dot)} />
              <span className="flex-1 text-ink">{r.label}</span>
              <span className="w-10 text-right text-[12.5px] text-ink-muted">{r.share}</span>
              <span className="w-10 text-right font-display text-[18px] font-bold leading-none text-ink">{r.value === null ? DASH : formatCount(r.value)}</span>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-3 border-t-2 border-[#D5E6DC] pt-2.5 text-[14px]">
          <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full bg-[#8B5CF6]" />
          <span className="flex-1 font-semibold text-ink">{t("founder.portfolio.total", "Total")}</span>
          <span className="w-10 text-right font-display text-[18px] font-bold leading-none text-ink">{agents ? formatCount(agents.total) : DASH}</span>
        </div>
      </div>
    </div>
  );
}

function CategoryTile({ icon: Icon, name, text, value, tint, circle }: { icon: LucideIcon; name: string; text: string; value: number | null; tint: string; circle: string }) {
  return (
    <div className={cn("flex min-w-[180px] flex-1 items-center gap-4 rounded-2xl px-4 py-3.5", tint)}>
      <span className={cn("flex h-14 w-14 shrink-0 items-center justify-center rounded-full", circle)}>
        <Icon size={26} strokeWidth={2} aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block font-display text-[26px] font-bold leading-none text-ink">{value === null ? DASH : formatCount(value)}</span>
        <span className="mt-1 block text-[15px] font-semibold text-ink">{name}</span>
        <span className="block text-[12.5px] leading-snug text-ink-muted">{text}</span>
      </span>
    </div>
  );
}

/** Agent Section: the limits set for the client, how many agents it has, and their split. The agents are not readable by the Super Admin, so their counts are dashes. */
export function AgentSection({ detail, onRetryDetail, className, demo }: DetailProps & WithClass & { demo?: DemoFigures }) {
  const t = useT();
  const agents = demo?.agents ?? null;
  return (
    <SectionCard icon={Bot} title={t("founder.portfolio.agent", "Agent Section")} hint={t("founder.portfolio.agentHint", "Agent limits and the credits given to this client.")} className={className}>
      <Panel icon={Settings} title={t("founder.portfolio.config", "Config")} link={SUPER_ADMIN_AGENT_STUDIO_PATH}>
        <Body detail={detail} pick={(x) => x.agentConfig} onRetry={onRetryDetail}>
          {(c) => (
            <div className="flex flex-col gap-2.5">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <LimitTile
                icon={Users}
                label={t("founder.portfolio.maxAgents", "Agents allowed")}
                value={formatCount(c.max_agents)}
              />
              <LimitTile
                icon={Layers}
                label={t("founder.portfolio.maxVersions", "Versions per agent")}
                value={formatCount(c.max_versions_per_agent)}
              />
              </div>
              {!c.configured && <p className="text-[12.5px] text-ink-muted">{t("founder.portfolio.defaultsNote", "No limits saved for this client yet. The defaults apply.")}</p>}
            </div>
          )}
        </Body>
      </Panel>

      <Panel icon={Headset} title={t("founder.portfolio.overview", "Agent Overview")} link={SUPER_ADMIN_AGENT_STUDIO_PATH}>
        <AgentRing agents={agents} />
      </Panel>

      <Panel icon={LayoutGrid} title={t("founder.portfolio.categoryWise", "Category Wise")}>
        <div className="flex flex-wrap gap-2.5">
          <CategoryTile icon={Download} name={t("founder.portfolio.inbound", "Inbound")} text={t("founder.portfolio.inboundText", "Agents that answer incoming calls")} value={agents ? agents.inbound : null} tint="bg-gradient-to-r from-[#E6F7EE] to-[#CDEFDD]" circle="bg-white/80 text-[#1B7A47]" />
          <CategoryTile icon={Upload} name={t("founder.portfolio.outbound", "Outbound")} text={t("founder.portfolio.outboundText", "Agents that place calls")} value={agents ? agents.outbound : null} tint="bg-gradient-to-r from-[#EAF1FE] to-[#D3E2FB]" circle="bg-white/80 text-[#2F63C0]" />
        </div>
      </Panel>

      {!demo && <Unavailable>{t("founder.portfolio.agentsUnavailable", "Agent counts are not available to the Super Admin yet. The Super Admin API has no agent endpoint.")}</Unavailable>}
      <CreditPanel detail={detail} onRetryDetail={onRetryDetail} demo={demo} />
    </SectionCard>
  );
}

const dateOf = (iso: string) => (Number.isNaN(Date.parse(iso)) ? null : new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }));

/** The colour of a ticket's status. A status this page does not know counts as Active, like the counts above. */
const TICKET_STATUS_TONE: Record<string, string> = {
  open: TONE.amber,
  "in-progress": TONE.amber,
  "waiting-on-client": TONE.violet,
  resolved: TONE.green,
  closed: TONE.green,
};

function ticketStatusLabel(status: string, t: (key: string, fallback: string) => string): string {
  switch (status) {
    case "open":
      return t("founder.portfolio.stOpen", "Open");
    case "in-progress":
      return t("founder.portfolio.stProgress", "In progress");
    case "waiting-on-client":
      return t("founder.portfolio.stWaiting", "Waiting on client");
    case "resolved":
      return t("founder.portfolio.stResolved", "Resolved");
    case "closed":
      return t("founder.portfolio.stClosed", "Closed");
    default:
      return status;
  }
}

/** Tickets as one picture: how many were raised, the resolved share, and a bar split into Active, Pending and Resolved with a legend under it. */
function TicketFlow({ tickets }: { tickets: TicketStats }) {
  const t = useT();
  const total = tickets.raised;
  const share = (n: number) => (total > 0 ? n / total : 0);
  const pct = (n: number) => (total > 0 ? `${Math.round(share(n) * 100)}%` : DASH);
  const parts = [
    { key: "active", label: t("founder.portfolio.activeTickets", "Active"), hint: t("founder.portfolio.activeHint", "Open or in progress"), n: tickets.active, bar: "bg-[#F5B83D]", dot: "bg-[#F5B83D]" },
    { key: "pending", label: t("founder.portfolio.pending", "Pending"), hint: t("founder.portfolio.pendingHint", "Waiting on the client"), n: tickets.pending, bar: "bg-[#8B5CF6]", dot: "bg-[#8B5CF6]" },
    { key: "resolved", label: t("founder.portfolio.resolvedNow", "Resolved"), hint: t("founder.portfolio.resolvedHint", "Resolved or closed"), n: tickets.resolved, bar: "bg-[#1FBF84]", dot: "bg-[#1FBF84]" },
  ];
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <p className="font-display text-[34px] font-bold leading-none text-ink">{formatCount(total)}</p>
          <p className="mt-1 text-[13px] text-ink-muted">{t("founder.portfolio.raised", "Tickets Raised")}</p>
        </div>
        <p className="inline-flex items-center gap-2 rounded-full bg-[#DFF4E8] px-3.5 py-1.5 text-[13px] font-semibold text-[#1B7A47]" title={t("founder.portfolio.resolvedHint", "Resolved or closed")}>
          <CircleCheck size={15} aria-hidden="true" />
          {pct(tickets.resolved)} {t("founder.portfolio.resolvedWord", "resolved")}
        </p>
      </div>
      <div role="img" aria-label={parts.map((p) => `${p.label} ${p.n}`).join(", ")} className="mt-3.5 flex h-3 overflow-hidden rounded-full bg-[#E3EFE8]">
        {parts.map((p) => (p.n > 0 ? <span key={p.key} className={cn("h-full", p.bar)} style={{ width: `${share(p.n) * 100}%` }} /> : null))}
      </div>
      <dl className="mt-4 grid grid-cols-3 divide-x divide-[#E3EFE8]">
        {parts.map((p) => (
          <div key={p.key} title={p.hint} className="px-3 first:pl-0 last:pr-0">
            <dt className="flex items-center gap-2 text-[13px] text-ink-muted">
              <span aria-hidden="true" className={cn("h-2.5 w-2.5 shrink-0 rounded-full", p.dot)} />
              {p.label}
            </dt>
            <dd className="mt-1.5 flex items-baseline gap-2">
              <span className="font-display text-[24px] font-bold leading-none text-ink">{formatCount(p.n)}</span>
              <span className="text-[12.5px] text-ink-muted">{pct(p.n)}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Support Section: tickets raised and where they stand. */
export function SupportSection({ tickets, ticketsError, ticketsLoading, onRetryTickets, recent, className }: SupportProps & WithClass) {
  const t = useT();
  return (
    <SectionCard
      spread
      icon={Headset}
      title={t("founder.portfolio.support", "Support Section")}
      hint={t("founder.portfolio.supportHint", "Tickets this client raised and where they stand.")}
      className={className}
      action={<CardLink href={SUPER_ADMIN_SUPPORT_TICKETS_PATH}>{t("founder.portfolio.openTickets", "Open Tickets")}</CardLink>}
    >
      {ticketsLoading ? (
        <Skeleton />
      ) : ticketsError || !tickets ? (
        <PartError message={ticketsError ?? t("founder.portfolio.ticketsFailed", "Could not load the tickets.")} onRetry={onRetryTickets} />
      ) : (
        <>
          <TicketFlow tickets={tickets} />
          {tickets.raised === 0 && <Note>{t("founder.portfolio.noTickets", "This client has not raised a ticket.")}</Note>}
          {recent.length > 0 && (
            <div>
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <h4 className="text-[15px] font-bold tracking-[-0.01em] text-ink">{t("founder.portfolio.latestTickets", "Latest Tickets")}</h4>
                <span className="shrink-0 text-[12.5px] text-ink-muted">
                  {tickets.raised > recent.length
                    ? t("founder.portfolio.latestOf", "Newest {n} of {total}").replace("{n}", String(recent.length)).replace("{total}", String(tickets.raised))
                    : t("founder.portfolio.latestAll", "All {total}").replace("{total}", String(tickets.raised))}
                </span>
              </div>
              <ul className="divide-y divide-[#E3EFE8] rounded-xl border border-[#E3EFE8] bg-white/80">
                {recent.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3.5 py-2.5">
                    <div className="min-w-0 flex-1 basis-[200px]">
                      <p className="truncate text-[13.5px] font-semibold text-ink" title={r.title}>{r.title}</p>
                      <p className="mt-0.5 text-[12px] text-ink-muted">#{r.id}{dateOf(r.date) && ` \u00b7 ${dateOf(r.date)}`}</p>
                    </div>
                    <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold", TICKET_STATUS_TONE[r.status] ?? TONE.amber)}>{ticketStatusLabel(r.status, t)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </SectionCard>
  );
}

type CreditTab = "llm" | "tts" | "stt";

/** Per tab: its icon, its accent colour (icon on the active tab), and the label and one-line note under the switch. */
const CREDIT_TABS: { key: CreditTab; icon: LucideIcon; accent: string }[] = [
  { key: "llm", icon: Coins, accent: "text-[#1E9E5A]" },
  { key: "tts", icon: Volume2, accent: "text-[#2F63C0]" },
  { key: "stt", icon: Mic, accent: "text-[#6B3FC9]" },
];

/** The total of the amounts a client holds, when they all share one unit (a mixed list has no sensible total). */
function speechTotal(rows: SpeechCredit[]): { value: string; unit: string } | null {
  if (rows.length === 0) return null;
  const unit = rows[0].unit ?? "";
  if (rows.some((r) => (r.unit ?? "") !== unit)) return null;
  const sum = rows.reduce((total, r) => total + (Number(r.amount) || 0), 0);
  return { value: formatAmount(String(sum)), unit };
}

/**
 * Credit and Usage: what the client was given, in three views behind one switch: LLM tokens, TTS credits and STT minutes.
 * One list is on screen at a time, at the same fixed height, so the three never crowd each other. What the client used and
 * has left is not stored in the Super Admin, so those figures come only with demo data.
 */
function CreditPanel({ detail, onRetryDetail, demo }: DetailProps & { demo?: DemoFigures }) {
  const t = useT();
  const [tab, setTab] = useState<CreditTab>("llm");
  const base = useId();
  const labels: Record<CreditTab, { name: string; note: string; none: string }> = {
    llm: { name: "LLM", note: t("founder.portfolio.llmNote", "Language model tokens given to this client."), none: t("founder.portfolio.noLlm", "No LLM provider is given to this client.") },
    tts: { name: "TTS", note: t("founder.portfolio.ttsNote", "Text to speech credits given to this client."), none: t("founder.portfolio.noTts", "No TTS provider is given to this client.") },
    stt: { name: "STT", note: t("founder.portfolio.sttNote", "Speech to text minutes given to this client."), none: t("founder.portfolio.noStt", "No STT provider is given to this client.") },
  };
  const count = (key: CreditTab): number | null => {
    if (detail === "loading") return null;
    if (key === "llm") return detail.llm.ok ? detail.llm.data.providers.length : null;
    const part = key === "tts" ? detail.tts : detail.stt;
    return part.ok ? speechCredits(part.data).length : null;
  };
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = CREDIT_TABS.findIndex((x) => x.key === tab);
    const next = e.key === "ArrowRight" ? (i + 1) % 3 : e.key === "ArrowLeft" ? (i + 2) % 3 : e.key === "Home" ? 0 : e.key === "End" ? 2 : -1;
    if (next < 0) return;
    e.preventDefault();
    setTab(CREDIT_TABS[next].key);
    document.getElementById(`${base}-${CREDIT_TABS[next].key}`)?.focus();
  };
  const L = labels[tab];

  return (
    <div className="flex min-w-0 flex-1 flex-col rounded-2xl border border-white bg-white/60 p-3.5 shadow-[0_4px_14px_rgba(41,123,85,0.06)]">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h4 className="flex min-w-0 items-center gap-2.5 text-[16px] font-bold tracking-[-0.01em] text-ink">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E4F5EB] text-[#1E9E5A]">
            <Coins size={16} strokeWidth={2.1} aria-hidden="true" />
          </span>
          <span className="truncate">{t("founder.portfolio.creditTitle", "Credit and Usage")}</span>
        </h4>
        <ViewDetailsLink href={SUPER_ADMIN_TOKENS_PATH} />
      </div>

      <div role="tablist" aria-label={t("founder.portfolio.creditTitle", "Credit and Usage")} onKeyDown={move} className="grid grid-cols-3 gap-1 rounded-xl bg-[#E6F1EB] p-1">
        {CREDIT_TABS.map(({ key, icon: Icon, accent }) => {
          const on = key === tab;
          const n = count(key);
          return (
            <button
              key={key}
              id={`${base}-${key}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={`${base}-panel`}
              tabIndex={on ? 0 : -1}
              onClick={() => setTab(key)}
              className={cn(
                "flex items-center justify-center gap-2 rounded-lg px-2 py-2 text-[14px] font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1E9E5A]",
                on ? "bg-white text-ink shadow-[0_2px_8px_rgba(19,43,32,0.12)]" : "text-ink-muted hover:bg-white/50 hover:text-ink"
              )}
            >
              <Icon size={16} strokeWidth={2.1} aria-hidden="true" className={on ? accent : undefined} />
              {labels[key].name}
              {n !== null && <span className={cn("rounded-full px-1.5 text-[11.5px] font-semibold", on ? "bg-[#EAF3EE] text-ink-muted" : "bg-white/60 text-ink-muted")}>{n}</span>}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-${tab}`} className="mt-3 flex min-h-0 flex-1 flex-col gap-3">
        <p className="text-[12.5px] text-ink-muted">{L.note}</p>
        {tab === "llm" ? (
          <Body detail={detail} pick={(x) => x.llm} onRetry={onRetryDetail}>
            {(llm) => {
              const { rows, totalTokens } = llmCredits(llm.providers);
              return (
                <>
                  <FigureRow>
                    <Figure bold align="left" label={t("founder.portfolio.allocated", "LLM Tokens Allocated")} value={rows.length ? formatCompactIn(totalTokens) : null} tone="green" hint={formatCount(totalTokens)} />
                    <Figure bold align="center" label={t("founder.portfolio.used", "Used")} value={demo && rows.length ? formatCompactIn(demo.credits.used) : null} tone="amber" hint={demo ? formatCount(demo.credits.used) : undefined} />
                    <Figure bold align="right" label={t("founder.portfolio.remaining", "Remaining")} value={demo && rows.length ? formatCompactIn(demo.credits.remaining) : null} tone="blue" hint={demo ? formatCount(demo.credits.remaining) : undefined} />
                  </FigureRow>
                  {rows.length === 0 ? (
                    <p className="text-[13px] text-ink-muted">{L.none}</p>
                  ) : (
                    <ListBox>
                    <ul tabIndex={0} aria-label={L.name} className={SCROLL_LIST}>
                      {rows.map((r) => (
                        <CreditRow key={r.name} name={r.name} value={`${formatCount(r.tokens)} ${t("founder.portfolio.tokens", "tokens")}`} note={`${r.models} ${r.models === 1 ? t("founder.portfolio.model", "model") : t("founder.portfolio.models", "models")}`} />
                      ))}
                    </ul>
                    </ListBox>
                  )}
                </>
              );
            }}
          </Body>
        ) : (
          <Body detail={detail} pick={(x) => (tab === "tts" ? x.tts : x.stt)} onRetry={onRetryDetail}>
            {(all) => {
              const rows = speechCredits(all);
              const total = speechTotal(rows);
              return (
                <>
                  <FigureRow>
                    <Figure bold label={t("founder.portfolio.providersGiven", "Providers given")} value={rows.length ? rows.length : null} tone={tab === "tts" ? "blue" : "violet"} />
                    <Figure bold align="right" label={t("founder.portfolio.totalGiven", "Total given")} value={total ? `${total.value}${total.unit ? ` ${total.unit}` : ""}` : null} tone={tab === "tts" ? "blue" : "violet"} />
                  </FigureRow>
                  {rows.length === 0 ? (
                    <p className="text-[13px] text-ink-muted">{L.none}</p>
                  ) : (
                    <ListBox>
                    <ul tabIndex={0} aria-label={L.name} className={SCROLL_LIST}>
                      {rows.map((r) => (
                        <CreditRow key={r.name} name={r.name} value={`${formatAmount(r.amount)}${r.unit ? ` ${r.unit}` : ""}`} />
                      ))}
                    </ul>
                    </ListBox>
                  )}
                </>
              );
            }}
          </Body>
        )}
        {tab === "llm" && !demo && <Unavailable>{t("founder.portfolio.usageUnavailable", "Credits used and remaining are not stored in the Super Admin. They stay blank until usage is reported to it.")}</Unavailable>}
      </div>
    </div>
  );
}

/** A ring with the share of modules in use, and the count in the middle. */
function Donut({ used, total, label }: { used: number; total: number; label: string }) {
  const R = 44;
  const C = 2 * Math.PI * R;
  const share = total > 0 ? Math.min(1, used / total) : 0;
  return (
    <div className="relative flex h-[128px] w-[128px] shrink-0 items-center justify-center">
      <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0 h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={R} fill="none" stroke="#DCEFE3" strokeWidth="9" />
        <circle cx="50" cy="50" r={R} fill="none" stroke="#1E9E5A" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${C * share} ${C}`} />
      </svg>
      <div className="text-center">
        <p className="font-display text-[22px] font-bold leading-none text-ink">{used} / {total}</p>
        <p className="mt-1 text-[11.5px] text-ink-muted">{label}</p>
      </div>
    </div>
  );
}

/** Module Usage: the modules the client has, with the level (Edit or View). */
export function ModulesSection({ detail, onRetryDetail, className }: DetailProps & WithClass) {
  const t = useT();
  return (
    <SectionCard
      icon={Blocks}
      title={t("founder.portfolio.modules", "Module Usage")}
      hint={t("founder.portfolio.modulesHint", "The modules this client can use, and at what level.")}
      className={className}
      action={<CardLink href={SUPER_ADMIN_MODULES_PATH}>{t("founder.portfolio.viewModules", "View Modules")}</CardLink>}
    >
      <Body detail={detail} pick={(x) => x.modules} onRetry={onRetryDetail}>
        {(m) => {
          const u = moduleUsage(m.pages);
          return (
            <>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                <Donut used={u.enabled} total={u.total} label={t("founder.portfolio.modulesUsedShort", "Modules Used")} />
                <div className="flex min-w-[220px] flex-1 flex-wrap gap-2.5">
                  <Tile icon={SquarePen} tone="blue" label={t("founder.portfolio.canEdit", "Can Edit")} value={u.editable} className="bg-[#EEF4FE]" />
                  <Tile icon={Eye} tone="amber" label={t("founder.portfolio.viewOnly", "View Only")} value={u.viewOnly} className="bg-[#FEF7E6]" />
                </div>
              </div>
              {!m.has_admin && <p className="text-[12.5px] text-ink-muted">{t("founder.portfolio.noAdminYet", "This client has no admin user yet, so nothing can be used.")}</p>}
              <Group title={t("founder.portfolio.whichModules", "Modules this client uses")}>
                {u.used.length === 0 ? (
                  <p className="text-[13px] text-ink-muted">{t("founder.portfolio.noModules", "No module is enabled.")}</p>
                ) : (
                  <ul className="flex flex-wrap gap-1.5">
                    {u.used.map((x) => (
                      <li key={x.key} className={cn("rounded-full px-3 py-1 text-[12.5px] font-semibold", x.level === "edit" ? "bg-[#DFF4E8] text-[#1B7A47]" : "bg-[#FDF1D6] text-[#9A5B00]")}>
                        {x.name}
                        <span className="ml-1 font-normal opacity-80">
                          {x.level === "edit" ? t("founder.portfolio.edit", "Edit") : t("founder.portfolio.view", "View")}
                          {x.capped > 0 && ` · ${x.capped} ${t("founder.portfolio.capped", "limited")}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Group>
            </>
          );
        }}
      </Body>
    </SectionCard>
  );
}

/** Telephone Provider: the carriers the client calls through, with its concurrent calls and numbers on each. */
export function TelephonySection({ detail, onRetryDetail, className }: DetailProps & WithClass) {
  const t = useT();
  return (
    <SectionCard
      icon={PhoneCall} title={t("founder.portfolio.telephony", "Telephone Provider")} hint={t("founder.portfolio.telephonyHint", "The carriers this client calls through.")} className={className}>
      <Body detail={detail} pick={(x) => x.telephony} onRetry={onRetryDetail}>
        {(tel) => {
          const use = carriersInUse(tel.carriers);
          if (use.length === 0) return <Note>{t("founder.portfolio.noCarrier", "This client uses no telephone provider yet.")}</Note>;
          return (
            <ul className="divide-y divide-[#E3EFE8]">
              {use.map((c) => (
                <li key={c.providerId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-[13.5px] first:pt-0 last:pb-0">
                  <span className="flex min-w-0 items-center gap-2.5 font-semibold text-ink">
                    <ProviderBadge name={c.name} />
                    <span>{c.name}</span>
                    {c.carrierOff && <span className="rounded-full bg-status-danger-bg px-2 py-0.5 text-[11.5px] font-semibold text-status-danger-text">{t("founder.portfolio.carrierOff", "Provider off")}</span>}
                  </span>
                  <span className="text-ink-muted">
                    {formatCount(c.allowed)} {t("founder.portfolio.concurrent", "concurrent calls")} · {c.numbersOn}/{c.numbers} {c.numbers === 1 ? t("founder.portfolio.number", "number on") : t("founder.portfolio.numbers", "numbers on")}
                  </span>
                </li>
              ))}
            </ul>
          );
        }}
      </Body>
    </SectionCard>
  );
}

/** The four sections of one client: Agent Section (with Credit and Usage, TTS and STT inside it), Module Usage, Telephone Provider and Support Section. */
export function ClientDashboard({ detail, onRetryDetail, demo, ...support }: DetailProps & SupportProps & { demo?: DemoFigures }) {
  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
      <AgentSection detail={detail} onRetryDetail={onRetryDetail} demo={demo} className="h-full" />
      <div className="flex min-w-0 flex-col gap-3">
        <ModulesSection detail={detail} onRetryDetail={onRetryDetail} />
        <TelephonySection detail={detail} onRetryDetail={onRetryDetail} />
        <SupportSection {...support} className="flex-1" />
      </div>
    </div>
  );
}
