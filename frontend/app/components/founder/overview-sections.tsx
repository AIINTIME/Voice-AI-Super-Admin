"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { Activity, Bot, Building2, Headset, PhoneCall, type LucideIcon } from "lucide-react";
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
import { OUTCOME_LABEL, OUTCOME_TONE } from "@/app/components/audit/audit-view";
import { formatCount } from "@/app/components/founder/client-portfolio-model";
import type { AuditWindow, Part } from "@/app/components/founder/overview-api";
import {
  AUDIT_WINDOW_DAYS,
  STALE_TICKET_DAYS,
  TICKET_LIST_LIMIT,
  auditOutcomes,
  pct,
  type NumbersSummary,
  type RechargeSummary,
  type ProviderState,
  type ProviderSummary,
  type TelephonySummary,
  type TenantSummary,
  type TicketSummary,
} from "@/app/components/founder/overview-model";
import { AreaTrend, ColumnBars, Donut, Funnel, HBars, Legend, Ring, type DonutSegment } from "@/app/components/founder/overview-charts";
import { RechargePanel } from "@/app/components/founder/overview-recharge";
import { providerKey } from "@/app/components/founder/overview-model";
import { Async, EmptyNote, Figure, Pill, ProgressRow, Section, SplitBar, SubHead, TONE_FILL, type Segment, type Tone } from "@/app/components/founder/overview-ui";
import { TENANT_DB_STATUS_LABEL, type TenantDbStatus } from "@/app/components/tenants/tenant-api";

/** Singular or plural text from two language keys: `<key>.one` and `<key>.other`. `{n}` is the count, written with Indian digit grouping. */
export const pl = (t: TFn, key: string, n: number, one: string, other: string, params: Record<string, string | number> = {}) =>
  fmt(t(`${key}.${n === 1 ? "one" : "other"}`, n === 1 ? one : other), { n: formatCount(n), ...params });

export const STATUS_TONE: Record<TenantDbStatus, Tone> = { active: "green", onboarding: "amber", suspended: "red" };
export const PRIORITY_TONE: Record<string, Tone> = { urgent: "red", high: "amber", medium: "violet", low: "muted" };
export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// ============================================================================================================
// Summary cards (the strip under the page header)
// ============================================================================================================

export type TileState = { status: "loading" } | { status: "error" } | { status: "ok"; value: ReactNode; hint?: ReactNode; tone?: Tone; visual?: ReactNode };

/** Reads one call into a figure: loading, error, or the numbers. `visual` is the small chart beside the figure. */
export function tileOf<T>(part: Part<T> | null, make: (data: T) => { value: ReactNode; hint?: ReactNode; tone?: Tone; visual?: ReactNode }): TileState {
  if (part === null) return { status: "loading" };
  if (!part.ok) return { status: "error" };
  return { status: "ok", ...make(part.data) };
}

/** The colour of a card is the worst colour of its figures: red, then amber, otherwise green. */
export function worstTone(...states: TileState[]): Tone {
  const tones = states.map((s) => (s.status === "ok" ? s.tone : undefined));
  return tones.includes("red") ? "red" : tones.includes("amber") ? "amber" : "green";
}

/** One card that groups the figures of a topic. Its header names the topic; each figure inside links to its own page. */
export function SummaryCard({ index = 0, tone = "green", icon: Icon, title, sub, children }: { index?: number; tone?: Tone; icon: LucideIcon; title: string; sub: string; children: ReactNode }) {
  const color = TONE_FILL[tone];
  const id = `ov-summary-${index}`;
  return (
    <section
      aria-labelledby={id}
      style={{ "--i": index, backgroundImage: `linear-gradient(180deg, ${color}1a 0, transparent 110px)` } as CSSProperties}
      className="ov-rise relative flex min-w-0 flex-col overflow-hidden rounded-[24px] bg-white/90 shadow-[0_10px_30px_rgba(41,123,85,0.09),inset_0_1px_0_#fff]"
    >
      <header className="flex items-center gap-3.5 px-4 pb-3 pt-5 sm:px-5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl" style={{ background: `${color}1f`, color, boxShadow: `inset 0 0 0 1px ${color}2e` }}>
          <Icon size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id={id} className="font-display text-[18px] font-bold leading-tight tracking-[-0.015em] text-ink sm:text-[20px]">{title}</h2>
          <p className="mt-0.5 text-[14px] leading-snug text-ink-muted max-sm:text-[15px]">{sub}</p>
        </div>
      </header>
      <div className="flex min-w-0 flex-1 flex-col divide-y divide-ink/10 border-t border-ink/10">{children}</div>
    </section>
  );
}

/** One figure in a summary card: a bold label, the number, a short hint and a small chart. The whole block opens the page that holds the detail. */
export function MetricBlock({ href, label, state }: { href: string; label: string; state: TileState }) {
  const t = useT();
  const tone = state.status === "ok" ? state.tone : undefined;
  return (
    <Link href={href} className="group flex min-w-0 flex-col gap-2 px-4 py-4 transition-colors hover:bg-[#F3F8F5]/80 sm:px-5 max-sm:min-h-[44px]">
      <span className="flex items-center gap-2">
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

/** A strip under a card's figures: one bar split into parts, with a legend. */
export function CardMix({ title, segments, ariaLabel }: { title: string; segments: Segment[]; ariaLabel: string }) {
  return (
    <div className="flex flex-1 flex-col justify-center px-4 py-4 sm:px-5">
      <SubHead>{title}</SubHead>
      <SplitBar segments={segments} ariaLabel={ariaLabel} />
    </div>
  );
}

/** LLM, STT and TTS side by side: how many of each are switched on and ready, out of how many are set up. */
export function ServiceBreakdown({ parts }: { parts: { key: string; label: string; part: Part<ProviderSummary> | null }[] }) {
  const t = useT();
  return (
    <ul className="grid grid-cols-3 gap-3 px-4 pb-4 sm:px-5">
      {parts.map(({ key, label, part }) => {
        const s = part && part.ok ? part.data : null;
        const tone: Tone = !s ? "muted" : s.active === 0 ? "amber" : s.ready < s.active ? "red" : "green";
        return (
          <li key={key} className="min-w-0 rounded-xl bg-[#F6FAF7] px-3 py-2.5 ring-1 ring-ink/5">
            <p className="text-[14px] font-bold uppercase tracking-[0.07em] text-ink">{label}</p>
            <p className="mt-0.5 font-display text-[22px] font-bold leading-tight tabular-nums text-ink">{s ? `${s.ready}/${s.active}` : part === null ? "…" : "-"}</p>
            <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-[#E3EEE7]" aria-hidden="true">
              <i className="ov-grow block h-full rounded-full" style={{ width: `${s && s.active > 0 ? (s.ready / s.active) * 100 : 0}%`, background: TONE_FILL[tone] }} />
            </span>
            <p className="mt-1 text-[13px] text-ink-muted max-sm:text-[14px]">{s ? fmt(t("founder.overview.svc.setUp", "{n} set up"), { n: s.total }) : t("founder.overview.unavailable", "Unavailable")}</p>
          </li>
        );
      })}
    </ul>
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
      className="xl:col-span-2"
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
            <div className="grid gap-6 xl:grid-cols-2 xl:gap-10">
              <div className="flex min-w-0 flex-col gap-5">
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
              </div>
              <div className="flex min-w-0 flex-col gap-5">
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
              </div>
            </div>
          );
        }}
      </Async>
    </Section>
  );
}

// ============================================================================================================
// Support
// ============================================================================================================

export const PRIORITY_LABEL: Record<string, string> = { urgent: "Urgent", high: "High", medium: "Medium", low: "Low" };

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
                <div className="flex min-w-0 flex-col gap-6">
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
                  <div>
                    <SubHead>{t("founder.overview.support.byPriority", "Open by priority")}</SubHead>
                    <div className="flex flex-col gap-3">
                      {(["urgent", "high", "medium", "low"] as const).map((p) => (
                        <ProgressRow key={p} label={t(`founder.overview.pri.${p}`, PRIORITY_LABEL[p])} value={s.openByPriority[p]} pct={(s.openByPriority[p] / s.open) * 100} tone={PRIORITY_TONE[p]} />
                      ))}
                    </div>
                  </div>
                  )}
                </div>
                <div className="flex min-w-0 flex-col gap-6">
              <div>
                <SubHead>{t("founder.overview.support.monthly", "Tickets raised by month")}</SubHead>
                <AreaTrend items={s.monthly} tone="amber" ariaLabel={t("founder.overview.support.monthlyAria", "Tickets raised in each of the last six months")} />
              </div>
                  {s.open > 0 && (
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
                  )}
                </div>
              </div>
              {s.topOpen.length > 0 && (
                <div>
                  <SubHead>{t("founder.overview.support.topClients", "Clients with the most open tickets")}</SubHead>
                  {(() => {
                    // The cards share the full row: one client gets one wide card, four get four. A wide card puts its bar beside the name.
                    const top = s.topOpen.slice(0, 4);
                    const wide = top.length <= 2;
                    const cols = ["lg:grid-cols-1", "lg:grid-cols-2", "lg:grid-cols-3", "lg:grid-cols-4"][top.length - 1];
                    return (
                      <ul className={cn("grid gap-3", top.length > 1 && "sm:grid-cols-2", cols)}>
                        {top.map((c) => {
                          const share = c.raised > 0 ? Math.round((c.open / c.raised) * 100) : 0;
                          return (
                            <li key={c.id} className="min-w-0 rounded-xl bg-[#F6FAF7] px-4 py-3 ring-1 ring-ink/5">
                              <div className={cn("flex gap-x-6 gap-y-2.5", wide ? "flex-wrap items-center" : "flex-col")}>
                                <div className="flex min-w-0 items-center gap-3 sm:min-w-[14rem]">
                                  <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[13px] font-bold text-[#9A5B00]" style={{ boxShadow: `0 0 0 2.5px ${TONE_FILL.amber}` }}>
                                    {c.name.split(" ").map((w) => w[0]).filter(Boolean).slice(0, 2).join("").toUpperCase() || "?"}
                                  </span>
                                  <div className="min-w-0">
                                    <p className="truncate text-[15px] font-semibold text-ink max-sm:text-[16px]" title={c.name}>{c.name}</p>
                                    <p className="text-[13.5px] text-ink-muted max-sm:text-[14.5px]">{fmt(t("founder.overview.support.ofRaisedLong", "{o} open of {r} raised"), { o: c.open, r: c.raised })}</p>
                                  </div>
                                </div>
                                <div className={cn("flex items-center gap-3", wide && "min-w-[12rem] flex-1")}>
                                  <span className="block h-2 flex-1 overflow-hidden rounded-full bg-[#E6EFEA]" aria-hidden="true">
                                    <i className="ov-grow block h-full rounded-full" style={{ width: `${c.raised > 0 ? Math.max(4, share) : 0}%`, background: `linear-gradient(90deg, ${TONE_FILL.amber}, ${TONE_FILL.amber}bb)` }} />
                                  </span>
                                  {wide && <span className="shrink-0 text-[13.5px] font-semibold tabular-nums text-ink">{fmt(t("founder.overview.support.stillOpen", "{p}% still open"), { p: share })}</span>}
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    );
                  })()}
                </div>
              )}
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

export const PROVIDER_STATE: Record<ProviderState, { tone: Tone; key: string; label: string }> = {
  ready: { tone: "green", key: "founder.overview.pstate.ready", label: "Ready" },
  noKey: { tone: "red", key: "founder.overview.pstate.noKey", label: "No API key" },
  rejected: { tone: "red", key: "founder.overview.pstate.rejected", label: "Key rejected" },
  exhausted: { tone: "amber", key: "founder.overview.pstate.exhausted", label: "Credit exhausted" },
  off: { tone: "muted", key: "founder.overview.pstate.off", label: "Switched off" },
};

function ServiceRow({ name, part, onRetry, selected, onPick }: { name: string; part: Part<ProviderSummary> | null; onRetry: () => void; selected: string | null; onPick: (name: string) => void }) {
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
                      <li key={p.name} className="max-w-full">
                        <button
                          type="button"
                          aria-pressed={selected !== null && providerKey(p.name) === providerKey(selected)}
                          onClick={() => onPick(p.name)}
                          title={`${p.name}: ${t(st.key, st.label)}`}
                          className={cn(
                            "inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-[13.5px] font-medium text-ink ring-1 transition-colors max-sm:min-h-[44px] max-sm:text-[14.5px]",
                            selected !== null && providerKey(p.name) === providerKey(selected) ? "bg-[#EFEAFD] ring-accent-violet-500/60" : "bg-white ring-ink/10 hover:bg-[#F3F8F5]"
                          )}
                        >
                          <i aria-hidden="true" className="block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: TONE_FILL[st.tone] }} />
                          <span className="truncate">{p.name}</span>
                          {p.state === "ready" ? <span className="sr-only">{t(st.key, st.label)}</span> : <span className="shrink-0 text-[12.5px] font-normal text-ink-muted">{t(st.key, st.label)}</span>}
                        </button>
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

export function AiSection(props: {
  llm: Part<ProviderSummary> | null;
  stt: Part<ProviderSummary> | null;
  tts: Part<ProviderSummary> | null;
  recharge: Part<RechargeSummary> | null;
  onRetry: () => void;
}) {
  const t = useT();
  // The provider chosen in the rings, or null for every provider. Choosing the same one again clears it.
  const [picked, setPicked] = useState<string | null>(null);
  const pick = (name: string) => setPicked((cur) => (cur !== null && providerKey(cur) === providerKey(name) ? null : name));
  return (
    <Section
      id="ov-ai"
      accent="violet"
      index={5}
      className="xl:col-span-2"
      icon={<Bot aria-hidden="true" />}
      title={t("founder.overview.ai.title", "AI services")}
      sub={t("founder.overview.ai.subPick", "Which providers are connected, and which need a recharge. Pick a provider to see only its status.")}
      links={[
        { href: SUPER_ADMIN_SETTINGS_PATH, label: t("sidebar.nav.aiServiceConsole", "AI Service Console") },
        { href: SUPER_ADMIN_TOKENS_PATH, label: t("sidebar.nav.tokens", "Credits and Usage") },
      ]}
    >
      <RechargePanel
        part={props.recharge}
        onRetry={props.onRetry}
        provider={picked}
        onClearProvider={() => setPicked(null)}
        lead={
          <div className="flex flex-col gap-2.5">
            <ServiceRow name={t("founder.overview.ai.llm", "Language models (LLM)")} part={props.llm} onRetry={props.onRetry} selected={picked} onPick={pick} />
            <ServiceRow name={t("founder.overview.ai.stt", "Speech to text (STT)")} part={props.stt} onRetry={props.onRetry} selected={picked} onPick={pick} />
            <ServiceRow name={t("founder.overview.ai.tts", "Text to speech (TTS)")} part={props.tts} onRetry={props.onRetry} selected={picked} onPick={pick} />
          </div>
        }
      />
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

export function AuditSection({ audit, onRetry }: { audit: Part<AuditWindow> | null; onRetry: () => void }) {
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
      title={t("founder.overview.audit.title", "Audit and Security")}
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
                    <Donut segments={segments} size={140} stroke={16} ariaLabel={fmt(t("founder.overview.audit.donutAria", "{d} done, {f} failed, {r} refused"), { d: o.done, f: o.failed, r: o.refused })}>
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
                {o && (
                  <div className="grid grid-cols-2 gap-3 border-t border-ink/10 pt-4">
                    <Figure label={t("founder.overview.audit.success", "Success rate")} value={`${pct(o.done, o.total)}%`} hint={fmt(t("founder.overview.audit.successHint", "{n} of {m} events done"), { n: formatCount(o.done), m: formatCount(o.total) })} />
                    <Figure label={t("founder.overview.audit.needLook", "Failed or refused")} value={formatCount(o.failed + o.refused)} tone={o.failed + o.refused > 0 ? "amber" : undefined} hint={fmt(t("founder.overview.audit.needLookHint", "in the last {d} days"), { d: AUDIT_WINDOW_DAYS })} />
                  </div>
                )}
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
