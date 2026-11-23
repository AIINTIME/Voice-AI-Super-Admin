"use client";

import { useState } from "react";
import { Activity, Coins, Network, Wallet, type LucideIcon } from "lucide-react";
import { useLanguage, useT } from "@/app/common/lib/i18n/language-provider";
import { ProviderMark } from "@/app/components/agent-studio/provider-icon";
import { Tag } from "@/app/components/agent-studio/controls";
import { usePermissionDraft } from "@/app/components/context/use-permission-draft";
import { useTenantLocked } from "@/app/components/context/use-tenant-locked";
import { InactiveTenantNotice } from "@/app/components/inactive-tenant-notice";
import { TopBar } from "@/app/components/layout/top-bar";
import { PermissionActions } from "@/app/components/permission-actions";
import { TokenAllocationControl } from "@/app/components/tokens/token-allocation-control";
import { TokenEditButton } from "@/app/components/tokens/token-edit-button";
import { MonthSelector } from "@/app/components/tokens/month-selector";
import type { TokenAllocations } from "@/app/components/tokens/types";
import { DEFAULT_TOKEN_ALLOCATIONS, SAMPLE_TOKEN_ALLOCATIONS, SAMPLE_TOKEN_USAGE, TOKEN_PROVIDERS } from "@/app/mockup-data/tokens";

function sameAllocations(a: TokenAllocations, b: TokenAllocations) {
  return TOKEN_PROVIDERS.every(({ name }) => (a[name] ?? 0) === (b[name] ?? 0));
}

function SummaryCard({ label, value, exact, caption, icon: Icon, color }: {
  label: string;
  value: string;
  exact?: string;
  caption: string;
  icon: LucideIcon;
  color: string;
}) {
  return (
    <div className="rounded-[22px] border border-white bg-white/75 p-4 shadow-[0_6px_18px_rgba(41,123,85,0.06)]">
      <div className="flex items-center justify-between gap-3">
        <dt className="text-[12.5px] font-medium text-ink-muted">{label}</dt>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${color}`}><Icon size={18} aria-hidden="true" /></span>
      </div>
      <dd title={exact} className="mt-3 font-display text-[30px] font-bold leading-none tracking-[-0.035em] tabular-nums text-ink">{value}</dd>
      <p className="mt-2 text-[11.5px] text-ink-muted">{caption}</p>
    </div>
  );
}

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

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <TopBar
        title={t("superAdmin.tokens.title", "Tokens")}
        subtitle={t("superAdmin.tokens.subtitle", "Allocate monthly LLM tokens for the selected tenant.")}
        icon={<Coins size={22} strokeWidth={2} />}
        actions={<PermissionActions dirty={draft.dirty} atDefaults={draft.atDefaults} savedThisSession={draft.savedThisSession} onReset={draft.reset} onSave={draft.save} disabled={locked || !draft.admin} />}
      />
      <section aria-label={t("superAdmin.tokens.label", "Token allocation")} className="flex min-h-0 flex-1 flex-col gap-5 overflow-hidden p-4 sm:p-5">
        <InactiveTenantNotice />
        {draft.admin ? (
          <>
            <dl aria-label={t("superAdmin.tokens.summary", "Token summary")} className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <SummaryCard label={t("superAdmin.tokens.totalAllocation", "Monthly allocation")} value={compact.format(allocated)} exact={formatNumber(allocated)} caption={t("superAdmin.tokens.allocationCaption", "Total across LLM providers")} icon={Coins} color="bg-accent-blue-100 text-accent-blue-700" />
              <SummaryCard label={t("superAdmin.tokens.used", "Used this month")} value={compact.format(used)} exact={formatNumber(used)} caption={t("superAdmin.tokens.usedCaption", "Sample token usage")} icon={Activity} color="bg-accent-deepblue-50 text-accent-deepblue-500" />
              <SummaryCard label={t("superAdmin.tokens.available", "Available tokens")} value={compact.format(available)} exact={formatNumber(available)} caption={t("superAdmin.tokens.availableCaption", "Unused provider balances")} icon={Wallet} color="bg-accent-purple-50 text-accent-purple-600" />
              <SummaryCard label={t("superAdmin.tokens.allocatedProviders", "Allocated providers")} value={`${formatNumber(allocatedProviders)} / ${formatNumber(TOKEN_PROVIDERS.length)}`} caption={t("superAdmin.tokens.providersCaption", "Providers with a token allocation")} icon={Network} color="bg-accent-amber-50 text-accent-amber-700" />
            </dl>

            <section aria-label={t("superAdmin.tokens.providers", "LLM providers")} className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[22px] border border-white bg-white/70 shadow-[0_6px_18px_rgba(41,123,85,0.06)]">
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-ink/10 px-5 py-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-[16px] font-bold tracking-[-0.02em] text-ink">{t("superAdmin.tokens.providers", "LLM providers")}</h2>
                    <Tag tone="brand">{formatNumber(TOKEN_PROVIDERS.length)}</Tag>
                  </div>
                  <p className="mt-1 text-[12.5px] text-ink-muted">{t("superAdmin.tokens.providersHint", "Enable edit for a provider, then drag its slider or enter an allocation.")}</p>
                </div>
                <MonthSelector />
              </div>
              {/* Start the custom scrollbar below the fixed provider header. */}
              <ul aria-label={t("superAdmin.tokens.providers", "LLM providers")} tabIndex={0} style={{ scrollbarColor: "auto" }} className="scrollbar-visible min-h-0 flex-1 divide-y divide-ink/10 overflow-x-hidden overflow-y-scroll overscroll-contain [scrollbar-gutter:stable] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-violet-500">
                {TOKEN_PROVIDERS.map((provider) => {
                  const limit = draft.current[provider.name] ?? 0;
                  const consumed = usage[provider.name] ?? 0;
                  const remaining = Math.max(0, limit - consumed);
                  const over = consumed > limit;
                  const percent = limit > 0 ? Math.min(100, (consumed / limit) * 100) : consumed > 0 ? 100 : 0;
                  return (
                    <li key={provider.name} className="grid items-center gap-5 px-5 py-5 lg:grid-cols-[minmax(130px,1fr)_minmax(210px,1.6fr)_minmax(140px,0.9fr)_auto]">
                      <div className="flex items-start gap-3">
                        <ProviderMark name={provider.name} faded={locked || limit === 0} />
                        <div className="min-w-0 pt-0.5">
                          <h3 className="text-[14.5px] font-bold text-ink">{provider.name}</h3>
                          <p className="mt-1 text-[11.5px] leading-relaxed text-ink-muted">{provider.models.map((model) => model.name).join(", ")}</p>
                        </div>
                      </div>
                      <TokenAllocationControl key={`${adminId}:${locked}`} provider={provider.name} value={limit} onChange={(value) => change(provider.name, value)} editing={editingNames.includes(provider.name)} disabled={locked} formatNumber={formatNumber} />
                      <div className="min-w-0 rounded-xl bg-base/70 px-3 py-2.5">
                        <div className="flex items-center justify-between gap-2 text-[11.5px]"><span className="text-ink-muted">{t("superAdmin.tokens.usedLabel", "Used")}</span><span className="font-semibold tabular-nums text-ink">{formatNumber(consumed)}</span></div>
                        <div role="progressbar" aria-label={`${provider.name}: ${t("superAdmin.tokens.usage", "Token usage")}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)} aria-valuetext={`${formatNumber(consumed)} / ${formatNumber(limit)}`} className="my-2 h-1.5 overflow-hidden rounded-full bg-ink/10">
                          <div className={`h-full rounded-full transition-[width] duration-200 ${over ? "bg-status-warning" : "bg-accent-violet-500"}`} style={{ width: `${percent}%` }} />
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11.5px]"><span className="text-ink-muted">{t("superAdmin.tokens.remaining", "Remaining")}</span><span className="font-semibold tabular-nums text-accent-violet-700">{formatNumber(remaining)}</span></div>
                        {over && <p className="mt-2 text-[11px] font-medium text-status-warning-text">{t("superAdmin.tokens.overAllocation", "Usage exceeds this allocation")}</p>}
                      </div>
                      <div className="justify-self-start lg:justify-self-end">
                        <TokenEditButton provider={provider.name} editing={editingNames.includes(provider.name)} disabled={locked} onToggle={() => toggleEditing(provider.name)} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          </>
        ) : <p className="py-12 text-center text-sm text-ink-muted">{t("superAdmin.tokens.noTenant", "Create a tenant to manage token allocations.")}</p>}
      </section>
    </div>
  );
}
