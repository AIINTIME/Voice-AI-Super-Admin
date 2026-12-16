"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { Activity, AlertTriangle, CheckCircle2, ChartNoAxesColumn, Coins, Database, Layers, Network, PowerOff, X } from "lucide-react";
import { useLanguage, useT } from "@/app/common/lib/i18n/language-provider";
import { SUPER_ADMIN_AGENT_STUDIO_PATH } from "@/app/common/lib/routes";
import { getTenantLlmLimits, saveTenantLlmLimits, type TenantLlmLimits } from "@/app/components/agent-studio/llm-api";
import { Tag } from "@/app/components/agent-studio/controls";
import { TopBar } from "@/app/components/layout/top-bar";
import { Modal } from "@/app/components/modal";
import { PermissionActions } from "@/app/components/permission-actions";
import { changedLimits, limitsDirty, limitsMap, maxFor, poolNote, providersWithLimit, stepFor, totalLimit } from "@/app/components/tokens/llm-limits-view";
import { TokenProviderRow } from "@/app/components/tokens/token-provider-row";
import { TokenSummaryCard } from "@/app/components/tokens/token-summary-card";
import { TenantSwitcher, tenantItems } from "@/app/components/tenants/tenant-switcher";
import { listTenants, type Tenant } from "@/app/components/tenants/tenant-api";
import { BlueButton } from "@/app/components/ui/blue-button";
import { sampleUsed } from "@/app/mockup-data/token-usage";

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * Tokens page, LLMs tab, live. The Super Admin picks a real tenant and sees the LLM providers that tenant was given in Agent Config. Each
 * provider has ONE monthly token number for the whole provider (the tenant's models of that provider share it), stored per tenant and
 * provider. A number is edited only after Enable edit on its provider, and nothing is saved until Save changes: all changed providers are
 * saved together, or none. Usage, remaining tokens and months are not kept here (the SaaS application supplies those), so they are not shown.
 */
export function LlmTokensPage({ tabs, panelId, labelledBy }: { tabs: ReactNode; panelId: string; labelledBy: string }) {
  const t = useT();
  const { locale } = useLanguage();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [tenantsLoading, setTenantsLoading] = useState(true);
  const [tenantId, setTenantId] = useState("");
  /** What the server holds for the picked tenant. Null while it loads. */
  const [server, setServer] = useState<TenantLlmLimits | null>(null);
  /** What the screen shows: the saved numbers plus the unsaved edits. */
  const [draft, setDraft] = useState<Record<string, number>>({});
  /** The providers being edited (their Enable edit is on). */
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
    getTenantLlmLimits(tenantId)
      .then((data) => {
        if (cancelled) return;
        setServer(data);
        setDraft(limitsMap(data.providers));
        setEditing([]);
        setSavedOnce(false);
        setError(null);
      })
      .catch((e) => !cancelled && setError(messageOf(e, t("superAdmin.tokens.llm.loadFailed", "Could not load the token allocation."))));
    return () => {
      cancelled = true;
    };
  }, [tenantId, t]);

  const saved = useMemo(() => (server ? limitsMap(server.providers) : {}), [server]);
  const changed = changedLimits(saved, draft);
  const dirty = limitsDirty(saved, draft);
  const suspended = server?.tenant_status === "suspended";
  const locked = !server || suspended || saving;
  const providers = server?.providers ?? [];
  const ids = providers.map((p) => p.provider_id);

  // Closing the tab with unsaved edits asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const number = new Intl.NumberFormat(locale);
  const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 2 });
  const formatNumber = (value: number) => number.format(value);
  const total = totalLimit(draft, ids);
  const given = providersWithLimit(draft, ids);
  // Sample only: the backend keeps no usage yet (see app/mockup-data/token-usage.ts). It never changes what is saved.
  const used = ids.reduce((sum, id) => sum + sampleUsed(tenantId, id, draft[id] ?? 0), 0);
  const available = Math.max(0, total - used);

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
  const toggleEditing = (providerId: string) => setEditing((names) => (names.includes(providerId) ? names.filter((x) => x !== providerId) : [...names, providerId]));
  const reset = () => {
    setDraft(saved);
    setEditing([]);
  };

  const save = async () => {
    if (!dirty || !server) return;
    setSaving(true);
    setToast(null);
    try {
      const result = await saveTenantLlmLimits(tenantId, changed);
      setServer(result);
      setDraft(limitsMap(result.providers));
      setEditing([]);
      setSavedOnce(true);
      const n = Object.keys(changed).length;
      const name = tenants.find((x) => x.id === tenantId)?.name ?? "";
      setToast({ tone: "success", text: `${t("superAdmin.tokens.llm.savedFor", "Token allocation saved for")} ${name}. ${n} ${n === 1 ? t("superAdmin.tokens.providerOne", "provider") : t("superAdmin.tokens.providerMany", "providers")}.` });
    } catch (e) {
      // The draft stays, so nothing the Super Admin typed is lost.
      setToast({ tone: "error", text: messageOf(e, t("superAdmin.tokens.llm.saveFailed", "Could not save the token allocation.")) });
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

  return (
    <div className="sa-page flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("superAdmin.tokens.title", "Credits and Usage")}
        subtitle={t("superAdmin.tokens.subtitle", "Allocate monthly LLM tokens for the selected tenant.")}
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
            <div className="mx-auto w-full max-w-[1760px] scrollbar-thin viewport-fit-scroll grow-unless-roomy flex min-h-0 flex-1 flex-col overflow-y-auto [@media(min-width:900px)_and_(min-height:720px)]:overflow-x-hidden [@media(min-width:900px)_and_(min-height:720px)]:-mr-[14px] [@media(min-width:900px)_and_(min-height:720px)]:pr-[6px]">
              <ul aria-label={t("superAdmin.tokens.summary", "Token summary")} className="mb-4 grid shrink-0 grid-cols-2 gap-2.5 sm:mb-5 sm:gap-4 xl:grid-cols-4 [&>li:last-child:nth-child(odd)]:col-span-2 xl:[&>li:last-child:nth-child(odd)]:col-span-1">
                <TokenSummaryCard label={t("superAdmin.tokens.totalAllocation", "Monthly allocation")} value={compact.format(total)} exact={formatNumber(total)} caption={t("superAdmin.tokens.allocationCaption", "Total across LLM providers")} icon={Database} tone="green" />
                <TokenSummaryCard label={t("superAdmin.tokens.used", "Used this month")} value={compact.format(used)} exact={formatNumber(used)} caption={t("superAdmin.tokens.usedCaption", "Sample token usage")} icon={ChartNoAxesColumn} tone="purple" />
                <TokenSummaryCard label={t("superAdmin.tokens.available", "Available tokens")} value={compact.format(available)} exact={formatNumber(available)} caption={t("superAdmin.tokens.availableCaption", "Unused provider balances")} icon={Activity} tone="blue" />
                <TokenSummaryCard label={t("superAdmin.tokens.allocatedProviders", "Allocated providers")} value={`${formatNumber(given)} / ${formatNumber(providers.length)}`} caption={t("superAdmin.tokens.providersCaption", "Providers with a token allocation")} icon={Network} tone="orange" />
              </ul>

              <section data-search-target="credits-llm-providers" aria-label={t("superAdmin.tokens.providers", "LLM providers")} className="grow-unless-roomy flex shrink-0 basis-auto [@media(min-width:900px)_and_(min-height:720px)]:basis-full min-h-[320px] flex-col overflow-hidden rounded-[26px] border border-white bg-white/60 shadow-[0_8px_24px_rgba(41,123,85,0.07)]">
                <div className="shrink-0 px-3 pt-3 sm:px-5 sm:pt-5">
                  <div className="border-b border-ink/10 pb-3 sm:pb-5">
                    {/* A grid: on a phone the hint takes the full width under the icon and title, so it is not squeezed beside the icon. */}
                    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 sm:gap-x-4 sm:gap-y-1">
                      <span aria-hidden="true" className="glass-tile col-start-1 row-start-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl sm:row-span-2 sm:h-12 sm:w-12">
                        <Layers size={22} />
                      </span>
                      <div className="col-start-2 row-start-1 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                        <h2 className="text-[17px] font-bold tracking-[-0.02em] text-ink">{t("superAdmin.tokens.providers", "LLM providers")}</h2>
                        <Tag tone="brand">{formatNumber(providers.length)}</Tag>
                      </div>
                      <p className="col-span-2 col-start-1 row-start-2 min-w-0 text-[12.5px] text-ink-muted sm:col-span-1 sm:col-start-2">{t("superAdmin.tokens.providersHint", "Enable edit for a provider, then use the arrows or enter an allocation.")}</p>
                    </div>
                  </div>
                </div>
                {!server ? (
                  <p className="py-12 text-center text-sm text-ink-muted">{error ? "" : t("superAdmin.tokens.llm.loading", "Loading the token allocation...")}</p>
                ) : providers.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
                    <Activity size={22} aria-hidden="true" className="text-ink-muted" />
                    <p className="max-w-md text-sm text-ink-muted">
                      {t("superAdmin.tokens.llm.none", "This tenant has no LLM provider yet. Enable a provider for this tenant in Studio Controls first.")}
                    </p>
                    <Link
                      href={SUPER_ADMIN_AGENT_STUDIO_PATH}
                      className="rounded-full border border-accent-violet-500/25 bg-white/70 px-3.5 py-1.5 text-xs font-medium text-[#345746] transition-all duration-200 hover:-translate-y-px hover:border-accent-violet-500"
                    >
                      {t("superAdmin.tokens.llm.openAgentConfig", "Open Studio Controls")}
                    </Link>
                  </div>
                ) : (
                  <ul
                    aria-label={t("superAdmin.tokens.providers", "LLM providers")}
                    tabIndex={0}
                    style={{ scrollbarColor: "auto" }}
                    className="scrollbar-thin viewport-fit-scroll grow-unless-roomy scrollbar-visible flex min-h-0 flex-1 flex-col gap-4 [@media(min-width:900px)_and_(min-height:720px)]:overflow-x-hidden overflow-y-auto px-2.5 py-3 sm:px-5 sm:py-5 [scrollbar-gutter:stable] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-violet-500"
                  >
                    {providers.map((p) => (
                      <TokenProviderRow
                        key={p.provider_id}
                        provider={{ name: p.provider_name, models: p.models.map((m) => ({ name: m.display_name })) }}
                        limit={draft[p.provider_id] ?? 0}
                        used={0}
                        editing={editing.includes(p.provider_id)}
                        locked={locked}
                        resetKey={`${tenantId}:${locked}`}
                        onChange={(value) => change(p.provider_id, value)}
                        onToggleEditing={() => toggleEditing(p.provider_id)}
                        onTogglePayAsYouGo={() => undefined}
                        formatNumber={formatNumber}
                        max={maxFor(p)}
                        step={stepFor(maxFor(p))}
                        showUsage={false}
                        showPayAsYouGo={false}
                        noModelsText={t("superAdmin.tokens.llm.noModels", "No model given yet")}
                        poolNote={
                          p.account_limit == null
                            ? t("superAdmin.tokens.llm.noLimit", "No token limit in Settings yet. Set it there first (Settings > LLMs).")
                            : poolNote(p, formatNumber)
                        }
                      />
                    ))}
                  </ul>
                )}
              </section>
            </div>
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
