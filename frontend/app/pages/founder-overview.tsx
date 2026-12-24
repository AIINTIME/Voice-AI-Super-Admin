"use client";

import { useMemo } from "react";
import { Layers, LayoutGrid, LifeBuoy, Users } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import {
  FOUNDER_CLIENT_PORTFOLIO_PATH,
  SUPER_ADMIN_AUDIT_LOGS_PATH,
  SUPER_ADMIN_MANAGE_TENANTS_PATH,
  SUPER_ADMIN_SETTINGS_PATH,
  SUPER_ADMIN_SUPPORT_TICKETS_PATH,
  SUPER_ADMIN_TELEPHONY_PATH,
} from "@/app/common/lib/routes";
import { fmt } from "@/app/components/dashboard/widgets";
import { formatCount } from "@/app/components/founder/client-portfolio-model";
import { Ring, Sparkline } from "@/app/components/founder/overview-charts";
import { mapPart, type OverviewData, type Part } from "@/app/components/founder/overview-api";
import {
  auditOutcomes,
  buildAttention,
  immediateAttention,
  withSampleItems,
  buildRecharge,
  type RechargeSummary,
  pct,
  summarizeNumbers,
  summarizePool,
  summarizeProviders,
  summarizeTelephony,
  summarizeTenants,
  summarizeTickets,
} from "@/app/components/founder/overview-model";
import { FOUNDER_OVERVIEW_SAMPLE_ALERTS, SAMPLE_ATTENTION_ITEMS } from "@/app/mockup-data/founder-overview-attention";
import { AttentionPanel } from "@/app/components/founder/overview-attention";
import { AiSection, AuditSection, CardMix, ClientsSection, MetricBlock, ServiceBreakdown, SummaryCard, SupportSection, TelephonySection, tileOf, worstTone, type TileState } from "@/app/components/founder/overview-sections";
import { useFounderOverview } from "@/app/components/founder/use-founder-overview";
import { TopBar } from "@/app/components/layout/top-bar";
import "@/app/components/founder/overview.css";

const ok = <T,>(part: Part<T> | null): T | null => (part && part.ok ? part.data : null);

/** How many of the calls have answered, and how many of those failed. */
function sourceCounts(data: OverviewData) {
  const parts = Object.values(data);
  return { total: parts.length, loaded: parts.filter((p) => p !== null).length, failed: parts.filter((p) => p !== null && !p.ok).length };
}

/**
 * Founder > Founder Overview. One page that sums up the Super Admin: what needs the Founder's eye first,
 * six headline tiles with small charts, then one card per area (clients, support, AI services, telephony and numbers, audit) and a card that says
 * what the platform cannot show yet. Each card links to its detail page.
 *
 * Everything is read from endpoints that already exist (see overview-api.ts) and worked out by the rules in overview-model.ts. Every chart draws
 * numbers from those answers; nothing is invented. Revenue, calls and consumption are not recorded by the platform, so the page says so (Data
 * coverage) and shows no figure for them. The Dashboard is not read or changed.
 * Access: the whole app sits behind the Super Admin sign-in (SuperAdminLayout) and every endpoint needs a Super Admin token, so no tenant-facing
 * screen can reach this page or its data.
 */
export default function FounderOverviewPage() {
  const t = useT();
  const { data, now, refresh, refreshing } = useFounderOverview();

  // Each call is turned into the numbers of its section. A call that is still loading or failed stays null or an error, so its section shows that.
  const tenants = useMemo(() => mapPart(data.tenants, (rows) => summarizeTenants(rows, now)), [data.tenants, now]);
  const tickets = useMemo(() => mapPart(data.tickets, (rows) => summarizeTickets(rows, now)), [data.tickets, now]);
  const llm = useMemo(() => mapPart(data.llm, summarizeProviders), [data.llm]);
  const stt = useMemo(() => mapPart(data.stt, summarizeProviders), [data.stt]);
  const tts = useMemo(() => mapPart(data.tts, summarizeProviders), [data.tts]);
  const sttPool = useMemo(() => mapPart(data.sttPool, summarizePool), [data.sttPool]);
  const ttsPool = useMemo(() => mapPart(data.ttsPool, summarizePool), [data.ttsPool]);
  const telephony = useMemo(() => mapPart(data.telephony, summarizeTelephony), [data.telephony]);
  const numbers = useMemo(() => mapPart(data.numbers, summarizeNumbers), [data.numbers]);

  // Recharge and connection of the AI providers. It waits for all six calls; a kind whose list failed is left out and named in the panel.
  const recharge = useMemo<Part<RechargeSummary> | null>(() => {
    const parts = [data.llm, data.stt, data.tts, data.llmPool, data.sttPool, data.ttsPool];
    if (parts.some((p) => p === null)) return null;
    const rows = <T,>(p: Part<T[]> | null) => (p && p.ok ? p.data : null);
    return {
      ok: true,
      data: buildRecharge({
        lists: { LLM: rows(data.llm), STT: rows(data.stt), TTS: rows(data.tts) },
        pools: {
          LLM: rows(data.llmPool)?.map((p) => ({ provider_name: p.provider_name, given_total: p.given_total })) ?? null,
          STT: rows(data.sttPool),
          TTS: rows(data.ttsPool),
        },
      }),
    };
  }, [data.llm, data.stt, data.tts, data.llmPool, data.sttPool, data.ttsPool]);

  const audit = ok(data.audit);
  const attention = useMemo(
    () =>
      immediateAttention(buildAttention({
        tenants: ok(tenants),
        tickets: ok(tickets),
        ai: { LLM: ok(llm), STT: ok(stt), TTS: ok(tts) },
        pools: { STT: ok(sttPool), TTS: ok(ttsPool) },
        telephony: ok(telephony),
        audit: { failures: audit?.failures ?? null, refused: audit?.refused ?? null },
        chain: null,
        recharge: ok(recharge),
      })),
    [tenants, tickets, llm, stt, tts, sttPool, ttsPool, telephony, audit, recharge]
  );
  const sources = sourceCounts(data);
  // The sample alerts fill the areas with nothing critical, once every source has answered without an error. They are labelled in the panel.
  const sourcesClean = sources.loaded === sources.total && sources.failed === 0;
  const attentionShown = useMemo(() => (FOUNDER_OVERVIEW_SAMPLE_ALERTS && sourcesClean ? withSampleItems(attention, SAMPLE_ATTENTION_ITEMS) : attention), [attention, sourcesClean]);


  // The AI tile adds the three provider kinds together: all three must have answered for it to read.
  const aiParts = [llm, stt, tts];
  const aiTile: TileState = aiParts.some((p) => p === null)
    ? { status: "loading" }
    : aiParts.some((p) => p && !p.ok)
      ? { status: "error" }
      : (() => {
          const all = aiParts.map((p) => ok(p)!);
          const active = all.reduce((n, s) => n + s.active, 0);
          const ready = all.reduce((n, s) => n + s.ready, 0);
          const tone = active === 0 ? "amber" : ready < active ? "red" : "green";
          return {
            status: "ok",
            value: `${ready} / ${active}`,
            hint: t("founder.overview.kpi.aiHint", "switched on providers ready"),
            tone,
            visual: (
              <Ring pct={active === 0 ? 0 : (ready / active) * 100} tone={tone} size={54} stroke={7} ariaLabel={fmt(t("founder.overview.ai.ringAria", "{r} of {a} switched on providers ready"), { r: ready, a: active })}>
                <span className="text-[13.5px] font-bold tabular-nums text-ink">{active === 0 ? 0 : pct(ready, active)}%</span>
              </Ring>
            ),
          } as const;
        })();

  const numbersOk = ok(numbers);
  const okTenants = ok(tenants);
  const okTickets = ok(tickets);

  // The figures of the three summary cards.
  const activeTile = tileOf(tenants, (s) => ({
    value: formatCount(s.active),
    hint: fmt(t("founder.overview.kpi.activeHint", "of {n} clients, {o} on verification"), { n: s.total, o: s.onboarding }),
    tone: "green",
    visual: (
      <Ring pct={s.activePct} size={54} stroke={7} ariaLabel={fmt(t("founder.overview.kpi.activeAria", "{p}% of clients are active"), { p: s.activePct })}>
        <span className="text-[13.5px] font-bold tabular-nums text-ink">{s.activePct}%</span>
      </Ring>
    ),
  }));
  const newTile = tileOf(tenants, (s) => ({
    value: formatCount(s.signups30),
    hint: fmt(t("founder.overview.kpi.newHint", "last 30 days, {n} before"), { n: s.signupsPrev30 }),
    visual: <Sparkline values={s.monthly.map((m) => m.count)} ariaLabel={t("founder.overview.clients.monthlyAria", "Clients signed up in each of the last six months")} />,
  }));
  const ticketTile = tileOf(tickets, (s) => ({
    value: formatCount(s.open),
    hint: fmt(t("founder.overview.kpi.ticketsHint", "{u} urgent, {s} stale"), { u: s.openByPriority.urgent, s: s.stale }),
    tone: s.openByPriority.urgent > 0 ? "red" : s.stale > 0 ? "amber" : "green",
    visual: <Sparkline tone="amber" values={s.monthly.map((m) => m.count)} ariaLabel={t("founder.overview.support.monthlyAria", "Tickets raised in each of the last six months")} />,
  }));
  const sipTile = tileOf(telephony, (s) => {
    const tone = s.incomplete.length > 0 ? ("red" as const) : s.ready === 0 ? ("amber" as const) : ("green" as const);
    return {
      value: `${s.ready} / ${s.active}`,
      hint: fmt(numbersOk ? t("founder.overview.kpi.sipHint", "ready, {c} calls at once, {n} numbers on") : t("founder.overview.kpi.sipOnly", "ready, {c} calls at once"), { c: formatCount(s.capacity), n: numbersOk?.enabled ?? 0 }),
      tone,
      visual: (
        <Ring pct={s.active === 0 ? 0 : (s.ready / s.active) * 100} tone={tone} size={54} stroke={7} ariaLabel={fmt(t("founder.overview.tel.ringAria", "{r} of {a} switched on carriers ready"), { r: s.ready, a: s.active })}>
          <span className="text-[13.5px] font-bold tabular-nums text-ink">{s.active === 0 ? 0 : pct(s.ready, s.active)}%</span>
        </Ring>
      ),
    };
  });
  const failedTile = tileOf(data.audit, (a) => {
    const o = auditOutcomes(a.total, a.failures, a.refused);
    return {
      value: a.failures === null ? "-" : formatCount(a.failures),
      hint: a.total === null ? undefined : fmt(t("founder.overview.kpi.failedHint", "last 7 days, of {n} events"), { n: formatCount(a.total) }),
      tone: a.failures ? "amber" : a.failures === 0 ? "green" : undefined,
      visual: o ? (
        <Ring pct={pct(o.done, o.total)} tone={o.failed > 0 ? "amber" : "green"} size={54} stroke={7} ariaLabel={fmt(t("founder.overview.kpi.doneAria", "{p}% of events were done"), { p: pct(o.done, o.total) })}>
          <span className="text-[13.5px] font-bold tabular-nums text-ink">{pct(o.done, o.total)}%</span>
        </Ring>
      ) : undefined,
    };
  });

  return (
    <div className="sa-page flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("founder.founderOverview.title", "Founder's Overview")}
        subtitle={t("founder.founderOverview.subtitle", "A single view of how the business is doing.")}
        icon={<LayoutGrid size={22} strokeWidth={2} />}
      />
      <div aria-busy={refreshing} className="sa-scroll scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2.5 pb-5 pt-2.5 sm:px-4 sm:pt-4">
        <div className="mx-auto flex w-full max-w-[1760px] flex-col gap-4">

          <section aria-label={t("founder.overview.kpi.label", "Headline figures")} className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* 1. Clients */}
            <SummaryCard index={2} tone={worstTone(activeTile)} icon={Users} title={t("founder.overview.card.clients", "Clients Overview")} sub={t("founder.overview.card.clientsSub", "Who is signed up and live.")}>
              <MetricBlock href={SUPER_ADMIN_MANAGE_TENANTS_PATH} label={t("founder.overview.kpi.active", "Active clients")} state={activeTile} />
              <MetricBlock href={FOUNDER_CLIENT_PORTFOLIO_PATH} label={t("founder.overview.kpi.new", "New clients")} state={newTile} />
              {okTenants && (
                <CardMix
                  title={t("founder.overview.card.clientMix", "Clients by status")}
                  ariaLabel={fmt(t("founder.overview.card.clientMixAria", "{a} active, {o} on verification, {s} inactive"), { a: okTenants.active, o: okTenants.onboarding, s: okTenants.suspended })}
                  segments={[
                    { key: "active", label: t("founder.overview.clients.active", "Active"), value: okTenants.active, tone: "green" },
                    { key: "onboarding", label: t("founder.overview.clients.onboarding", "On verification"), value: okTenants.onboarding, tone: "amber" },
                    { key: "suspended", label: t("founder.overview.clients.suspended", "Inactive"), value: okTenants.suspended, tone: "red" },
                  ]}
                />
              )}
            </SummaryCard>

            {/* 2. Services: AI providers and SIP call providers */}
            <SummaryCard index={3} tone={worstTone(aiTile, sipTile)} icon={Layers} title={t("founder.overview.card.service", "Service Overview")} sub={t("founder.overview.card.serviceSub", "AI and call providers, and if they are ready.")}>
              <div>
                <MetricBlock href={SUPER_ADMIN_SETTINGS_PATH} label={t("founder.overview.kpi.ai", "AI services ready")} state={aiTile} />
                <ServiceBreakdown
                  parts={[
                    { key: "llm", label: t("founder.overview.ai.kindLlm", "LLM"), part: llm },
                    { key: "stt", label: t("founder.overview.ai.kindStt", "STT"), part: stt },
                    { key: "tts", label: t("founder.overview.ai.kindTts", "TTS"), part: tts },
                  ]}
                />
              </div>
              <MetricBlock href={SUPER_ADMIN_TELEPHONY_PATH} label={t("founder.overview.kpi.sip", "SIP call providers")} state={sipTile} />
            </SummaryCard>

            {/* 3. Support and audit */}
            <SummaryCard index={4} tone={worstTone(ticketTile, failedTile)} icon={LifeBuoy} title={t("founder.overview.card.support", "Support and Audit")} sub={t("founder.overview.card.supportSub", "Failed actions and open tickets.")}>
              <MetricBlock href={SUPER_ADMIN_AUDIT_LOGS_PATH} label={t("founder.overview.kpi.failed", "Failed actions")} state={failedTile} />
              <MetricBlock href={SUPER_ADMIN_SUPPORT_TICKETS_PATH} label={t("founder.overview.kpi.tickets", "Open tickets")} state={ticketTile} />
              {okTickets && okTickets.open > 0 && (
                <CardMix
                  title={t("founder.overview.support.byPriority", "Open by priority")}
                  ariaLabel={fmt(t("founder.overview.card.priorityAria", "{u} urgent, {h} high, {m} medium, {l} low"), { u: okTickets.openByPriority.urgent, h: okTickets.openByPriority.high, m: okTickets.openByPriority.medium, l: okTickets.openByPriority.low })}
                  segments={[
                    { key: "urgent", label: t("founder.overview.pri.urgent", "Urgent"), value: okTickets.openByPriority.urgent, tone: "red" },
                    { key: "high", label: t("founder.overview.pri.high", "High"), value: okTickets.openByPriority.high, tone: "amber" },
                    { key: "medium", label: t("founder.overview.pri.medium", "Medium"), value: okTickets.openByPriority.medium, tone: "violet" },
                    { key: "low", label: t("founder.overview.pri.low", "Low"), value: okTickets.openByPriority.low, tone: "muted" },
                  ]}
                />
              )}
            </SummaryCard>
          </section>

          <AttentionPanel
            items={attentionShown}
            sources={sources}
            detail={{ tenants: okTenants, tickets: okTickets, telephony: ok(telephony), numbers: numbersOk }}
          />

          {/* One grid. Every card takes a full row, with its own columns inside. One column below xl, in this order. */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 [&>section]:h-full">
            <ClientsSection tenants={tenants} onRetry={refresh} />
            <AiSection llm={llm} stt={stt} tts={tts} recharge={recharge} onRetry={refresh} />
            <SupportSection tickets={tickets} onRetry={refresh} />
            <TelephonySection telephony={telephony} numbers={numbers} onRetry={refresh} />
            <AuditSection audit={data.audit} onRetry={refresh} />
          </div>
        </div>
      </div>
    </div>
  );
}
