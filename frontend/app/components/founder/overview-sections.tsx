"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { Activity, Bot, Building2, CircleCheck, Headset, PhoneCall, ShieldCheck, TriangleAlert, type LucideIcon } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import {
  FOUNDER_CLIENT_PORTFOLIO_PATH,
  SUPER_ADMIN_AUDIT_LOGS_PATH,
  SUPER_ADMIN_MANAGE_TENANTS_PATH,
  SUPER_ADMIN_SETTINGS_PATH,
  SUPER_ADMIN_SUPPORT_TICKETS_PATH,
  SUPER_ADMIN_TELEPHONY_PATH,
  SUPER_ADMIN_TENANT_TELEPHONY_PATH,
  SUPER_ADMIN_TOKENS_PATH,
} from "@/app/common/lib/routes";
import { cn } from "@/app/common/lib/utils";
import { CountUp } from "@/app/components/dashboard/count-up";
import { fmt, timeAgo, type TFn } from "@/app/components/dashboard/widgets";
import type { AuditVerify } from "@/app/components/audit/audit-api";
import { OUTCOME_LABEL, OUTCOME_TONE } from "@/app/components/audit/audit-view";
import { formatCompactIn, formatCount } from "@/app/components/founder/client-portfolio-model";
import type { AuditWindow, Part } from "@/app/components/founder/overview-api";
import {
  AUDIT_WINDOW_DAYS,
  POOL_WARN_PCT,
  STALE_TICKET_DAYS,
  TICKET_LIST_LIMIT,
  attentionTally,
  auditOutcomes,
  type AttentionArea,
  type AttentionItem,
  type AttentionKind,
  type NumbersSummary,
  type PoolSummary,
  type ProviderState,
  type ProviderSummary,
  type Severity,
  type TelephonySummary,
  type TenantSummary,
  type TicketSummary,
} from "@/app/components/founder/overview-model";
import { AreaTrend, ColumnBars, Donut, Funnel, HBars, Legend, Ring, type DonutSegment } from "@/app/components/founder/overview-charts";
import { Async, EmptyNote, Figure, Pill, ProgressRow, Section, SubHead, TONE_FILL, type Tone } from "@/app/components/founder/overview-ui";
import type { ChainCheck } from "@/app/components/founder/use-founder-overview";
import { TENANT_DB_STATUS_LABEL, type TenantDbStatus } from "@/app/components/tenants/tenant-api";
import { BlueButton } from "@/app/components/ui/blue-button";

/** Singular or plural text from two language keys: `<key>.one` and `<key>.other`. `{n}` is the count, written with Indian digit grouping. */
const pl = (t: TFn, key: string, n: number, one: string, other: string, params: Record<string, string | number> = {}) =>
  fmt(t(`${key}.${n === 1 ? "one" : "other"}`, n === 1 ? one : other), { n: formatCount(n), ...params });

const STATUS_TONE: Record<TenantDbStatus, Tone> = { active: "green", onboarding: "amber", suspended: "red" };
const PRIORITY_TONE: Record<string, Tone> = { urgent: "red", high: "amber", medium: "violet", low: "muted" };
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// ============================================================================================================
// Attention
// ============================================================================================================

const SEVERITY: Record<Severity, { tone: Tone; label: string; key: string }> = {
  high: { tone: "red", label: "High", key: "founder.overview.sev.high" },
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

export function AttentionPanel({ items, sources }: { items: AttentionItem[]; sources: { total: number; loaded: number; failed: number } }) {
  const t = useT();
  const [showAll, setShowAll] = useState(false);
  const checking = sources.loaded < sources.total;
  const folded = items.length > ATTENTION_FOLD;
  const shown = showAll || !folded ? items : items.slice(0, INITIAL_ATTENTION);
  const tally = attentionTally(items);
  const high = tally.severity.high;
  const segments: DonutSegment[] = (["high", "medium", "low"] as Severity[]).map((k) => ({ key: k, label: t(SEVERITY[k].key, SEVERITY[k].label), value: tally.severity[k], tone: SEVERITY[k].tone }));
  const areaTotals = AREA_ORDER.map((a) => ({ area: a, ...tally.byArea[a], total: tally.byArea[a].high + tally.byArea[a].medium + tally.byArea[a].low })).filter((a) => a.total > 0);
  const areaMax = Math.max(1, ...areaTotals.map((a) => a.total));
  return (
    <section aria-labelledby="ov-attention-title" style={{ "--i": 1 } as CSSProperties} className="ov-rise relative overflow-hidden rounded-[24px] bg-white/90 shadow-[0_10px_30px_rgba(41,123,85,0.09),inset_0_1px_0_#fff]">
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[4px]" style={{ background: `linear-gradient(90deg, ${TONE_FILL[high > 0 ? "red" : items.length > 0 ? "amber" : "green"]}, transparent)` }} />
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
                ? pl(t, "founder.overview.att.count", items.length, "{n} item, most serious first.", "{n} items, most serious first.")
                : t("founder.overview.att.none", "Nothing needs attention right now.")}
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
          <p className="flex items-center gap-2 rounded-xl bg-[#EAF7EF] px-3.5 py-3 text-[15px] font-medium text-[#1B7A47] max-sm:text-[16px]">
            <CircleCheck size={17} aria-hidden="true" className="shrink-0" />
            {t("founder.overview.att.clear", "Tickets, clients, AI services, telephony and the audit log are all within their limits.")}
          </p>
        )}
        {items.length > 0 && (
          <div className="flex flex-col gap-4">
            {/* The charts form one strip above the list, so the panel has no blank corner however few items there are. */}
            <div className="flex flex-col gap-5 rounded-2xl bg-[#F6FAF7] p-4 ring-1 ring-ink/5 sm:flex-row sm:items-center sm:gap-8 sm:px-6">
              <div className="flex shrink-0 items-center gap-5">
                <Donut segments={segments} size={104} stroke={13} ariaLabel={fmt(t("founder.overview.att.donutAria", "{h} high, {m} medium, {l} low items"), { h: tally.severity.high, m: tally.severity.medium, l: tally.severity.low })}>
                  <b className="font-display text-[28px] font-bold leading-none tracking-[-0.03em] text-ink">{items.length}</b>
                  <span className="mt-1 text-[12px] font-bold uppercase tracking-[0.08em] text-ink-muted">{t("founder.overview.att.itemsLabel", "Items")}</span>
                </Donut>
                <Legend segments={segments} />
              </div>
              <span aria-hidden="true" className="hidden h-[104px] w-px shrink-0 bg-ink/10 sm:block" />
              <div className="min-w-0 flex-1">
                <SubHead>{t("founder.overview.att.byArea", "Items by area")}</SubHead>
                <ul className="flex flex-col gap-2">
                  {areaTotals.map((a) => (
                    <li key={a.area}>
                      <div className="flex items-baseline justify-between text-[14px] max-sm:text-[15px]">
                        <span className="font-medium text-ink">{t(AREA_LABEL[a.area].key, AREA_LABEL[a.area].label)}</span>
                        <b className="tabular-nums text-ink">{a.total}</b>
                      </div>
                      <div className="mt-1 flex h-2.5 overflow-hidden rounded-full bg-[#E6EFEA]" style={{ width: `${Math.max(14, (a.total / areaMax) * 100)}%` }} role="img" aria-label={fmt(t("founder.overview.att.areaAria", "{h} high, {m} medium, {l} low"), { h: a.high, m: a.medium, l: a.low })}>
                        {(["high", "medium", "low"] as Severity[]).map((k) => a[k] > 0 && <i key={k} className="ov-grow block h-full" style={{ flexGrow: a[k], background: TONE_FILL[SEVERITY[k].tone] }} />)}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="min-w-0">
              <ul className="flex flex-col divide-y divide-ink/10">
                {shown.map((a) => {
                  const sev = SEVERITY[a.severity];
                  const area = AREA_LABEL[a.area];
                  return (
                    <li key={a.id}>
                      <Link href={ATTENTION_HREF[a.kind]} className="group -mx-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl px-2 py-2.5 transition-colors hover:bg-[#F3F8F5] max-sm:min-h-[44px]">
                        <Pill tone={sev.tone} className="w-[68px] justify-center">{t(sev.key, sev.label)}</Pill>
                        <span className="min-w-0 flex-1 basis-[14rem] text-[15px] font-medium leading-snug text-ink max-sm:text-[16px]">{attentionText(t, a)}</span>
                        <span className="flex items-center gap-2 text-[13.5px] text-ink-muted">
                          <Pill tone="muted">{t(area.key, area.label)}</Pill>
                          <span aria-hidden="true" className="font-semibold text-accent-violet-600 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none">→</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              {folded && (
                <button type="button" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll} className="mt-2 min-h-9 rounded-lg px-1 text-[14.5px] font-semibold text-accent-violet-600 hover:text-accent-violet-700 max-sm:min-h-[44px]">
                  {showAll ? t("founder.overview.att.less", "Show fewer") : fmt(t("founder.overview.att.more", "Show all {n}"), { n: items.length })}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

// ============================================================================================================
// KPI strip
// ============================================================================================================

export type TileState = { status: "loading" } | { status: "error" } | { status: "ok"; value: ReactNode; hint?: ReactNode; tone?: Tone; visual?: ReactNode };

/** Reads one call into a tile: loading, error, or the figures. `visual` is the small chart on the right of the tile. */
export function tileOf<T>(part: Part<T> | null, make: (data: T) => { value: ReactNode; hint?: ReactNode; tone?: Tone; visual?: ReactNode }): TileState {
  if (part === null) return { status: "loading" };
  if (!part.ok) return { status: "error" };
  return { status: "ok", ...make(part.data) };
}

export function KpiTile({ href, icon: Icon, label, state, index = 0 }: { href: string; icon: LucideIcon; label: string; state: TileState; index?: number }) {
  const t = useT();
  const tone = state.status === "ok" ? state.tone : undefined;
  const color = TONE_FILL[tone ?? "green"];
  return (
    <Link
      href={href}
      style={{ "--i": index } as CSSProperties}
      className="ov-rise group relative flex min-w-0 flex-col gap-3 overflow-hidden rounded-[22px] bg-white/90 p-4 shadow-[0_10px_30px_rgba(41,123,85,0.09),inset_0_1px_0_#fff] transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_38px_rgba(41,123,85,0.18),inset_0_1px_0_#fff] motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:p-5"
    >
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[4px]" style={{ background: `linear-gradient(90deg, ${color}, ${color}22)` }} />
      <span className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl" style={{ background: `${color}1f`, color }}>
          <Icon size={16} aria-hidden="true" />
        </span>
        <span className="min-w-0 truncate text-[13.5px] font-bold uppercase tracking-[0.07em] text-ink-muted max-sm:text-[14px]">{label}</span>
        <span aria-hidden="true" className="ml-auto text-[16px] font-semibold text-accent-violet-500 opacity-0 transition-opacity group-hover:opacity-100 max-sm:opacity-60 [@media(pointer:coarse)]:opacity-60">→</span>
      </span>
      {state.status === "loading" && (
        <span role="status" aria-busy="true" className="block">
          <span className="sr-only">{t("common.loading", "Loading…")}</span>
          <span className="block h-10 w-24 animate-pulse rounded-lg bg-[#EEF3F0] motion-reduce:animate-none" />
        </span>
      )}
      {state.status === "error" && <span className="text-[15px] font-semibold text-status-danger-text">{t("founder.overview.unavailable", "Unavailable")}</span>}
      {state.status === "ok" && (
        <span className="flex items-end justify-between gap-3">
          <span className="min-w-0">
            <span className={cn("block font-display text-[34px] font-bold leading-none tracking-[-0.03em] text-ink tabular-nums", tone === "red" && "text-status-danger-text")}>
              {typeof state.value === "string" ? <CountUp value={state.value} /> : state.value}
            </span>
            {state.hint && <span className="mt-1.5 block text-[14px] leading-snug text-ink-muted max-sm:text-[15px]">{state.hint}</span>}
          </span>
          {state.visual}
        </span>
      )}
    </Link>
  );
}

// ============================================================================================================
// Clients
// ============================================================================================================

export function ClientsSection({ tenants, onRetry }: { tenants: Part<TenantSummary> | null; onRetry: () => void }) {
  const t = useT();
  return (
    <Section
      id="ov-clients"
      accent="green"
      index={3}
      icon={<Building2 aria-hidden="true" />}
      title={t("founder.overview.clients.title", "Clients")}
      sub={t("founder.overview.clients.sub", "Who is signed up, who is live, who is waiting.")}
      links={[
        { href: SUPER_ADMIN_MANAGE_TENANTS_PATH, label: t("sidebar.nav.manageTenants", "Manage Tenants") },
        { href: FOUNDER_CLIENT_PORTFOLIO_PATH, label: t("sidebar.nav.clientPortfolio", "Client Portfolio") },
      ]}
    >
      <Async part={tenants} onRetry={onRetry} rows={4}>
        {(s) => {
          if (s.total === 0) return <EmptyNote>{t("founder.overview.clients.empty", "There are no clients yet.")}</EmptyNote>;
          const segments: DonutSegment[] = (["active", "onboarding", "suspended"] as TenantDbStatus[]).map((k) => ({ key: k, label: TENANT_DB_STATUS_LABEL[k], value: s[k], tone: STATUS_TONE[k] }));
          return (
            <>
              <div className="flex flex-wrap items-center gap-x-7 gap-y-4">
                <Donut
                  segments={segments}
                  ariaLabel={fmt(t("founder.overview.clients.splitAria", "{a} active, {o} on verification, {s} inactive"), { a: s.active, o: s.onboarding, s: s.suspended })}
                >
                  <b className="font-display text-[32px] font-bold leading-none tracking-[-0.03em] text-ink">{formatCount(s.total)}</b>
                  <span className="mt-1 text-[12.5px] font-bold uppercase tracking-[0.08em] text-ink-muted">{t("founder.overview.clients.total", "Clients")}</span>
                </Donut>
                <div className="flex min-w-[10rem] flex-1 flex-col gap-4">
                  <Legend segments={segments} />
                  <div className="grid grid-cols-2 gap-3">
                    <Figure label={t("founder.overview.clients.new", "New, 30 days")} value={formatCount(s.signups30)} hint={fmt(t("founder.overview.clients.prev", "{n} in the 30 days before"), { n: s.signupsPrev30 })} />
                    <Figure label={t("founder.overview.clients.noLogin", "No login set")} value={formatCount(s.accessNotSet)} tone={s.accessNotSet > 0 ? "amber" : undefined} hint={t("founder.overview.clients.noLoginHint", "active, cannot sign in")} />
                  </div>
                </div>
              </div>
              <div>
                <SubHead>{t("founder.overview.clients.funnel", "From sign-up to a working client")}</SubHead>
                <Funnel
                  stages={[
                    { key: "registered", label: t("founder.overview.clients.f1", "Registered"), value: s.funnel.registered, tone: "blue" },
                    { key: "verified", label: t("founder.overview.clients.f2", "Past verification"), value: s.funnel.verified, tone: "violet" },
                    { key: "active", label: t("founder.overview.clients.f3", "Active"), value: s.funnel.active, tone: "green" },
                    { key: "login", label: t("founder.overview.clients.f4", "Active with login set"), value: s.funnel.withLogin, tone: "green" },
                  ]}
                />
              </div>
              <div>
                <SubHead>{t("founder.overview.clients.monthly", "Sign-ups by month")}</SubHead>
                <AreaTrend items={s.monthly} ariaLabel={t("founder.overview.clients.monthlyAria", "Clients signed up in each of the last six months")} />
              </div>
              <div>
                <SubHead>{t("founder.overview.clients.newest", "Newest clients")}</SubHead>
                <ul className="grid grid-cols-5 gap-1.5">
                  {s.newest.map((c) => (
                    <li key={c.id} className="min-w-0">
                      <Link
                        href={`${SUPER_ADMIN_MANAGE_TENANTS_PATH}?open=${encodeURIComponent(c.id)}`}
                        title={`${c.name} · ${TENANT_DB_STATUS_LABEL[c.status]}`}
                        className="flex flex-col items-center gap-2 rounded-xl p-1.5 hover:bg-[#F3F8F5] max-sm:min-h-[44px]"
                      >
                        <span
                          aria-hidden="true"
                          className="flex h-12 w-12 items-center justify-center rounded-full bg-[#E7F4EC] text-[14.5px] font-bold text-[#1B7A47]"
                          style={{ boxShadow: `0 0 0 3px #fff, 0 0 0 5.5px ${TONE_FILL[STATUS_TONE[c.status]]}` }}
                        >
                          {c.name.split(" ").map((w) => w[0]).filter(Boolean).slice(0, 2).join("").toUpperCase() || "?"}
                        </span>
                        <span className="w-full truncate text-center text-[13px] font-medium text-ink max-sm:text-[14px]">{c.name.split(" ")[0]}</span>
                        <span className="sr-only">{TENANT_DB_STATUS_LABEL[c.status]}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          );
        }}
      </Async>
    </Section>
  );
}

// ============================================================================================================
// Support
// ============================================================================================================

const PRIORITY_LABEL: Record<string, string> = { urgent: "Urgent", high: "High", medium: "Medium", low: "Low" };

export function SupportSection({ tickets, onRetry }: { tickets: Part<TicketSummary> | null; onRetry: () => void }) {
  const t = useT();
  return (
    <Section
      id="ov-support"
      accent="amber"
      index={4}
      className="xl:col-span-2"
      icon={<Headset aria-hidden="true" />}
      title={t("founder.overview.support.title", "Support")}
      sub={t("founder.overview.support.sub", "Tickets clients raised and how fast they move.")}
      links={[
        { href: SUPER_ADMIN_SUPPORT_TICKETS_PATH, label: t("sidebar.nav.supportTickets", "Support Tickets") },
        { href: FOUNDER_CLIENT_PORTFOLIO_PATH, label: t("sidebar.nav.clientPortfolio", "Client Portfolio") },
      ]}
    >
      <Async part={tickets} onRetry={onRetry} rows={4}>
        {(s) => {
          if (s.stats.raised === 0) return <EmptyNote>{t("founder.overview.support.empty", "No client has raised a ticket yet.")}</EmptyNote>;
          const segments: DonutSegment[] = [
            { key: "active", label: t("founder.overview.support.openUs", "Open, with our team"), value: s.stats.active, tone: "amber" },
            { key: "pending", label: t("founder.overview.support.openClient", "Open, awaiting client"), value: s.stats.pending, tone: "blue" },
            { key: "resolved", label: t("founder.overview.support.resolved", "Resolved"), value: s.stats.resolved, tone: "green" },
          ];
          return (
            <>
              {s.capped && (
                <p role="note" className="rounded-xl bg-status-warning-bg px-3.5 py-2.5 text-[14.5px] text-status-warning-text max-sm:text-[15.5px]">
                  {fmt(t("founder.overview.support.capped", "The ticket list is cut at {n}. Older tickets are not counted, so these numbers can be low."), { n: formatCount(TICKET_LIST_LIMIT) })}
                </p>
              )}
              <div className="grid gap-6 xl:grid-cols-2 xl:gap-10">
              <div className="flex min-w-0 flex-col gap-5">
              <div className="flex flex-wrap items-center gap-x-7 gap-y-4">
                <Donut
                  segments={segments}
                  ariaLabel={fmt(t("founder.overview.support.splitAria", "{a} with us, {p} waiting on the client, {r} resolved"), { a: s.stats.active, p: s.stats.pending, r: s.stats.resolved })}
                >
                  <b className={cn("font-display text-[32px] font-bold leading-none tracking-[-0.03em]", s.openByPriority.urgent > 0 ? "text-status-danger-text" : "text-ink")}>{formatCount(s.open)}</b>
                  <span className="mt-1 text-[12.5px] font-bold uppercase tracking-[0.08em] text-ink-muted">{t("founder.overview.support.open", "Open")}</span>
                </Donut>
                <div className="flex min-w-[10rem] flex-1 flex-col gap-4">
                  <Legend segments={segments} />
                  <div className="grid grid-cols-2 gap-3">
                    <Figure label={t("founder.overview.support.stale", "Stale")} value={formatCount(s.stale)} tone={s.stale > 0 ? "amber" : undefined} hint={fmt(t("founder.overview.support.staleHint", "open over {d} days"), { d: STALE_TICKET_DAYS })} />
                    <Figure label={t("founder.overview.support.oldest", "Oldest open")} value={s.oldestOpenDays === null ? "-" : fmt(t("founder.overview.support.days", "{n} d"), { n: s.oldestOpenDays })} />
                  </div>
                </div>
              </div>
              {s.open > 0 && (
                <div className="grid gap-6 sm:grid-cols-2">
                  <div>
                    <SubHead>{t("founder.overview.support.byPriority", "Open by priority")}</SubHead>
                    <div className="flex flex-col gap-3">
                      {(["urgent", "high", "medium", "low"] as const).map((p) => (
                        <ProgressRow key={p} label={t(`founder.overview.pri.${p}`, PRIORITY_LABEL[p])} value={s.openByPriority[p]} pct={(s.openByPriority[p] / s.open) * 100} tone={PRIORITY_TONE[p]} />
                      ))}
                    </div>
                  </div>
                  <div>
                    <SubHead>{t("founder.overview.support.age", "Open tickets by age")}</SubHead>
                    <ColumnBars
                      ariaLabel={t("founder.overview.support.ageAria", "Open tickets grouped by how many days they have been open")}
                      items={s.ageBuckets.map((b) => ({
                        key: b.key,
                        value: b.count,
                        label: b.key === "d2" ? t("founder.overview.age.d2", "0-2 d") : b.key === "d7" ? t("founder.overview.age.d7", "3-7 d") : b.key === "d14" ? t("founder.overview.age.d14", "8-14 d") : t("founder.overview.age.older", "15+ d"),
                        tone: b.key === "d2" ? ("green" as const) : b.key === "d7" ? ("blue" as const) : b.key === "d14" ? ("amber" as const) : ("red" as const),
                      }))}
                    />
                  </div>
                </div>
              )}
                            {s.topOpen.length > 0 && (
                <div>
                  <SubHead>{t("founder.overview.support.topClients", "Clients with the most open tickets")}</SubHead>
                  <HBars items={s.topOpen.slice(0, 4).map((c) => ({ key: c.id, label: c.name, value: c.open, text: fmt(t("founder.overview.support.ofRaised", "{o} of {r}"), { o: c.open, r: c.raised }), tone: "amber" as const }))} />
                </div>
              )}
              </div>
              <div className="flex min-w-0 flex-col gap-5">
              <div>
                <SubHead>{t("founder.overview.support.monthly", "Tickets raised by month")}</SubHead>
                <AreaTrend items={s.monthly} tone="amber" ariaLabel={t("founder.overview.support.monthlyAria", "Tickets raised in each of the last six months")} />
              </div>
              {s.urgentList.length > 0 && (
                <div>
                  <SubHead>{t("founder.overview.support.first", "Needs a person first")}</SubHead>
                  <ul className="flex flex-col divide-y divide-ink/10">
                    {s.urgentList.slice(0, 4).map((r) => (
                      <li key={r.ticket_id}>
                        <Link href={`${SUPER_ADMIN_SUPPORT_TICKETS_PATH}?open=${encodeURIComponent(r.ticket_id)}`} className="-mx-2 flex flex-col gap-1 rounded-xl px-2 py-2 hover:bg-[#F3F8F5] max-sm:min-h-[44px]">
                          <span className="flex items-center gap-2">
                            <Pill tone={PRIORITY_TONE[r.priority] ?? "muted"}>{PRIORITY_LABEL[r.priority] ?? cap(r.priority)}</Pill>
                            <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-ink max-sm:text-[16px]" title={r.title}>{r.title}</span>
                          </span>
                          <span className="truncate text-[13.5px] text-ink-muted max-sm:text-[14.5px]">
                            #{r.ticket_id} · {r.tenant_name}
                            {r.ageDays !== null ? ` · ${fmt(t("founder.overview.support.ageOld", "{n} d old"), { n: r.ageDays })}` : ""}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              </div>
              </div>
            </>
          );
        }}
      </Async>
    </Section>
  );
}

// ============================================================================================================
// AI services
// ============================================================================================================

const PROVIDER_STATE: Record<ProviderState, { tone: Tone; key: string; label: string }> = {
  ready: { tone: "green", key: "founder.overview.pstate.ready", label: "Ready" },
  noKey: { tone: "red", key: "founder.overview.pstate.noKey", label: "No API key" },
  rejected: { tone: "red", key: "founder.overview.pstate.rejected", label: "Key rejected" },
  exhausted: { tone: "amber", key: "founder.overview.pstate.exhausted", label: "Credit exhausted" },
  off: { tone: "muted", key: "founder.overview.pstate.off", label: "Switched off" },
};

function ServiceRow({ name, part, onRetry }: { name: string; part: Part<ProviderSummary> | null; onRetry: () => void }) {
  const t = useT();
  return (
    <div className="rounded-2xl bg-[#F6FAF7] px-4 py-3.5 ring-1 ring-ink/5">
      <Async part={part} onRetry={onRetry} rows={1}>
        {(s) => {
          const issues = s.activeNoKey.length + s.keyRejected.length + s.creditExhausted.length;
          const tone: Tone = s.active === 0 ? "amber" : issues > 0 ? "red" : "green";
          return (
            <div className="flex items-center gap-4">
              <Ring pct={s.active === 0 ? 0 : (s.ready / s.active) * 100} tone={tone} size={62} stroke={8} ariaLabel={fmt(t("founder.overview.ai.ringAria", "{r} of {a} switched on providers ready"), { r: s.ready, a: s.active })}>
                <span className="text-[14.5px] font-bold tabular-nums text-ink">{s.ready}/{s.active}</span>
              </Ring>
              <div className="min-w-0 flex-1">
                <p className="text-[15.5px] font-semibold text-ink max-sm:text-[16px]">{name}</p>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {s.providers.map((p) => {
                    const st = PROVIDER_STATE[p.state];
                    return (
                      <li key={p.name} title={`${p.name}: ${t(st.key, st.label)}`} className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[13.5px] font-medium text-ink ring-1 ring-ink/10 max-sm:text-[14.5px]">
                        <i aria-hidden="true" className="block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: TONE_FILL[st.tone] }} />
                        <span className="truncate">{p.name}</span>
                        <span className="sr-only">{t(st.key, st.label)}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          );
        }}
      </Async>
    </div>
  );
}

const POOL_ROWS_SHOWN = 3;

function PoolBlock({ title, part, onRetry }: { title: string; part: Part<PoolSummary> | null; onRetry: () => void }) {
  const t = useT();
  return (
    <div>
      <SubHead>{title}</SubHead>
      <Async part={part} onRetry={onRetry} rows={2}>
        {(p) => (
          <div className="flex flex-col gap-2.5">
            {p.rows.slice(0, POOL_ROWS_SHOWN).map((r) => (
              <ProgressRow
                key={r.name}
                label={r.name}
                value={`${r.givenPct}% · ${formatCompactIn(r.given)} / ${formatCompactIn(r.account)} ${r.unit}`.trim()}
                pct={r.givenPct}
                tone={r.givenPct >= POOL_WARN_PCT ? "red" : r.givenPct >= 70 ? "amber" : "green"}
                title={`${formatCount(r.given)} of ${formatCount(r.account)} ${r.unit}`.trim()}
              />
            ))}
            {p.rows.length > POOL_ROWS_SHOWN && <p className="text-[13.5px] text-ink-muted">{fmt(t("founder.overview.ai.morePools", "and {n} more on Credits and Usage"), { n: p.rows.length - POOL_ROWS_SHOWN })}</p>}
            {p.rows.length === 0 && p.noAccount.length === 0 && <p className="text-[14px] text-ink-muted">{t("founder.overview.ai.noPools", "No provider is switched on.")}</p>}
            {p.noAccount.length > 0 && <p className="text-[14px] text-ink-muted max-sm:text-[15px]">{fmt(t("founder.overview.ai.noAccount", "No account balance set, so nothing can be handed out: {names}"), { names: p.noAccount.join(", ") })}</p>}
          </div>
        )}
      </Async>
    </div>
  );
}

export function AiSection(props: {
  llm: Part<ProviderSummary> | null;
  stt: Part<ProviderSummary> | null;
  tts: Part<ProviderSummary> | null;
  sttPool: Part<PoolSummary> | null;
  ttsPool: Part<PoolSummary> | null;
  onRetry: () => void;
}) {
  const t = useT();
  return (
    <Section
      id="ov-ai"
      accent="violet"
      index={5}
      icon={<Bot aria-hidden="true" />}
      title={t("founder.overview.ai.title", "AI services")}
      sub={t("founder.overview.ai.sub", "Are the model, speech and voice providers ready, and how much is handed out.")}
      links={[
        { href: SUPER_ADMIN_SETTINGS_PATH, label: t("sidebar.nav.aiServiceConsole", "AI Service Console") },
        { href: SUPER_ADMIN_TOKENS_PATH, label: t("sidebar.nav.tokens", "Credits and Usage") },
      ]}
    >
      <div className="flex flex-col gap-2.5">
        <ServiceRow name={t("founder.overview.ai.llm", "Language models (LLM)")} part={props.llm} onRetry={props.onRetry} />
        <ServiceRow name={t("founder.overview.ai.stt", "Speech to text (STT)")} part={props.stt} onRetry={props.onRetry} />
        <ServiceRow name={t("founder.overview.ai.tts", "Text to speech (TTS)")} part={props.tts} onRetry={props.onRetry} />
      </div>
      <ul aria-label={t("founder.overview.ai.legend", "Provider colours")} className="flex flex-wrap gap-x-4 gap-y-1">
        {(Object.keys(PROVIDER_STATE) as ProviderState[]).map((k) => (
          <li key={k} className="flex items-center gap-1.5 text-[13.5px] text-ink-muted max-sm:text-[14.5px]">
            <i aria-hidden="true" className="block h-2.5 w-2.5 rounded-full" style={{ background: TONE_FILL[PROVIDER_STATE[k].tone] }} />
            {t(PROVIDER_STATE[k].key, PROVIDER_STATE[k].label)}
          </li>
        ))}
      </ul>
      <PoolBlock title={t("founder.overview.ai.sttPool", "STT handed out to clients")} part={props.sttPool} onRetry={props.onRetry} />
      <PoolBlock title={t("founder.overview.ai.ttsPool", "TTS handed out to clients")} part={props.ttsPool} onRetry={props.onRetry} />
      <p className="text-[13.5px] leading-snug text-ink-muted max-sm:text-[14.5px]">{t("founder.overview.ai.poolNote", "Bars show what is given to clients, not what they use.")}</p>
    </Section>
  );
}

// ============================================================================================================
// Telephony and numbers
// ============================================================================================================

const money = (amount: number, currency: string) => `${currency} ${new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)}`;

export function TelephonySection({ telephony, numbers, onRetry }: { telephony: Part<TelephonySummary> | null; numbers: Part<NumbersSummary> | null; onRetry: () => void }) {
  const t = useT();
  return (
    <Section
      id="ov-telephony"
      accent="blue"
      index={6}
      className="xl:col-span-2"
      icon={<PhoneCall aria-hidden="true" />}
      title={t("founder.overview.tel.title", "Telephony and numbers")}
      sub={t("founder.overview.tel.sub", "Carriers, call capacity and the numbers clients hold.")}
      links={[
        { href: SUPER_ADMIN_TELEPHONY_PATH, label: t("sidebar.nav.telephony", "Telephony") },
        { href: SUPER_ADMIN_TENANT_TELEPHONY_PATH, label: t("sidebar.nav.tenantTelephony", "Tenant Telephony") },
      ]}
    >
      <div className="grid gap-6 xl:grid-cols-2 xl:gap-10">
      <div className="flex min-w-0 flex-col gap-5">
      <Async part={telephony} onRetry={onRetry} rows={2}>
        {(s) =>
          s.total === 0 ? (
            <EmptyNote>{t("founder.overview.tel.noCarriers", "No telephony carrier is set up yet.")}</EmptyNote>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <Ring pct={s.active === 0 ? 0 : (s.ready / s.active) * 100} tone={s.incomplete.length > 0 ? "red" : "blue"} size={74} stroke={9} ariaLabel={fmt(t("founder.overview.tel.ringAria", "{r} of {a} switched on carriers ready"), { r: s.ready, a: s.active })}>
                  <span className="text-[15.5px] font-bold tabular-nums text-ink">{s.ready}/{s.active}</span>
                </Ring>
                <div className="grid min-w-[10rem] flex-1 grid-cols-2 gap-3">
                  <Figure label={t("founder.overview.tel.carriers", "Carriers on")} value={`${s.active} / ${s.total}`} hint={fmt(t("founder.overview.tel.readyHint", "{n} ready to place calls"), { n: s.ready })} />
                  <Figure label={t("founder.overview.tel.capacity", "Call capacity")} value={formatCount(s.capacity)} hint={t("founder.overview.tel.capacityHint", "calls at once, ready carriers")} />
                </div>
              </div>
              {s.carriers.length > 0 && (
                <div>
                  <SubHead>{t("founder.overview.tel.capByCarrier", "Call capacity by carrier")}</SubHead>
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
                </div>
              )}
            </>
          )
        }
      </Async>
      </div>
      <div className="flex min-w-0 flex-col gap-5">
      <Async part={numbers} onRetry={onRetry} rows={2}>
        {(n) =>
          n.total === 0 ? (
            <EmptyNote>{t("founder.overview.tel.noNumbers", "No client holds a phone number yet.")}</EmptyNote>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
                <Donut
                  size={104}
                  stroke={13}
                  segments={[
                    { key: "on", label: t("founder.overview.tel.numOn", "Enabled"), value: n.enabled, tone: "blue" },
                    { key: "off", label: t("founder.overview.tel.numOff", "Switched off"), value: n.disabled, tone: "muted" },
                  ]}
                  ariaLabel={fmt(t("founder.overview.tel.numAria", "{e} numbers enabled, {d} switched off"), { e: n.enabled, d: n.disabled })}
                >
                  <b className="font-display text-[26px] font-bold leading-none tracking-[-0.03em] text-ink">{formatCount(n.total)}</b>
                  <span className="mt-1 text-[12px] font-bold uppercase tracking-[0.08em] text-ink-muted">{t("founder.overview.tel.numbersLabel", "Numbers")}</span>
                </Donut>
                <div className="flex min-w-[10rem] flex-1 flex-col gap-3">
                  <Legend
                    segments={[
                      { key: "on", label: t("founder.overview.tel.numOn", "Enabled"), value: n.enabled, tone: "blue" },
                      { key: "off", label: t("founder.overview.tel.numOff", "Switched off"), value: n.disabled, tone: "muted" },
                    ]}
                  />
                  <Figure label={t("founder.overview.tel.holders", "Clients with numbers")} value={formatCount(n.tenants)} />
                </div>
              </div>
              {n.byCarrier.length > 0 && (
                <div>
                  <SubHead>{t("founder.overview.tel.byCarrier", "Enabled numbers by carrier")}</SubHead>
                  <HBars items={n.byCarrier.map((c) => ({ key: c.label ?? "manual", label: c.label ?? t("founder.overview.tel.manual", "Added by hand"), value: c.count, text: formatCount(c.count), tone: "violet" as const }))} />
                </div>
              )}
              {n.monthlyFees.length > 0 && (
                <p className="text-[14px] text-ink-muted max-sm:text-[15px]">
                  {t("founder.overview.tel.fees", "Monthly fee of bought numbers:")} <b className="font-semibold text-ink">{n.monthlyFees.map((f) => money(f.amount, f.currency)).join(" · ")}</b>
                </p>
              )}
            </>
          )
        }
      </Async>
      </div>
      </div>
    </Section>
  );
}

// ============================================================================================================
// Audit
// ============================================================================================================

function ChainBlock({ chain, onVerify }: { chain: ChainCheck; onVerify: () => void }) {
  const t = useT();
  const result: AuditVerify | null = chain.state === "done" ? chain.result : null;
  return (
    <div className="rounded-xl bg-[#F6FAF7] px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[15px] font-semibold text-ink max-sm:text-[16px]">
            <ShieldCheck size={16} aria-hidden="true" className="shrink-0 text-accent-violet-500" />
            {t("founder.overview.audit.chain", "Log integrity")}
          </p>
          <p aria-live="polite" className="mt-0.5 text-[14px] text-ink-muted max-sm:text-[15px]">
            {chain.state === "idle" && t("founder.overview.audit.chainIdle", "Not checked in this visit. The check reads the whole log.")}
            {chain.state === "running" && t("founder.overview.audit.chainRunning", "Checking every row…")}
            {chain.state === "error" && <span className="text-status-danger-text">{chain.message}</span>}
            {result && result.ok && fmt(t("founder.overview.audit.chainOk", "Intact. {n} rows checked."), { n: formatCount(result.checked) })}
            {result && !result.ok && (
              <span className="text-status-danger-text">
                {result.first_bad_seq !== null ? fmt(t("founder.overview.audit.chainBadAt", "Broken at row {row}."), { row: result.first_bad_seq }) : t("founder.overview.audit.chainBad", "Broken.")} {result.reason ?? ""}
              </span>
            )}
          </p>
        </div>
        <BlueButton variant="outline" onClick={onVerify} disabled={chain.state === "running"} className="!px-3.5 !py-2 max-sm:min-h-[44px]">
          {chain.state === "done" || chain.state === "error" ? t("founder.overview.audit.again", "Check again") : t("founder.overview.audit.verify", "Check now")}
        </BlueButton>
      </div>
    </div>
  );
}

export function AuditSection({ audit, chain, onVerify, onRetry }: { audit: Part<AuditWindow> | null; chain: ChainCheck; onVerify: () => void; onRetry: () => void }) {
  const t = useT();
  const count = (n: number | null) => (n === null ? "-" : formatCount(n));
  const outcomeTone = (o: string): Tone => (OUTCOME_TONE[o] === "danger" ? "red" : OUTCOME_TONE[o] === "warning" ? "amber" : "green");
  return (
    <Section
      id="ov-audit"
      accent="muted"
      index={7}
      className="xl:col-span-2"
      icon={<Activity aria-hidden="true" />}
      title={t("founder.overview.audit.title", "Audit and security")}
      sub={fmt(t("founder.overview.audit.sub", "What changed on the platform in the last {d} days."), { d: AUDIT_WINDOW_DAYS })}
      links={[{ href: SUPER_ADMIN_AUDIT_LOGS_PATH, label: t("sidebar.nav.auditLogs", "Audit Logs") }]}
    >
      <Async part={audit} onRetry={onRetry} rows={3}>
        {(a) => {
          const o = auditOutcomes(a.total, a.failures, a.refused);
          const segments: DonutSegment[] = o
            ? [
                { key: "done", label: t("founder.overview.audit.done", "Done"), value: o.done, tone: "green" },
                { key: "failed", label: t("founder.overview.audit.failed", "Failed"), value: o.failed, tone: "red" },
                { key: "refused", label: t("founder.overview.audit.refused", "Refused"), value: o.refused, tone: "amber" },
              ]
            : [];
          return (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:gap-9">
              <div className="flex flex-col gap-5">
                {o ? (
                  <div className="flex flex-wrap items-center gap-x-7 gap-y-4">
                    <Donut segments={segments} size={124} stroke={15} ariaLabel={fmt(t("founder.overview.audit.donutAria", "{d} done, {f} failed, {r} refused"), { d: o.done, f: o.failed, r: o.refused })}>
                      <b className="font-display text-[30px] font-bold leading-none tracking-[-0.03em] text-ink">{formatCount(o.total)}</b>
                      <span className="mt-1 text-[12.5px] font-bold uppercase tracking-[0.08em] text-ink-muted">{t("founder.overview.audit.events", "Events")}</span>
                    </Donut>
                    <Legend segments={segments} />
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-3">
                    <Figure label={t("founder.overview.audit.events", "Events")} value={count(a.total)} />
                    <Figure label={t("founder.overview.audit.failed", "Failed")} value={count(a.failures)} tone={a.failures ? "red" : undefined} />
                    <Figure label={t("founder.overview.audit.refused", "Refused")} value={count(a.refused)} tone={a.refused ? "amber" : undefined} />
                  </div>
                )}
                <ChainBlock chain={chain} onVerify={onVerify} />
              </div>
              <div className="min-w-0">
                <SubHead>{t("founder.overview.audit.latest", "Latest events")}</SubHead>
                {a.recent.length === 0 ? (
                  <EmptyNote>{t("founder.overview.audit.empty", "No events were recorded in this period.")}</EmptyNote>
                ) : (
                  <ol className="relative ml-1.5 flex flex-col gap-3.5 border-l-2 border-[#E3EEE7] pl-5">
                    {a.recent.map((r) => (
                      <li key={r.id} className="relative">
                        <i aria-hidden="true" className="absolute -left-[27px] top-1 block h-3 w-3 rounded-full ring-4 ring-white" style={{ background: TONE_FILL[outcomeTone(r.outcome)] }} />
                        <div className="flex items-start justify-between gap-3">
                          <p className="line-clamp-2 min-w-0 text-[14.5px] leading-snug text-ink max-sm:text-[15.5px]" title={r.summary}>{r.summary}</p>
                          <Pill tone={outcomeTone(r.outcome)}>{OUTCOME_LABEL[r.outcome] ?? cap(r.outcome)}</Pill>
                        </div>
                        <p className="mt-0.5 truncate text-[13.5px] text-ink-muted max-sm:text-[14.5px]">
                          {r.actor_email} · {timeAgo(r.occurred_at, t)}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          );
        }}
      </Async>
    </Section>
  );
}
