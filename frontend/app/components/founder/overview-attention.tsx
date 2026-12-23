"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, CircleCheck, TriangleAlert } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import {
  SUPER_ADMIN_AUDIT_LOGS_PATH,
  SUPER_ADMIN_MANAGE_TENANTS_PATH,
  SUPER_ADMIN_SETTINGS_PATH,
  SUPER_ADMIN_SUPPORT_TICKETS_PATH,
  SUPER_ADMIN_TELEPHONY_PATH,
  SUPER_ADMIN_TOKENS_PATH,
} from "@/app/common/lib/routes";
import { cn } from "@/app/common/lib/utils";
import { fmt, timeAgo, type TFn } from "@/app/components/dashboard/widgets";
import { OUTCOME_LABEL, OUTCOME_TONE } from "@/app/components/audit/audit-view";
import { formatCount } from "@/app/components/founder/client-portfolio-model";
import type { AuditWindow } from "@/app/components/founder/overview-api";
import {
  AUDIT_WINDOW_DAYS,
  POOL_WARN_PCT,
  STALE_TICKET_DAYS,
  attentionTally,
  type AttentionArea,
  type AttentionItem,
  type AttentionKind,
  type NumbersSummary,
  type ProviderSummary,
  type Severity,
  type TelephonySummary,
  type TenantSummary,
  type TicketBrief,
  type TicketSummary,
} from "@/app/components/founder/overview-model";
import { Donut, HBars, type DonutSegment } from "@/app/components/founder/overview-charts";
import { PRIORITY_LABEL, PRIORITY_TONE, PROVIDER_STATE, cap, pl } from "@/app/components/founder/overview-sections";
import { EmptyNote, Figure, Pill, SubHead, TONE_FILL, type Tone } from "@/app/components/founder/overview-ui";

// ============================================================================================================
// Attention: what needs the founder's eye, with a filter by area
// ============================================================================================================

const SEVERITY: Record<Severity, { tone: Tone; label: string; key: string }> = {
  high: { tone: "red", label: "Critical", key: "founder.overview.sev.critical" },
  medium: { tone: "amber", label: "Medium", key: "founder.overview.sev.medium" },
  low: { tone: "blue", label: "Low", key: "founder.overview.sev.low" },
};

const AREA_LABEL: Record<AttentionItem["area"], { key: string; label: string }> = {
  support: { key: "founder.overview.area.support", label: "Support" },
  clients: { key: "founder.overview.area.clients", label: "Clients" },
  ai: { key: "founder.overview.area.ai", label: "AI services" },
  telephony: { key: "founder.overview.area.telephony", label: "Telephony" },
  audit: { key: "founder.overview.area.audit", label: "Audit" },
};

const ATTENTION_HREF: Record<AttentionKind, string> = {
  urgentTickets: SUPER_ADMIN_SUPPORT_TICKETS_PATH,
  highTickets: SUPER_ADMIN_SUPPORT_TICKETS_PATH,
  staleTickets: SUPER_ADMIN_SUPPORT_TICKETS_PATH,
  verificationDelay: SUPER_ADMIN_MANAGE_TENANTS_PATH,
  accessNotSet: SUPER_ADMIN_MANAGE_TENANTS_PATH,
  providerNoKey: SUPER_ADMIN_SETTINGS_PATH,
  keyRejected: SUPER_ADMIN_SETTINGS_PATH,
  creditExhausted: SUPER_ADMIN_SETTINGS_PATH,
  poolNearlyFull: SUPER_ADMIN_TOKENS_PATH,
  carrierIncomplete: SUPER_ADMIN_TELEPHONY_PATH,
  auditFailures: SUPER_ADMIN_AUDIT_LOGS_PATH,
  auditRefused: SUPER_ADMIN_AUDIT_LOGS_PATH,
  chainBroken: SUPER_ADMIN_AUDIT_LOGS_PATH,
};

/** The one sentence of an attention item. */
function attentionText(t: TFn, a: AttentionItem): string {
  const names = a.names.join(", ");
  const service = a.service ?? "";
  switch (a.kind) {
    case "urgentTickets":
      return pl(t, "founder.overview.att.urgent", a.count, "{n} urgent ticket is still open.", "{n} urgent tickets are still open.");
    case "highTickets":
      return pl(t, "founder.overview.att.high", a.count, "{n} high priority ticket is still open.", "{n} high priority tickets are still open.");
    case "staleTickets":
      return pl(t, "founder.overview.att.stale", a.count, "{n} open ticket is older than {d} days.", "{n} open tickets are older than {d} days.", { d: a.extra ?? STALE_TICKET_DAYS });
    case "verificationDelay":
      return (
        pl(t, "founder.overview.att.verify", a.count, "{n} client is waiting for verification.", "{n} clients are waiting for verification.") +
        (a.extra !== null && a.extra > 0 ? ` ${fmt(t("founder.overview.att.verifyLongest", "The longest wait is {d} days."), { d: a.extra })}` : "")
      );
    case "accessNotSet":
      return pl(t, "founder.overview.att.access", a.count, "{n} active client has no login password set, so nobody can sign in.", "{n} active clients have no login password set, so nobody can sign in.");
    case "providerNoKey":
      return fmt(t("founder.overview.att.noKey", "{service}: {names} is switched on but has no API key."), { service, names });
    case "keyRejected":
      return fmt(t("founder.overview.att.rejected", "{service}: the stored key of {names} was rejected at the last check."), { service, names });
    case "creditExhausted":
      return fmt(t("founder.overview.att.credit", "{service}: the credit of {names} is exhausted."), { service, names });
    case "poolNearlyFull":
      return fmt(t("founder.overview.att.pool", "{service}: {names} is {pct}% handed out to clients or more."), { service, names, pct: a.extra ?? POOL_WARN_PCT });
    case "carrierIncomplete":
      return fmt(t("founder.overview.att.carrier", "{names} is switched on but still misses required credentials."), { names });
    case "auditFailures":
      return pl(t, "founder.overview.att.failed", a.count, "{n} action failed in the last {d} days.", "{n} actions failed in the last {d} days.", { d: a.extra ?? AUDIT_WINDOW_DAYS });
    case "auditRefused":
      return pl(t, "founder.overview.att.refused", a.count, "{n} action was refused in the last {d} days.", "{n} actions were refused in the last {d} days.", { d: a.extra ?? AUDIT_WINDOW_DAYS });
    case "chainBroken":
      return a.extra !== null ? fmt(t("founder.overview.att.chainAt", "The audit log check failed at row {row}."), { row: a.extra }) : t("founder.overview.att.chain", "The audit log check failed.");
  }
}


/** Up to this many items are all shown. Above it the list shows the first INITIAL_ATTENTION and a button for the rest, so a short list never hides one or two items. */
const ATTENTION_FOLD = 8;
const INITIAL_ATTENTION = 6;

const AREA_ORDER: AttentionArea[] = ["support", "clients", "ai", "telephony", "audit"];

/** The page that holds the detail of each area. */
const AREA_LINK: Record<AttentionArea, { href: string; key: string; label: string }> = {
  support: { href: SUPER_ADMIN_SUPPORT_TICKETS_PATH, key: "sidebar.nav.supportTickets", label: "Support Tickets" },
  clients: { href: SUPER_ADMIN_MANAGE_TENANTS_PATH, key: "sidebar.nav.manageTenants", label: "Manage Tenants" },
  ai: { href: SUPER_ADMIN_SETTINGS_PATH, key: "sidebar.nav.aiServiceConsole", label: "AI Service Console" },
  telephony: { href: SUPER_ADMIN_TELEPHONY_PATH, key: "sidebar.nav.telephony", label: "Telephony" },
  audit: { href: SUPER_ADMIN_AUDIT_LOGS_PATH, key: "sidebar.nav.auditLogs", label: "Audit Logs" },
};

/** The figures behind each area. A summary is null while it loads or when its call failed. */
export interface AttentionDetail {
  tenants: TenantSummary | null;
  tickets: TicketSummary | null;
  ai: { LLM: ProviderSummary | null; STT: ProviderSummary | null; TTS: ProviderSummary | null };
  telephony: TelephonySummary | null;
  numbers: NumbersSummary | null;
  audit: AuditWindow | null;
}

type AreaFilter = "all" | AttentionArea;
// The list holds critical and high priority items only, so one severity is charted.
const SEVERITIES: Severity[] = ["high"];

export function AttentionPanel({ items, sources, detail }: { items: AttentionItem[]; sources: { total: number; loaded: number; failed: number }; detail: AttentionDetail }) {
  const t = useT();
  const [showAll, setShowAll] = useState(false);
  const [selected, setSelected] = useState<AreaFilter>("all");
  const checking = sources.loaded < sources.total;
  const tally = attentionTally(items);
  const high = tally.severity.high;
  const view = selected === "all" ? tally.severity : tally.byArea[selected];
  const shownItems = selected === "all" ? items : items.filter((i) => i.area === selected);
  const segments: DonutSegment[] = SEVERITIES.map((k) => ({ key: k, label: t(SEVERITY[k].key, SEVERITY[k].label), value: view[k], tone: SEVERITY[k].tone }));
  const areaTotal = (a: AttentionArea) => tally.byArea[a].high + tally.byArea[a].medium + tally.byArea[a].low;
  const areaMax = Math.max(1, ...AREA_ORDER.map(areaTotal));
  const areaName = (a: AttentionArea) => t(AREA_LABEL[a].key, AREA_LABEL[a].label);
  const selectedName = selected === "all" ? t("founder.overview.att.allAreas", "All areas") : areaName(selected);
  const folded = selected === "all" && items.length > ATTENTION_FOLD;
  const listed = showAll || !folded ? shownItems : shownItems.slice(0, INITIAL_ATTENTION);

  const bar = (counts: Record<Severity, number>, total: number, ariaLabel: string, widthPct = 100) => (
    <span role="img" aria-label={ariaLabel} className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-[#E6EFEA]" style={{ width: `${total === 0 ? 100 : Math.max(14, widthPct)}%` }}>
      {SEVERITIES.map((k) => counts[k] > 0 && <i key={k} className="ov-grow block h-full" style={{ flexGrow: counts[k], background: TONE_FILL[SEVERITY[k].tone] }} />)}
    </span>
  );
  const sevLabel = (c: Record<Severity, number>) => fmt(t("founder.overview.att.areaAriaCritical", "{h} critical or high priority"), { h: c.high });

  const rowClass = (on: boolean) =>
    cn(
      "block w-full rounded-xl px-3 py-2 text-left ring-1 transition-colors max-sm:min-h-[44px]",
      on ? "bg-white shadow-[0_4px_14px_rgba(41,123,85,0.12)] ring-accent-violet-500/40" : "ring-transparent hover:bg-white/70"
    );

  return (
    <section
      aria-labelledby="ov-attention-title"
      // A soft wash of the severity colour fades out under the header. It follows the rounded corners, unlike a straight line.
      style={{ "--i": 7, backgroundImage: `linear-gradient(180deg, ${TONE_FILL[high > 0 ? "red" : items.length > 0 ? "amber" : "green"]}1f 0, transparent 130px)` } as CSSProperties}
      className="ov-rise relative overflow-hidden rounded-[24px] bg-white/90 shadow-[0_10px_30px_rgba(41,123,85,0.09),inset_0_1px_0_#fff]"
    >
      <header className="flex flex-wrap items-center gap-x-3.5 gap-y-1 px-4 pt-5 sm:px-6 sm:pt-6">
        <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl", high > 0 ? "bg-[#FDE3E3] text-[#B42318]" : items.length > 0 ? "bg-[#FDF1D6] text-[#9A5B00]" : "bg-[#DFF4E8] text-[#1B7A47]")}>
          {items.length > 0 ? <TriangleAlert size={20} aria-hidden="true" /> : <CircleCheck size={20} aria-hidden="true" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="ov-attention-title" className="font-display text-[17px] font-bold leading-tight text-ink sm:text-[18px]">{t("founder.overview.att.title", "Needs your attention")}</h2>
          <p className="text-[14px] text-ink-muted max-sm:text-[15px]">
            {checking
              ? fmt(t("founder.overview.att.checking", "Checking {n} sources…"), { n: sources.total - sources.loaded })
              : items.length > 0
                ? pl(t, "founder.overview.att.countCritical", items.length, "{n} item needs action now. Pick an area to see its detail.", "{n} items need action now. Pick an area to see its detail.")
                : t("founder.overview.att.noneCritical", "Nothing critical needs attention right now.")}
          </p>
        </div>
      </header>
      <div className="px-4 pb-5 pt-4 sm:px-6">
        {sources.failed > 0 && (
          <p role="note" className="mb-3 rounded-xl bg-status-warning-bg px-3.5 py-2.5 text-[14.5px] text-status-warning-text max-sm:text-[15.5px]">
            {pl(t, "founder.overview.att.partial", sources.failed, "{n} source could not be read, so this list may be incomplete.", "{n} sources could not be read, so this list may be incomplete.")}
          </p>
        )}
        {items.length === 0 && !checking && sources.failed === 0 && (
          <p className="mb-4 flex items-center gap-2 rounded-xl bg-[#EAF7EF] px-3.5 py-3 text-[15px] font-medium text-[#1B7A47] max-sm:text-[15.5px]">
            <CircleCheck size={17} aria-hidden="true" className="shrink-0" />
            {t("founder.overview.att.clearCritical", "No critical or high priority items right now.")}
          </p>
        )}

        {/* The chart strip: the donut follows the chosen area, and each area is a button that chooses it. */}
        <div className="flex flex-col gap-5 rounded-2xl bg-[#F6FAF7] p-4 ring-1 ring-ink/5 sm:flex-row sm:items-center sm:gap-8 sm:px-6">
          <div className="flex shrink-0 items-center gap-5">
            <Donut segments={segments} size={104} stroke={13} ariaLabel={fmt(t("founder.overview.att.donutAriaCritical", "{h} critical or high priority items"), { h: view.high })}>
              <b className="font-display text-[28px] font-bold leading-none tracking-[-0.03em] text-ink">{shownItems.length}</b>
              <span className="mt-1 text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-muted">{t("founder.overview.att.itemsLabel", "Items")}</span>
            </Donut>
          </div>
          <span aria-hidden="true" className="hidden h-[130px] w-px shrink-0 bg-ink/10 sm:block" />
          <div className="min-w-0 flex-1">
            <SubHead>{t("founder.overview.att.byArea", "Items by area")}</SubHead>
            <ul aria-label={t("founder.overview.att.pick", "Choose an area")} className="grid gap-1 sm:grid-cols-2 sm:gap-x-3">
              <li>
                <button type="button" aria-pressed={selected === "all"} onClick={() => setSelected("all")} className={rowClass(selected === "all")}>
                  <span className="flex items-baseline justify-between text-[14.5px] max-sm:text-[15px]">
                    <span className="font-semibold text-ink">{t("founder.overview.att.allAreas", "All areas")}</span>
                    <b className="tabular-nums text-ink">{items.length}</b>
                  </span>
                  {bar(tally.severity, items.length, sevLabel(tally.severity))}
                </button>
              </li>
              {AREA_ORDER.map((a) => {
                const n = areaTotal(a);
                return (
                  <li key={a}>
                    <button type="button" aria-pressed={selected === a} onClick={() => setSelected(a)} className={rowClass(selected === a)}>
                      <span className="flex items-baseline justify-between text-[14.5px] max-sm:text-[15px]">
                        <span className={cn("font-medium", n === 0 ? "text-ink-muted" : "text-ink")}>{areaName(a)}</span>
                        <b className={cn("tabular-nums", n === 0 ? "font-medium text-ink-muted" : "text-ink")}>{n}</b>
                      </span>
                      {bar(tally.byArea[a], n, sevLabel(tally.byArea[a]), (n / areaMax) * 100)}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* The detail of the chosen area. */}
        <div id="ov-att-panel" aria-live="polite" className="mt-5">
          {selected !== "all" && (
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="font-display text-[17px] font-bold text-ink">{selectedName}</h3>
              <Pill tone={shownItems.length > 0 ? "amber" : "green"}>{pl(t, "founder.overview.att.areaCount", shownItems.length, "{n} item", "{n} items")}</Pill>
              <Link href={AREA_LINK[selected].href} className="group ml-auto inline-flex items-center gap-1.5 py-1.5 text-[14.5px] font-semibold text-accent-violet-600 hover:text-accent-violet-700 max-sm:min-h-[44px]">
                {fmt(t("founder.overview.att.open", "Open {page}"), { page: t(AREA_LINK[selected].key, AREA_LINK[selected].label) })}
                <ArrowRight size={15} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
              </Link>
            </div>
          )}
          {shownItems.length > 0 ? (
            <ul className="flex flex-col divide-y divide-ink/10">
              {listed.map((a) => {
                const sev = SEVERITY[a.severity];
                const area = AREA_LABEL[a.area];
                return (
                  <li key={a.id}>
                    <Link href={ATTENTION_HREF[a.kind]} className="group -mx-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl px-2 py-2.5 transition-colors hover:bg-[#F3F8F5] max-sm:min-h-[44px]">
                      <Pill tone={a.kind === "highTickets" ? "amber" : sev.tone} className="w-[68px] justify-center">{a.kind === "highTickets" ? t("founder.overview.sev.highPriority", "High") : t(sev.key, sev.label)}</Pill>
                      <span className="min-w-0 flex-1 basis-[14rem] text-[15px] font-medium leading-snug text-ink max-sm:text-[16px]">{attentionText(t, a)}</span>
                      <span className="flex items-center gap-2 text-[13.5px] text-ink-muted">
                        {selected === "all" && <Pill tone="muted">{t(area.key, area.label)}</Pill>}
                        <span aria-hidden="true" className="font-semibold text-accent-violet-600 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none">→</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            selected !== "all" &&
            !checking && (
              <p className="flex items-center gap-2 rounded-xl bg-[#EAF7EF] px-3.5 py-3 text-[15px] font-medium text-[#1B7A47] max-sm:text-[15.5px]">
                <CircleCheck size={17} aria-hidden="true" className="shrink-0" />
                {fmt(t("founder.overview.att.areaClearCritical", "Nothing critical in {area}."), { area: selectedName })}
              </p>
            )
          )}
          {folded && (
            <button type="button" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll} className="mt-2 min-h-9 rounded-lg px-1 text-[14.5px] font-semibold text-accent-violet-600 hover:text-accent-violet-700 max-sm:min-h-[44px]">
              {showAll ? t("founder.overview.att.less", "Show fewer") : fmt(t("founder.overview.att.more", "Show all {n}"), { n: items.length })}
            </button>
          )}
          {selected !== "all" && (
            <div className="mt-5 border-t border-ink/10 pt-5">
              <AreaDetailView area={selected} detail={detail} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

// ============================================================================================================
// The detail of one area
// ============================================================================================================

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <SubHead>{title}</SubHead>
      {children}
    </div>
  );
}

/** Height guesses, in px, used to place blocks so the columns end at about the same line. They only steer the layout. */
const H = { head: 38, ticket: 66, line: 44, bar: 46, chipRow: 40, note: 54 };

/**
 * Lays blocks out in 2 or 3 columns from lg up (one column below). It places each block under the shortest column and keeps the
 * layout whose columns end closest together, so a block with one row does not leave a tall empty gap beside a block with five.
 */
function Balanced({ blocks }: { blocks: { key: string; h: number; node: ReactNode }[] }) {
  const GAP = 24;
  const place = (cols: number) => {
    const heights: number[] = Array.from({ length: cols }, () => 0);
    const buckets: number[][] = Array.from({ length: cols }, () => []);
    blocks.forEach((b, i) => {
      const k = heights.indexOf(Math.min(...heights));
      heights[k] += b.h + GAP;
      buckets[k].push(i);
    });
    const used = buckets.filter((x) => x.length > 0).length;
    return { buckets: buckets.filter((x) => x.length > 0), spread: used < 2 ? 0 : Math.max(...heights) - Math.min(...heights.filter((_, i) => buckets[i].length > 0)), cols };
  };
  // Three columns when they end within 40px of the best two-column layout, since a wider layout is shorter.
  const three = blocks.length >= 3 ? place(3) : null;
  const two = place(2);
  const pick = three && three.spread <= two.spread + 40 ? three : two;
  return (
    <div className={cn("grid gap-6 lg:gap-8", pick.cols === 3 && pick.buckets.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-2")}>
      {pick.buckets.map((idx, c) => (
        <div key={c} className="flex min-w-0 flex-col gap-6">
          {idx.map((i) => (
            <div key={blocks[i].key}>{blocks[i].node}</div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** A row of a short list: a pill, a main line and a muted second line. The whole row is a link. */
function Row({ href, pill, pillTone, title, sub }: { href: string; pill?: ReactNode; pillTone?: Tone; title: string; sub?: string }) {
  return (
    <li>
      <Link href={href} className="-mx-2 flex flex-col gap-0.5 rounded-xl px-2 py-2 hover:bg-[#F3F8F5] max-sm:min-h-[44px]">
        <span className="flex items-center gap-2">
          {pill !== undefined && <Pill tone={pillTone ?? "muted"}>{pill}</Pill>}
          <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-ink max-sm:text-[16px]" title={title}>{title}</span>
        </span>
        {sub && <span className="truncate text-[13.5px] text-ink-muted max-sm:text-[14.5px]">{sub}</span>}
      </Link>
    </li>
  );
}

/** A short list. With `wide` it runs in two columns from lg up, so a long list stays short. */
const List = ({ children, wide }: { children: ReactNode; wide?: boolean }) => (
  <ul className={cn("flex flex-col divide-y divide-ink/10", wide && "lg:grid lg:grid-cols-2 lg:gap-x-10 lg:divide-y-0 [&>li]:lg:border-b [&>li]:lg:border-ink/10")}>{children}</ul>
);

function TicketRows({ rows, t }: { rows: TicketBrief[]; t: TFn }) {
  if (rows.length === 0) return <EmptyNote>{t("founder.overview.att.noTickets", "No tickets to show.")}</EmptyNote>;
  return (
    <List>
      {rows.map((r) => (
        <Row
          key={r.ticket_id}
          href={`${SUPER_ADMIN_SUPPORT_TICKETS_PATH}?open=${encodeURIComponent(r.ticket_id)}`}
          pill={PRIORITY_LABEL[r.priority] ?? cap(r.priority)}
          pillTone={PRIORITY_TONE[r.priority] ?? "muted"}
          title={r.title}
          sub={`#${r.ticket_id} · ${r.tenant_name}${r.ageDays !== null ? ` · ${fmt(t("founder.overview.support.ageOld", "{n} d old"), { n: r.ageDays })}` : ""}`}
        />
      ))}
    </List>
  );
}

function AreaDetailView({ area, detail }: { area: AttentionArea; detail: AttentionDetail }) {
  const t = useT();
  const none = <EmptyNote>{t("founder.overview.att.unavailable", "This data is not available right now.")}</EmptyNote>;

  if (area === "support") {
    const s = detail.tickets;
    if (!s) return none;
    const latest = s.latestOpen.slice(0, 3);
    const high = s.highOpen.slice(0, 3);
    const top = s.topOpen.slice(0, 3);
    return (
      <Balanced
        blocks={[
          {
            key: "latest",
            h: H.head + (latest.length ? latest.length * H.ticket : H.note),
            node: (
              <Block title={t("founder.overview.att.latestOpen", "Latest open tickets")}>
                <TicketRows rows={latest} t={t} />
              </Block>
            ),
          },
          {
            key: "high",
            h: H.head + (high.length ? high.length * H.ticket : H.note),
            node: (
              <Block title={t("founder.overview.att.highOpen", "High priority tickets")}>
                <TicketRows rows={high} t={t} />
              </Block>
            ),
          },
          {
            key: "top",
            h: H.head + (top.length ? top.length * H.bar : H.note),
            node: (
              <Block title={t("founder.overview.support.topClients", "Clients with the most open tickets")}>
                {top.length === 0 ? (
                  <EmptyNote>{t("founder.overview.att.noOpen", "No open tickets.")}</EmptyNote>
                ) : (
                  <HBars items={top.map((c) => ({ key: c.id, label: c.name, value: c.open, text: fmt(t("founder.overview.support.ofRaised", "{o} of {r}"), { o: c.open, r: c.raised }), tone: "amber" as const }))} />
                )}
              </Block>
            ),
          },
        ]}
      />
    );
  }

  if (area === "clients") {
    const s = detail.tenants;
    if (!s) return none;
    const open = (id: string) => `${SUPER_ADMIN_MANAGE_TENANTS_PATH}?open=${encodeURIComponent(id)}`;
    return (
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-10">
        <Block title={t("founder.overview.att.waiting", "Waiting for verification")}>
          {s.waiting.length === 0 ? (
            <EmptyNote>{t("founder.overview.att.noWaiting", "No client is waiting.")}</EmptyNote>
          ) : (
            <List>{s.waiting.slice(0, 3).map((c) => <Row key={c.id} href={open(c.id)} pill={c.days === null ? "-" : fmt(t("founder.overview.support.days", "{n} d"), { n: c.days })} pillTone="amber" title={c.name} />)}</List>
          )}
        </Block>
        <Block title={t("founder.overview.att.noLogin", "No login password set")}>
          {s.noLogin.length === 0 ? (
            <EmptyNote>{t("founder.overview.att.noLoginNone", "Every active client can sign in.")}</EmptyNote>
          ) : (
            <List>{s.noLogin.slice(0, 3).map((c) => <Row key={c.id} href={open(c.id)} pill={t("founder.overview.att.cannotSignIn", "No sign-in")} pillTone="red" title={c.name} />)}</List>
          )}
        </Block>
      </div>
    );
  }

  if (area === "ai") {
    const kinds: { key: "LLM" | "STT" | "TTS"; label: string }[] = [
      { key: "LLM", label: t("founder.overview.ai.llm", "Language models (LLM)") },
      { key: "STT", label: t("founder.overview.ai.stt", "Speech to text (STT)") },
      { key: "TTS", label: t("founder.overview.ai.tts", "Text to speech (TTS)") },
    ];
    return (
      <Balanced
        blocks={kinds.map(({ key, label }) => {
          const s = detail.ai[key];
          const n = s ? s.providers.length : 0;
          return {
            key,
            h: H.head + (n ? Math.ceil(n / 2) * H.chipRow : H.note),
            node: (
              <Block title={label}>
                {!s ? (
                  none
                ) : s.providers.length === 0 ? (
                  <EmptyNote>{t("founder.overview.att.noProviders", "No provider is set up.")}</EmptyNote>
                ) : (
                  <ul className="flex flex-wrap gap-2">
                    {s.providers.map((p) => {
                      const st = PROVIDER_STATE[p.state];
                      return (
                        <li key={p.name} className="max-w-full">
                          <Link href={SUPER_ADMIN_SETTINGS_PATH} title={`${p.name}: ${t(st.key, st.label)}`} className="inline-flex max-w-full items-center gap-2 rounded-full bg-white px-3 py-1.5 text-[14.5px] font-medium text-ink ring-1 ring-ink/10 transition-colors hover:bg-[#F3F8F5] max-sm:min-h-[44px]">
                            <i aria-hidden="true" className="block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: TONE_FILL[st.tone] }} />
                            <span className="truncate">{p.name}</span>
                            <span className="shrink-0 text-[13px] font-normal text-ink-muted">{t(st.key, st.label)}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Block>
            ),
          };
        })}
      />
    );
  }

  if (area === "telephony") {
    const s = detail.telephony;
    const n = detail.numbers;
    if (!s) return none;
    return (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-8">
        <Block title={t("founder.overview.tel.capByCarrier", "Call capacity by carrier")}>
          {s.carriers.length === 0 ? (
            <EmptyNote>{t("founder.overview.tel.noCarriers", "No telephony carrier is set up yet.")}</EmptyNote>
          ) : (
            <HBars
              items={s.carriers.map((c) => ({
                key: c.name,
                label: c.name,
                value: c.calls,
                text: fmt(t("founder.overview.tel.calls", "{n} calls"), { n: formatCount(c.calls) }),
                tone: c.ready ? ("blue" as const) : ("red" as const),
                note: c.ready ? undefined : t("founder.overview.tel.notReady", "Missing required credentials, not counted."),
              }))}
            />
          )}
        </Block>
        <Block title={t("founder.overview.tel.numbersLabel", "Numbers")}>
          {!n ? (
            none
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <Figure label={t("founder.overview.tel.numOn", "Enabled")} value={formatCount(n.enabled)} hint={fmt(t("founder.overview.att.ofNumbers", "of {n} numbers"), { n: formatCount(n.total) })} />
              <Figure label={t("founder.overview.tel.holders", "Clients with numbers")} value={formatCount(n.tenants)} />
            </div>
          )}
        </Block>
      </div>
    );
  }

  // audit
  const a = detail.audit;
  if (!a) return none;
  const tone = (o: string): Tone => (OUTCOME_TONE[o] === "danger" ? "red" : OUTCOME_TONE[o] === "warning" ? "amber" : "green");
  return (
    <div className="flex flex-col gap-6">
      <Block title={fmt(t("founder.overview.att.lastDays", "Last {d} days"), { d: AUDIT_WINDOW_DAYS })}>
        <div className="grid max-w-[520px] grid-cols-3 gap-4">
          <Figure label={t("founder.overview.audit.events", "Events")} value={a.total === null ? "-" : formatCount(a.total)} />
          <Figure label={t("founder.overview.audit.failed", "Failed")} value={a.failures === null ? "-" : formatCount(a.failures)} tone={a.failures ? "red" : undefined} />
          <Figure label={t("founder.overview.audit.refused", "Refused")} value={a.refused === null ? "-" : formatCount(a.refused)} tone={a.refused ? "amber" : undefined} />
        </div>
      </Block>
      <Block title={t("founder.overview.audit.latest", "Latest events")}>
        {a.recent.length === 0 ? (
          <EmptyNote>{t("founder.overview.audit.empty", "No events were recorded in this period.")}</EmptyNote>
        ) : (
          <List wide>
            {a.recent.map((r) => (
              <Row key={r.id} href={SUPER_ADMIN_AUDIT_LOGS_PATH} pill={OUTCOME_LABEL[r.outcome] ?? cap(r.outcome)} pillTone={tone(r.outcome)} title={r.summary} sub={`${r.actor_email} · ${timeAgo(r.occurred_at, t)}`} />
            ))}
          </List>
        )}
      </Block>
    </div>
  );
}
