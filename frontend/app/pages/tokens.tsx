"use client";

import { useRef, useState } from "react";
import { Activity, AudioLines, ChartNoAxesColumn, Coins, Cpu, Database, Layers, Mic, Network } from "lucide-react";
import { useLanguage, useT } from "@/app/common/lib/i18n/language-provider";
import { Tag } from "@/app/components/agent-studio/controls";
import { usePermissionDraft } from "@/app/components/context/use-permission-draft";
import { useTenantLocked } from "@/app/components/context/use-tenant-locked";
import { InactiveTenantNotice } from "@/app/components/inactive-tenant-notice";
import { AdminSwitcher } from "@/app/components/admin-switcher";
import { TopBar } from "@/app/components/layout/top-bar";
import { PermissionActions } from "@/app/components/permission-actions";
import { PillTabs, tabButtonId, tabPanelId, type PillTab } from "@/app/components/pill-tabs";
import { SpeechAllocationPanel } from "@/app/components/tokens/speech-allocation-panel";
import { MonthSelector } from "@/app/components/tokens/month-selector";
import { TokenProviderRow } from "@/app/components/tokens/token-provider-row";
import { TokenSummaryCard } from "@/app/components/tokens/token-summary-card";
import type { TokenAllocations } from "@/app/components/tokens/types";
import { DEFAULT_SPEECH_ALLOCATIONS, SAMPLE_SPEECH_ALLOCATIONS, SAMPLE_SPEECH_USAGE, SPEECH_PROVIDERS, type SpeechKind } from "@/app/mockup-data/speech-allocations";
import { DEFAULT_TOKEN_ALLOCATIONS, SAMPLE_TOKEN_ALLOCATIONS, SAMPLE_TOKEN_USAGE, TOKEN_PROVIDERS, UNLIMITED_TOKENS, isUnlimited } from "@/app/mockup-data/tokens";

function sameAllocations(a: TokenAllocations, b: TokenAllocations) {
  return TOKEN_PROVIDERS.every(({ name }) => (a[name] ?? 0) === (b[name] ?? 0));
}

type TokensTab = "llm" | SpeechKind;
const TOKENS_TABS_ID = "tokens";

function sameSpeechAllocations(kind: SpeechKind) {
  return (a: TokenAllocations, b: TokenAllocations) => SPEECH_PROVIDERS[kind].every(({ name }) => (a[name] ?? 0) === (b[name] ?? 0));
}
const sameStt = sameSpeechAllocations("stt");
const sameTts = sameSpeechAllocations("tts");

/** Monthly provider allocations for the selected tenant. Saves share the app's in-memory session state. */
export default function TokensPage() {
  const t = useT();
  const { locale } = useLanguage();
  const locked = useTenantLocked();
  const draft = usePermissionDraft<TokenAllocations>({
    scope: "tokens",
    initialFor: (adminId) => SAMPLE_TOKEN_ALLOCATIONS[adminId] ?? DEFAULT_TOKEN_ALLOCATIONS,
    defaults: DEFAULT_TOKEN_ALLOCATIONS,
    same: sameAllocations,
  });
  // STT and TTS have their own drafts, in minutes or credits. The Save and Reset buttons act on the tab that is open.
  const sttDraft = usePermissionDraft<TokenAllocations>({ scope: "tokens-stt", initialFor: (id) => SAMPLE_SPEECH_ALLOCATIONS.stt[id] ?? DEFAULT_SPEECH_ALLOCATIONS.stt, defaults: DEFAULT_SPEECH_ALLOCATIONS.stt, same: sameStt });
  const ttsDraft = usePermissionDraft<TokenAllocations>({ scope: "tokens-tts", initialFor: (id) => SAMPLE_SPEECH_ALLOCATIONS.tts[id] ?? DEFAULT_SPEECH_ALLOCATIONS.tts, defaults: DEFAULT_SPEECH_ALLOCATIONS.tts, same: sameTts });
  const [tab, setTab] = useState<TokensTab>("llm");
  const active = tab === "stt" ? sttDraft : tab === "tts" ? ttsDraft : draft;
  const tabs: PillTab<TokensTab>[] = [
    { key: "llm", label: t("superAdmin.tokens.tabs.llm", "LLMs"), icon: Cpu },
    { key: "stt", label: t("superAdmin.tokens.tabs.stt", "STT"), icon: Mic },
    { key: "tts", label: t("superAdmin.tokens.tabs.tts", "TTS"), icon: AudioLines },
  ];
  const adminId = draft.admin?.id ?? "";
  // Providers being edited. Switching tenant or lock state starts a fresh scope, so every provider returns to read-only.
  const editScope = `${adminId}:${locked}`;
  const [editState, setEditState] = useState<{ scope: string; names: string[] }>({ scope: editScope, names: [] });
  const editingNames = editState.scope === editScope ? editState.names : [];
  const toggleEditing = (provider: string) =>
    setEditState((previous) => {
      const names = previous.scope === editScope ? previous.names : [];
      return { scope: editScope, names: names.includes(provider) ? names.filter((name) => name !== provider) : [...names, provider] };
    });
  const number = new Intl.NumberFormat(locale);
  const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 2 });
  const formatNumber = (value: number) => number.format(value);
  const usage = SAMPLE_TOKEN_USAGE[adminId] ?? {};
  const allocated = TOKEN_PROVIDERS.reduce((sum, { name }) => sum + (draft.current[name] ?? 0), 0);
  const used = TOKEN_PROVIDERS.reduce((sum, { name }) => sum + (usage[name] ?? 0), 0);
  const available = TOKEN_PROVIDERS.reduce((sum, { name }) => sum + Math.max(0, (draft.current[name] ?? 0) - (usage[name] ?? 0)), 0);
  const allocatedProviders = TOKEN_PROVIDERS.filter(({ name }) => (draft.current[name] ?? 0) > 0).length;

  const change = (provider: string, value: number) => {
    if (!locked && draft.admin) draft.edit((previous) => ({ ...previous, [provider]: value }));
  };

  // The monthly limit each provider had before pay as you go, so switching it off puts that number back.
  const limitBeforePayAsYouGo = useRef<Record<string, number>>({});
  const togglePayAsYouGo = (provider: string) => {
    const current = draft.current[provider] ?? 0;
    const memory = `${adminId}:${provider}`;
    if (isUnlimited(current)) {
      change(provider, limitBeforePayAsYouGo.current[memory] ?? DEFAULT_TOKEN_ALLOCATIONS[provider] ?? 0);
      return;
    }
    limitBeforePayAsYouGo.current[memory] = current;
    if (editingNames.includes(provider)) toggleEditing(provider);
    change(provider, UNLIMITED_TOKENS);
  };

  return (
    <div className="grow-scroll flex min-h-0 flex-1 flex-col overflow-hidden">
      <TopBar
        title={t("superAdmin.tokens.title", "Tokens")}
        subtitle={
          tab === "llm"
            ? t("superAdmin.tokens.subtitle", "Allocate monthly LLM tokens for the selected tenant.")
            : t("superAdmin.tokens.subtitleSpeech", "Allocate monthly STT and TTS minutes or credits for the selected tenant.")
        }
        icon={<Coins size={22} strokeWidth={2} />}
        center={<AdminSwitcher />}
        actions={<PermissionActions dirty={active.dirty} atDefaults={active.atDefaults} savedThisSession={active.savedThisSession} onReset={active.reset} onSave={active.save} disabled={locked || !draft.admin} />}
      />
      <section aria-label={t("superAdmin.tokens.label", "Token allocation")} className="grow-scroll flex min-h-0 flex-1 flex-col gap-5 overflow-hidden p-4 sm:p-5">
        <InactiveTenantNotice />
        {draft.admin ? (
          <>
            <div className="shrink-0">
              <PillTabs tabs={tabs} value={tab} onChange={setTab} label={t("superAdmin.tokens.tabs.label", "Allocation types")} idPrefix={TOKENS_TABS_ID} />
            </div>
            {/* contents: the panel adds no box of its own, so the cards below keep filling the page height. */}
            <div role="tabpanel" id={tabPanelId(TOKENS_TABS_ID, tab)} aria-labelledby={tabButtonId(TOKENS_TABS_ID, tab)} className="contents">
            {tab !== "llm" && (
              <SpeechAllocationPanel
                key={tab}
                kind={tab}
                adminId={adminId}
                allocations={active.current}
                usage={SAMPLE_SPEECH_USAGE[tab][adminId] ?? {}}
                locked={locked}
                defaults={DEFAULT_SPEECH_ALLOCATIONS[tab]}
                onChange={(provider, value) => {
                  if (!locked && draft.admin) active.edit((previous) => ({ ...previous, [provider]: value }));
                }}
              />
            )}
            {tab === "llm" && (
              <>
            <ul aria-label={t("superAdmin.tokens.summary", "Token summary")} className="grid shrink-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <TokenSummaryCard label={t("superAdmin.tokens.totalAllocation", "Monthly allocation")} value={compact.format(allocated)} exact={formatNumber(allocated)} caption={t("superAdmin.tokens.allocationCaption", "Total across LLM providers")} icon={Database} tone="green" />
              <TokenSummaryCard label={t("superAdmin.tokens.used", "Used this month")} value={compact.format(used)} exact={formatNumber(used)} caption={t("superAdmin.tokens.usedCaption", "Sample token usage")} icon={ChartNoAxesColumn} tone="purple" />
              <TokenSummaryCard label={t("superAdmin.tokens.available", "Available tokens")} value={compact.format(available)} exact={formatNumber(available)} caption={t("superAdmin.tokens.availableCaption", "Unused provider balances")} icon={Activity} tone="blue" />
              <TokenSummaryCard label={t("superAdmin.tokens.allocatedProviders", "Allocated providers")} value={`${formatNumber(allocatedProviders)} / ${formatNumber(TOKEN_PROVIDERS.length)}`} caption={t("superAdmin.tokens.providersCaption", "Providers with a token allocation")} icon={Network} tone="orange" />
            </ul>

            <section aria-label={t("superAdmin.tokens.providers", "LLM providers")} className="grow-clip flex min-h-0 flex-1 flex-col overflow-hidden rounded-[26px] border border-white bg-white/60 shadow-[0_8px_24px_rgba(41,123,85,0.07)]">
              <div className="shrink-0 px-5 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10 pb-5">
                  <div className="flex items-center gap-4">
                    <span aria-hidden="true" className="glass-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"><Layers size={22} /></span>
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h2 className="text-[17px] font-bold tracking-[-0.02em] text-ink">{t("superAdmin.tokens.providers", "LLM providers")}</h2>
                        <Tag tone="brand">{formatNumber(TOKEN_PROVIDERS.length)}</Tag>
                      </div>
                      <p className="mt-1 text-[12.5px] text-ink-muted">{t("superAdmin.tokens.providersHint", "Enable edit for a provider, then use the arrows or enter an allocation.")}</p>
                    </div>
                  </div>
                  <MonthSelector />
                </div>
              </div>
              {/* Start the custom scrollbar below the fixed provider header. */}
              <ul aria-label={t("superAdmin.tokens.providers", "LLM providers")} tabIndex={0} style={{ scrollbarColor: "auto" }} className="scrollbar-visible grow-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-scroll overscroll-contain px-5 py-5 [scrollbar-gutter:stable] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-violet-500">
                {TOKEN_PROVIDERS.map((provider) => (
                  <TokenProviderRow
                    key={provider.name}
                    provider={provider}
                    limit={draft.current[provider.name] ?? 0}
                    used={usage[provider.name] ?? 0}
                    editing={editingNames.includes(provider.name)}
                    locked={locked}
                    resetKey={`${adminId}:${locked}`}
                    onChange={(value) => change(provider.name, value)}
                    onToggleEditing={() => toggleEditing(provider.name)}
                    onTogglePayAsYouGo={() => togglePayAsYouGo(provider.name)}
                    formatNumber={formatNumber}
                  />
                ))}
              </ul>
            </section>
              </>
            )}
            </div>
          </>
        ) : <p className="py-12 text-center text-sm text-ink-muted">{t("superAdmin.tokens.noTenant", "Create a tenant to manage token allocations.")}</p>}
      </section>
    </div>
  );
}
