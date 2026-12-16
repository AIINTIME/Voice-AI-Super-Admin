"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { Activity, AlertTriangle, AudioLines, ChartNoAxesColumn, CheckCircle2, Clock, Coins, Mic, Network, PowerOff, Ticket, X } from "lucide-react";
import { useLanguage, useT } from "@/app/common/lib/i18n/language-provider";
import { SUPER_ADMIN_AGENT_STUDIO_PATH } from "@/app/common/lib/routes";
import { Tag } from "@/app/components/agent-studio/controls";
import { TopBar } from "@/app/components/layout/top-bar";
import { Modal } from "@/app/components/modal";
import { PermissionActions } from "@/app/components/permission-actions";
import { listTenantSttProviders, saveTenantSttLimits, type SttTenantProvider } from "@/app/components/settings/stt-api";
import { listTenantTtsProviders, saveTenantTtsLimits, type TtsTenantProvider } from "@/app/components/settings/tts-api";
import { changedLimits, limitsDirty, limitsMap, maxFor, poolNote, providersWithAmount, stepFor, totalsByUnit } from "@/app/components/tokens/speech-limits-view";
import { TokenProviderRow } from "@/app/components/tokens/token-provider-row";
import { TokenSummaryCard } from "@/app/components/tokens/token-summary-card";
import { TenantSwitcher, tenantItems } from "@/app/components/tenants/tenant-switcher";
import { listTenants, type Tenant } from "@/app/components/tenants/tenant-api";
import { BlueButton } from "@/app/components/ui/blue-button";
import { sampleUsed } from "@/app/mockup-data/token-usage";

type Kind = "stt" | "tts";
type TenantProvider = SttTenantProvider | TtsTenantProvider;

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

const API: Record<Kind, { providers: (tenantId: string) => Promise<TenantProvider[]>; save: (tenantId: string, limits: Record<string, string>) => Promise<TenantProvider[]> }> = {
  stt: { providers: listTenantSttProviders, save: saveTenantSttLimits },
  tts: { providers: listTenantTtsProviders, save: saveTenantTtsLimits },
};

const COPY: Record<Kind, { title: string; subtitle: string; none: string; icon: typeof Mic }> = {
  stt: {
    title: "Speech to text providers",
    subtitle: "Allocate STT minutes or credits for the selected tenant.",
    none: "This tenant has no speech to text provider yet. Enable a provider for this tenant in Studio Controls first.",
    icon: Mic,
  },
  tts: {
    title: "Text to speech providers",
    subtitle: "Allocate TTS minutes or credits for the selected tenant.",
    none: "This tenant has no text to speech provider yet. Enable a provider for this tenant in Studio Controls first.",
    icon: AudioLines,
  },
};

/**
 * Tokens page, STT and TTS tabs, live. The Super Admin picks a real tenant and sees the providers that tenant was given in Agent Config.
 * Each has ONE amount in the provider's own unit (credits or minutes, set in Settings). The provider's balance in Settings is a fixed pool:
 * all tenants together cannot be given more, and the box stops at what is left. An amount is edited only after Enable edit, and nothing is
 * saved until Save changes: all changed providers are saved together, or none (the server checks the pool again and says how much is left).
 */
export function SpeechTokensPage({ kind, tabs, panelId, labelledBy }: { kind: Kind; tabs: ReactNode; panelId: string; labelledBy: string }) {
  const t = useT();
  const { locale } = useLanguage();
  const copy = COPY[kind];
  const api = API[kind];
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [tenantsLoading, setTenantsLoading] = useState(true);
  const [tenantId, setTenantId] = useState("");
  /** Every provider with this tenant's state, as the server holds it. Null while it loads. */
  const [server, setServer] = useState<TenantProvider[] | null>(null);
  /** What the screen shows: the saved amounts plus the unsaved edits. */
  const [draft, setDraft] = useState<Record<string, number>>({});
  const [editing, setEditing] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; body: string; confirmLabel: string; onConfirm: () => void } | null>(null);

  useEffect(() => {
    if (toast?.tone !== "success") return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let cancelled = false;
    listTenants()
      .then((list) => {
        if (cancelled) return;
        setTenants(list);
        setTenantId((current) => current || (list[0]?.id ?? ""));
      })
      .catch((e) => !cancelled && setError(messageOf(e, t("superAdmin.tenants.loadFailed", "Could not load tenants."))))
      .finally(() => !cancelled && setTenantsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [t]);

  useEffect(() => {
    if (!tenantId) return;
    let cancelled = false;
    api
      .providers(tenantId)
      .then((list) => {
        if (cancelled) return;
        setServer(list);
        setDraft(limitsMap(list.filter((p) => p.enabled)));
        setEditing([]);
        setSavedOnce(false);
        setError(null);
      })
      .catch((e) => !cancelled && setError(messageOf(e, t("superAdmin.tokens.speech.loadFailed", "Could not load the allocation."))));
    return () => {
      cancelled = true;
    };
  }, [tenantId, api, t]);

  const shown = useMemo(() => (server ?? []).filter((p) => p.enabled), [server]);
  const saved = useMemo(() => limitsMap(shown), [shown]);
  const changed = changedLimits(saved, draft);
  const dirty = limitsDirty(saved, draft);
  const suspended = tenants.find((x) => x.id === tenantId)?.status === "suspended";
  const locked = !server || suspended || saving;

  // Closing the tab with unsaved edits asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const number = new Intl.NumberFormat(locale);
  const formatNumber = (value: number) => number.format(value);
  const totals = totalsByUnit(shown, draft);
  const given = providersWithAmount(shown, draft);
  // Sample only: the backend keeps no usage yet (see app/mockup-data/token-usage.ts). It never changes what is saved.
  // Minutes and credits cannot be added together, so each unit is worked out on its own.
  const usedBy = { minutes: 0, credits: 0 };
  for (const p of shown) {
    const unit = p.account_unit ?? p.balance_unit;
    if (unit === "minutes" || unit === "credits") usedBy[unit] += sampleUsed(tenantId, p.provider_id, draft[p.provider_id] ?? 0);
  }
  const leftBy = { minutes: Math.max(0, totals.minutes - usedBy.minutes), credits: Math.max(0, totals.credits - usedBy.credits) };
  /** One card for both units: the one with a number shows first, and the other one goes in the caption. */
  const bothUnits = (minutes: number, credits: number, note: string) => {
    const minutesText = `${formatNumber(minutes)} ${t("superAdmin.tokens.unit.minutes", "minutes")}`;
    const creditsText = `${formatNumber(credits)} ${t("superAdmin.tokens.unit.credits", "credits")}`;
    if (minutes > 0 && credits > 0) return { value: minutesText, caption: `+ ${creditsText} · ${note}` };
    return { value: credits > 0 ? creditsText : minutesText, caption: note };
  };
  const usedCard = bothUnits(usedBy.minutes, usedBy.credits, t("superAdmin.tokens.speech.usedCaption", "Sample usage"));
  const availableCard = bothUnits(leftBy.minutes, leftBy.credits, t("superAdmin.tokens.speech.availableCaption", "Allocation not yet used"));

  const switchTenant = (id: string) => {
    setServer(null);
    setDraft({});
    setEditing([]);
    setError(null);
    setToast(null);
    setTenantId(id);
  };
  const pickTenant = (id: string) => {
    if (id === tenantId) return;
    if (!dirty) return switchTenant(id);
    setConfirm({
      title: t("superAdmin.modules.discardTitle", "Discard unsaved changes?"),
      body: t("superAdmin.modules.discard", "You have unsaved changes. If you switch tenant, they are lost."),
      confirmLabel: t("superAdmin.modules.discardConfirm", "Discard and switch"),
      onConfirm: () => switchTenant(id),
    });
  };

  const change = (providerId: string, value: number) => {
    if (!locked) setDraft((previous) => ({ ...previous, [providerId]: value }));
  };
  const toggleEditing = (providerId: string) => setEditing((ids) => (ids.includes(providerId) ? ids.filter((x) => x !== providerId) : [...ids, providerId]));
  const reset = () => {
    setDraft(saved);
    setEditing([]);
  };

  const save = async () => {
    if (!dirty || !server) return;
    setSaving(true);
    setToast(null);
    try {
      const result = await api.save(tenantId, changed);
      setServer(result);
      setDraft(limitsMap(result.filter((p) => p.enabled)));
      setEditing([]);
      setSavedOnce(true);
      const n = Object.keys(changed).length;
      const name = tenants.find((x) => x.id === tenantId)?.name ?? "";
      setToast({ tone: "success", text: `${t("superAdmin.tokens.speech.savedFor", "Allocation saved for")} ${name}. ${n} ${n === 1 ? t("superAdmin.tokens.providerOne", "provider") : t("superAdmin.tokens.providerMany", "providers")}.` });
    } catch (e) {
      // The draft stays, so nothing the Super Admin typed is lost. A refusal names how much of the account is left.
      setToast({ tone: "error", text: messageOf(e, t("superAdmin.tokens.speech.saveFailed", "Could not save the allocation.")) });
    } finally {
      setSaving(false);
    }
  };

  const picker = (
    <TenantSwitcher
      items={tenantItems(tenants, t("superAdmin.tenants.profile.notSet", "Not set"))}
      value={tenantId}
      onChange={pickTenant}
      loading={tenantsLoading}
      label={t("superAdmin.modules.chooseTenant", "Choose a tenant")}
    />
  );
  const HeaderIcon = copy.icon;

  return (
    <div className="sa-page flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("superAdmin.tokens.title", "Credits and Usage")}
        subtitle={t(`superAdmin.tokens.${kind}.subtitle`, copy.subtitle)}
        icon={<Coins size={22} strokeWidth={2} />}
        center={picker}
        rightClassName="w-full sm:w-auto sm:max-w-full sm:shrink-0"
        actions={
          <PermissionActions
            dirty={dirty}
            atDefaults={!dirty}
            savedThisSession={savedOnce && !dirty}
            onReset={reset}
            onSave={() => void save()}
            disabled={locked}
            resetLabel={t("superAdmin.tokens.llm.discard", "Discard changes")}
            resetHint={t("superAdmin.tokens.llm.discardHint", "Put the numbers back to what is saved")}
          />
        }
      />
      <section aria-label={t("superAdmin.tokens.label", "Token allocation")} className="flex min-h-0 flex-1 flex-col">
        {/* Notices and the tabs stay fixed. Only the allocation below them scrolls. */}
        <div className="flex shrink-0 flex-col gap-4 px-2.5 pb-4 pt-2.5 sm:gap-5 sm:px-5 sm:pb-5 sm:pt-5">
        {error && (
          <p role="alert" className="mx-auto w-full max-w-[1760px] shrink-0 rounded-2xl border border-status-danger/30 bg-status-danger-bg px-4 py-3 text-[13px] text-status-danger-text">
            {error}
          </p>
        )}
        {suspended && (
          <div role="status" className="mx-auto w-full max-w-[1760px] flex shrink-0 items-start gap-2.5 rounded-2xl border border-status-warning/30 bg-status-warning-bg/70 px-4 py-3 text-[13px] leading-snug text-ink">
            <PowerOff size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-status-warning-text" />
            <span>{t("superAdmin.tokens.llm.suspended", "This tenant is switched off. Its allocation is locked. Switch it on in Manage Tenants to change it.")}</span>
          </div>
        )}
        <div className="mx-auto w-full max-w-[1760px] shrink-0">{tabs}</div>
        </div>
        <div role="tabpanel" id={panelId} aria-labelledby={labelledBy} className="sa-scroll flex flex-col gap-4 px-2.5 pb-2.5 sm:gap-5 sm:px-5 sm:pb-5">
          {!tenantId ? (
            <p className="py-12 text-center text-sm text-ink-muted">
              {tenantsLoading ? t("superAdmin.modules.loading", "Loading...") : error ? "" : t("superAdmin.tokens.noTenant", "Create a tenant to manage token allocations.")}
            </p>
          ) : (
            <>
              <ul aria-label={t("superAdmin.tokens.summary", "Token summary")} className="mx-auto grid w-full max-w-[1760px] shrink-0 grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-5 [&>li:last-child:nth-child(odd)]:col-span-2 xl:[&>li:last-child:nth-child(odd)]:col-span-1">
                <TokenSummaryCard label={t("superAdmin.tokens.minutesAllocated", "Minutes allocated")} value={formatNumber(totals.minutes)} exact={formatNumber(totals.minutes)} caption={t("superAdmin.tokens.speech.totalCaption", "Given to this tenant")} icon={Clock} tone="green" />
                <TokenSummaryCard label={t("superAdmin.tokens.creditsAllocated", "Credits allocated")} value={formatNumber(totals.credits)} exact={formatNumber(totals.credits)} caption={t("superAdmin.tokens.speech.totalCaption", "Given to this tenant")} icon={Ticket} tone="purple" />
                <TokenSummaryCard label={t("superAdmin.tokens.used", "Used this month")} value={usedCard.value} caption={usedCard.caption} icon={ChartNoAxesColumn} tone="blue" />
                <TokenSummaryCard label={t("superAdmin.tokens.availableShort", "Available")} value={availableCard.value} caption={availableCard.caption} icon={Activity} tone="green" />
                <TokenSummaryCard label={t("superAdmin.tokens.allocatedProviders", "Allocated providers")} value={`${formatNumber(given)} / ${formatNumber(shown.length)}`} caption={t("superAdmin.tokens.providersCaption", "Providers with a token allocation")} icon={Network} tone="orange" />
              </ul>

              <section data-search-target={`credits-${kind}-providers`} aria-label={t(`superAdmin.tokens.${kind}.providers`, copy.title)} className="mx-auto w-full max-w-[1760px] grow-clip flex min-h-0 flex-1 flex-col overflow-hidden rounded-[26px] border border-white bg-white/60 shadow-[0_8px_24px_rgba(41,123,85,0.07)]">
                <div className="shrink-0 px-3 pt-3 sm:px-5 sm:pt-5">
                  <div className="border-b border-ink/10 pb-3 sm:pb-5">
                    {/* A grid: on a phone the hint takes the full width under the icon and title, so it is not squeezed beside the icon. */}
                    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 sm:gap-x-4 sm:gap-y-1">
                      <span aria-hidden="true" className="glass-tile col-start-1 row-start-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl sm:row-span-2 sm:h-12 sm:w-12">
                        <HeaderIcon size={22} />
                      </span>
                      <div className="col-start-2 row-start-1 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                        <h2 className="text-[17px] font-bold tracking-[-0.02em] text-ink">{t(`superAdmin.tokens.${kind}.providers`, copy.title)}</h2>
                        <Tag tone="brand">{formatNumber(shown.length)}</Tag>
                      </div>
                      <p className="col-span-2 col-start-1 row-start-2 min-w-0 text-[12.5px] text-ink-muted sm:col-span-1 sm:col-start-2">
                          {t("superAdmin.tokens.speech.hint", "Enable edit for a provider, then enter an amount. All tenants together cannot be given more than the provider's balance in Settings.")}
                        </p>
                    </div>
                  </div>
                </div>
                {!server ? (
                  <p className="py-12 text-center text-sm text-ink-muted">{error ? "" : t("superAdmin.tokens.speech.loading", "Loading the allocation...")}</p>
                ) : shown.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
                    <Activity size={22} aria-hidden="true" className="text-ink-muted" />
                    <p className="max-w-md text-sm text-ink-muted">{t(`superAdmin.tokens.${kind}.none`, copy.none)}</p>
                    <Link
                      href={SUPER_ADMIN_AGENT_STUDIO_PATH}
                      className="rounded-full border border-accent-violet-500/25 bg-white/70 px-3.5 py-1.5 text-xs font-medium text-[#345746] transition-all duration-200 hover:-translate-y-px hover:border-accent-violet-500"
                    >
                      {t("superAdmin.tokens.llm.openAgentConfig", "Open Studio Controls")}
                    </Link>
                  </div>
                ) : (
                  <ul
                    aria-label={t(`superAdmin.tokens.${kind}.providers`, copy.title)}
                    tabIndex={0}
                    style={{ scrollbarColor: "auto" }}
                    className="scrollbar-visible grow-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-scroll overscroll-contain px-2.5 py-3 sm:px-5 sm:py-5 [scrollbar-gutter:stable] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-violet-500"
                  >
                    {shown.map((p) => {
                      const noBalance = p.account_unit == null;
                      const max = maxFor(p);
                      return (
                        <TokenProviderRow
                          key={p.provider_id}
                          provider={{ name: p.provider_name, models: p.models.map((m) => ({ name: m.display_name })) }}
                          limit={draft[p.provider_id] ?? 0}
                          used={0}
                          editing={editing.includes(p.provider_id)}
                          locked={locked || noBalance}
                          resetKey={`${tenantId}:${locked}:${max}`}
                          onChange={(value) => change(p.provider_id, value)}
                          onToggleEditing={() => toggleEditing(p.provider_id)}
                          onTogglePayAsYouGo={() => undefined}
                          formatNumber={formatNumber}
                          unit={p.account_unit ?? undefined}
                          max={max}
                          step={stepFor(max)}
                          showUsage={false}
                          showPayAsYouGo={false}
                          noModelsText={t("superAdmin.tokens.llm.noModels", "No model given yet")}
                          poolNote={noBalance ? t("superAdmin.tokens.speech.noBalance", "No balance in Settings yet. Set it there first.") : poolNote(p, formatNumber)}
                        />
                      );
                    })}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      </section>

      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        width="max-w-[480px]"
        title={confirm?.title ?? ""}
        footer={
          <>
            <BlueButton variant="outline" onClick={() => setConfirm(null)}>
              {t("common.cancel", "Cancel")}
            </BlueButton>
            <BlueButton
              variant="danger"
              onClick={() => {
                const action = confirm?.onConfirm;
                setConfirm(null);
                action?.();
              }}
            >
              {confirm?.confirmLabel}
            </BlueButton>
          </>
        }
      >
        <p className="text-[13.5px] leading-snug text-ink">{confirm?.body}</p>
      </Modal>
      {toast && (
        <div
          role={toast.tone === "error" ? "alert" : "status"}
          className={`fixed bottom-6 right-6 z-50 flex max-w-sm animate-dropdown-in items-start gap-3 rounded-2xl border px-4 py-3.5 text-[13.5px] leading-snug shadow-glass-lg motion-reduce:animate-none ${
            toast.tone === "error" ? "border-status-danger/30 bg-status-danger-bg text-status-danger-text" : "border-status-success/30 bg-white text-ink"
          }`}
        >
          {toast.tone === "error" ? (
            <AlertTriangle size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
          ) : (
            <CheckCircle2 size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-status-success-text" />
          )}
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{toast.tone === "error" ? t("superAdmin.modules.notSaved", "Not saved") : t("superAdmin.modules.savedTitle", "Saved")}</span>
            <span className="block">{toast.text}</span>
          </span>
          <button type="button" onClick={() => setToast(null)} aria-label={t("common.dismiss", "Dismiss")} className="shrink-0 rounded-full p-1 opacity-70 max-sm:text-[#dc2626] max-sm:opacity-100 transition-opacity hover:opacity-100">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
