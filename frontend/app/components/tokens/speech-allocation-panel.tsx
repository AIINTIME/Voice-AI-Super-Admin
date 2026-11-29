"use client";

import { useRef, useState } from "react";
import { AudioLines, Clock, Mic, Ticket } from "lucide-react";
import { useLanguage, useT } from "@/app/common/lib/i18n/language-provider";
import { Tag } from "@/app/components/agent-studio/controls";
import { MonthSelector } from "@/app/components/tokens/month-selector";
import { TokenProviderRow } from "@/app/components/tokens/token-provider-row";
import { TokenSummaryCard } from "@/app/components/tokens/token-summary-card";
import type { TokenAllocations } from "@/app/components/tokens/types";
import { SPEECH_PROVIDERS, SPEECH_UNITS, type SpeechKind, type SpeechUnit } from "@/app/mockup-data/speech-allocations";
import { UNLIMITED_TOKENS, isUnlimited } from "@/app/mockup-data/tokens";

const KIND_COPY: Record<SpeechKind, { id: string; title: string; hint: string }> = {
  stt: { id: "stt", title: "STT providers", hint: "Speech to text. Each provider is counted in minutes or credits, the unit set for it in Settings." },
  tts: { id: "tts", title: "TTS providers", hint: "Text to speech. Each provider is counted in minutes or credits, the unit set for it in Settings." },
};

/**
 * The STT or TTS tab of the Tokens page: the monthly allocation of each speech provider for the selected tenant, in minutes or credits.
 * It looks and works like the LLM tab (same rows, same arrows, same pay as you go and edit buttons). The unit of a row follows the
 * balance unit the provider has in Settings > STT or TTS. The page owns the draft and the Save and Reset buttons.
 *
 * Frontend sample data only (app/mockup-data/speech-allocations.ts).
 */
export function SpeechAllocationPanel({
  kind,
  adminId,
  allocations,
  usage,
  locked,
  defaults,
  onChange,
}: {
  kind: SpeechKind;
  adminId: string;
  allocations: TokenAllocations;
  usage: Record<string, number>;
  locked: boolean;
  defaults: TokenAllocations;
  onChange: (provider: string, value: number) => void;
}) {
  const t = useT();
  const { locale } = useLanguage();
  const providers = SPEECH_PROVIDERS[kind];
  const copy = KIND_COPY[kind];
  const number = new Intl.NumberFormat(locale);
  const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 2 });
  const formatNumber = (value: number) => number.format(value);
  const unitLabel = (unit: SpeechUnit) => (unit === "minutes" ? t("superAdmin.balance.minutes", "Minutes") : t("superAdmin.balance.credits", "Credits"));

  // Providers being edited. A new tenant, kind or lock state starts a fresh scope, so every provider returns to read-only.
  const editScope = `${kind}:${adminId}:${locked}`;
  const [editState, setEditState] = useState<{ scope: string; names: string[] }>({ scope: editScope, names: [] });
  const editingNames = editState.scope === editScope ? editState.names : [];
  const toggleEditing = (provider: string) =>
    setEditState((previous) => {
      const names = previous.scope === editScope ? previous.names : [];
      return { scope: editScope, names: names.includes(provider) ? names.filter((name) => name !== provider) : [...names, provider] };
    });

  // The monthly limit each provider had before pay as you go, so switching it off puts that number back.
  const limitBeforePayAsYouGo = useRef<Record<string, number>>({});
  const togglePayAsYouGo = (provider: string) => {
    const current = allocations[provider] ?? 0;
    const memory = `${kind}:${adminId}:${provider}`;
    if (isUnlimited(current)) {
      onChange(provider, limitBeforePayAsYouGo.current[memory] ?? defaults[provider] ?? 0);
      return;
    }
    limitBeforePayAsYouGo.current[memory] = current;
    if (editingNames.includes(provider)) toggleEditing(provider);
    onChange(provider, UNLIMITED_TOKENS);
  };

  // Minutes and credits cannot be added together, so each unit has its own totals. A pay as you go provider has no cap and adds nothing.
  const totals = (unit: SpeechUnit) => {
    const rows = providers.filter((p) => p.unit === unit);
    const allocated = rows.reduce((sum, { name }) => sum + (isUnlimited(allocations[name] ?? 0) ? 0 : (allocations[name] ?? 0)), 0);
    const used = rows.reduce((sum, { name }) => sum + (usage[name] ?? 0), 0);
    const available = rows.reduce((sum, { name }) => sum + (isUnlimited(allocations[name] ?? 0) ? 0 : Math.max(0, (allocations[name] ?? 0) - (usage[name] ?? 0))), 0);
    return { count: rows.length, allocated, used, available };
  };
  const minutes = totals("minutes");
  const credits = totals("credits");
  const caption = (x: { count: number; used: number }, unit: SpeechUnit) =>
    `${formatNumber(x.count)} ${x.count === 1 ? t("superAdmin.tokens.providerOne", "provider") : t("superAdmin.tokens.providerMany", "providers")}, ${formatNumber(x.used)} ${unitLabel(unit).toLowerCase()} ${t("superAdmin.tokens.usedWord", "used")}`;

  return (
    <>
      <ul aria-label={t("superAdmin.tokens.summary", "Token summary")} className="grid shrink-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <TokenSummaryCard label={t("superAdmin.tokens.minutesAllocated", "Minutes allocated")} value={compact.format(minutes.allocated)} exact={formatNumber(minutes.allocated)} caption={caption(minutes, "minutes")} icon={Clock} tone="green" />
        <TokenSummaryCard label={t("superAdmin.tokens.minutesAvailable", "Minutes available")} value={compact.format(minutes.available)} exact={formatNumber(minutes.available)} caption={t("superAdmin.tokens.minutesAvailableCaption", "Unused minutes this month")} icon={Clock} tone="blue" />
        <TokenSummaryCard label={t("superAdmin.tokens.creditsAllocated", "Credits allocated")} value={compact.format(credits.allocated)} exact={formatNumber(credits.allocated)} caption={caption(credits, "credits")} icon={Ticket} tone="purple" />
        <TokenSummaryCard label={t("superAdmin.tokens.creditsAvailable", "Credits available")} value={compact.format(credits.available)} exact={formatNumber(credits.available)} caption={t("superAdmin.tokens.creditsAvailableCaption", "Unused credits this month")} icon={Ticket} tone="orange" />
      </ul>

      <section aria-label={t(`superAdmin.tokens.${copy.id}.providers`, copy.title)} className="grow-clip flex min-h-0 flex-1 flex-col overflow-hidden rounded-[26px] border border-white bg-white/60 shadow-[0_8px_24px_rgba(41,123,85,0.07)]">
        <div className="shrink-0 px-5 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10 pb-5">
            <div className="flex items-center gap-4">
              <span aria-hidden="true" className="glass-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl">
                {kind === "stt" ? <Mic size={22} /> : <AudioLines size={22} />}
              </span>
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-[17px] font-bold tracking-[-0.02em] text-ink">{t(`superAdmin.tokens.${copy.id}.providers`, copy.title)}</h2>
                  <Tag tone="brand">{formatNumber(providers.length)}</Tag>
                </div>
                <p className="mt-1 text-[12.5px] text-ink-muted">{t(`superAdmin.tokens.${copy.id}.hint`, copy.hint)}</p>
              </div>
            </div>
            <MonthSelector />
          </div>
        </div>
        <ul
          aria-label={t(`superAdmin.tokens.${copy.id}.providers`, copy.title)}
          tabIndex={0}
          style={{ scrollbarColor: "auto" }}
          className="scrollbar-visible grow-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-scroll overscroll-contain px-5 py-5 [scrollbar-gutter:stable] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-violet-500"
        >
          {providers.map((provider) => {
            const rules = SPEECH_UNITS[provider.unit];
            return (
              <TokenProviderRow
                key={`${kind}:${provider.name}`}
                provider={provider}
                limit={allocations[provider.name] ?? 0}
                used={usage[provider.name] ?? 0}
                editing={editingNames.includes(provider.name)}
                locked={locked}
                resetKey={`${kind}:${adminId}:${locked}`}
                onChange={(value) => onChange(provider.name, value)}
                onToggleEditing={() => toggleEditing(provider.name)}
                onTogglePayAsYouGo={() => togglePayAsYouGo(provider.name)}
                formatNumber={formatNumber}
                unit={t(`superAdmin.tokens.unit.${provider.unit}`, provider.unit)}
                max={rules.max}
                step={rules.step}
                usageLabel={t(`superAdmin.tokens.usage.${provider.unit}`, provider.unit === "minutes" ? "Minutes usage" : "Credits usage")}
              />
            );
          })}
        </ul>
      </section>
    </>
  );
}
