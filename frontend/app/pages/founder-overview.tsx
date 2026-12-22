"use client";

import { useMemo } from "react";
import { Activity, Bot, Building2, Headset, LayoutGrid, PhoneCall, ShieldCheck, UserPlus } from "lucide-react";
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
  pct,
  summarizeNumbers,
  summarizePool,
  summarizeProviders,
  summarizeTelephony,
  summarizeTenants,
  summarizeTickets,
} from "@/app/components/founder/overview-model";
import { AiSection, AttentionPanel, AuditSection, ClientsSection, KpiTile, SupportSection, TelephonySection, tileOf, type TileState } from "@/app/components/founder/overview-sections";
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
  const { data, now, refresh, refreshing, chain, verifyChain } = useFounderOverview();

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

  const audit = ok(data.audit);
  const attention = useMemo(
    () =>
      buildAttention({
        tenants: ok(tenants),
        tickets: ok(tickets),
        ai: { LLM: ok(llm), STT: ok(stt), TTS: ok(tts) },
        pools: { STT: ok(sttPool), TTS: ok(ttsPool) },
        telephony: ok(telephony),
        audit: { failures: audit?.failures ?? null, refused: audit?.refused ?? null },
        chain: chain.state === "done" ? chain.result : null,
      }),
    [tenants, tickets, llm, stt, tts, sttPool, ttsPool, telephony, audit, chain]
  );
  const sources = sourceCounts(data);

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
            visual: <Ring pct={active === 0 ? 0 : (ready / active) * 100} tone={tone} size={54} stroke={7} ariaLabel={fmt(t("founder.overview.ai.ringAria", "{r} of {a} switched on providers ready"), { r: ready, a: active })} />,
          } as const;
        })();

  const numbersOk = ok(numbers);

  return (
    <div className="sa-page flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("founder.founderOverview.title", "Founder's Overview")}
        subtitle={t("founder.founderOverview.subtitle", "A single view of how the business is doing.")}
        icon={<LayoutGrid size={22} strokeWidth={2} />}
      />
      <div aria-busy={refreshing} className="sa-scroll scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2.5 pb-5 pt-2.5 sm:px-4 sm:pt-4">
        <div className="mx-auto flex w-full max-w-[1760px] flex-col gap-4">
          <AttentionPanel items={attention} sources={sources} />

          <section aria-label={t("founder.overview.kpi.label", "Headline figures")} className="grid grid-cols-1 gap-3 min-[520px]:grid-cols-2 lg:grid-cols-3">
            <KpiTile
              index={2}
              href={SUPER_ADMIN_MANAGE_TENANTS_PATH}
              icon={Building2}
              label={t("founder.overview.kpi.active", "Active clients")}
              state={tileOf(tenants, (s) => ({
                value: formatCount(s.active),
                hint: fmt(t("founder.overview.kpi.activeHint", "of {n} clients, {o} on verification"), { n: s.total, o: s.onboarding }),
                tone: "green",
                visual: (
                  <Ring pct={s.activePct} size={54} stroke={7} ariaLabel={fmt(t("founder.overview.kpi.activeAria", "{p}% of clients are active"), { p: s.activePct })}>
                    <span className="text-[13.5px] font-bold tabular-nums text-ink">{s.activePct}%</span>
                  </Ring>
                ),
              }))}
            />
            <KpiTile
              index={3}
              href={FOUNDER_CLIENT_PORTFOLIO_PATH}
              icon={UserPlus}
              label={t("founder.overview.kpi.new", "New clients")}
              state={tileOf(tenants, (s) => ({
                value: formatCount(s.signups30),
                hint: fmt(t("founder.overview.kpi.newHint", "last 30 days, {n} before"), { n: s.signupsPrev30 }),
                visual: <Sparkline values={s.monthly.map((m) => m.count)} ariaLabel={t("founder.overview.clients.monthlyAria", "Clients signed up in each of the last six months")} />,
              }))}
            />
            <KpiTile
              index={4}
              href={SUPER_ADMIN_SUPPORT_TICKETS_PATH}
              icon={Headset}
              label={t("founder.overview.kpi.tickets", "Open tickets")}
              state={tileOf(tickets, (s) => ({
                value: formatCount(s.open),
                hint: fmt(t("founder.overview.kpi.ticketsHint", "{u} urgent, {s} stale"), { u: s.openByPriority.urgent, s: s.stale }),
                tone: s.openByPriority.urgent > 0 ? "red" : s.stale > 0 ? "amber" : "green",
                visual: <Sparkline tone="amber" values={s.monthly.map((m) => m.count)} ariaLabel={t("founder.overview.support.monthlyAria", "Tickets raised in each of the last six months")} />,
              }))}
            />
            <KpiTile index={5} href={SUPER_ADMIN_SETTINGS_PATH} icon={Bot} label={t("founder.overview.kpi.ai", "AI services ready")} state={aiTile} />
            <KpiTile
              index={6}
              href={SUPER_ADMIN_TELEPHONY_PATH}
              icon={PhoneCall}
              label={t("founder.overview.kpi.capacity", "Call capacity")}
              state={tileOf(telephony, (s) => {
                const tone = s.incomplete.length > 0 ? ("red" as const) : s.ready === 0 ? ("amber" as const) : ("green" as const);
                return {
                  value: formatCount(s.capacity),
                  hint: numbersOk
                    ? fmt(t("founder.overview.kpi.capacityHint", "calls at once, {n} numbers on"), { n: numbersOk.enabled })
                    : t("founder.overview.kpi.capacityOnly", "calls at once"),
                  tone,
                  visual: <Ring pct={s.active === 0 ? 0 : (s.ready / s.active) * 100} tone={tone} size={54} stroke={7} ariaLabel={fmt(t("founder.overview.tel.ringAria", "{r} of {a} switched on carriers ready"), { r: s.ready, a: s.active })} />,
                };
              })}
            />
            <KpiTile
              index={7}
              href={SUPER_ADMIN_AUDIT_LOGS_PATH}
              icon={chain.state === "done" ? ShieldCheck : Activity}
              label={t("founder.overview.kpi.failed", "Failed actions")}
              state={tileOf(data.audit, (a) => {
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
              })}
            />
          </section>

          {/* One grid. Clients and AI services share a row and are stretched to the same height. Support, Telephony and Audit each take a full row. One column below xl, in this order. */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 [&>section]:h-full">
            <ClientsSection tenants={tenants} onRetry={refresh} />
            <AiSection llm={llm} stt={stt} tts={tts} sttPool={sttPool} ttsPool={ttsPool} onRetry={refresh} />
            <SupportSection tickets={tickets} onRetry={refresh} />
            <TelephonySection telephony={telephony} numbers={numbers} onRetry={refresh} />
            <AuditSection audit={data.audit} chain={chain} onVerify={verifyChain} onRetry={refresh} />
          </div>
        </div>
      </div>
    </div>
  );
}
