"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Cpu, Database, PowerOff, SlidersHorizontal, Wrench, X } from "lucide-react";
import { TopBar } from "@/app/components/layout/top-bar";
import { Modal } from "@/app/components/modal";
import { BlueButton } from "@/app/components/ui/blue-button";
import { PermissionActions } from "@/app/components/permission-actions";
import { PillTabs, type PillTab } from "@/app/components/pill-tabs";
import { usePermissionDraft } from "@/app/components/context/use-permission-draft";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { PLATFORM_DEFAULTS, SAMPLE_PERMISSIONS } from "@/app/mockup-data/agent-studio";
import { FieldSelect } from "@/app/components/agent-studio/controls";
import { getTenantLlmModels, saveTenantLlmModels, type TenantLlmModels } from "@/app/components/agent-studio/llm-api";
import { LlmModelsCard } from "@/app/components/agent-studio/llm-models-card";
import { PermissionsPanel } from "@/app/components/agent-studio/permissions-panel";
import { AGENT_STUDIO_TABS_ID, samePermissions } from "@/app/components/agent-studio/permissions";
import type { AgentStudioPermissions, AgentStudioTab } from "@/app/components/agent-studio/types";
import { TENANT_DB_STATUS_LABEL, listTenants, type Tenant } from "@/app/components/tenants/tenant-api";

/** The saved state of a tenant as a map of model id to on or off. */
const toMap = (data: TenantLlmModels): Record<string, boolean> => Object.fromEntries(data.models.map((m) => [m.model_id, m.enabled]));

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * Super Admin > Agent Config. The Super Admin picks a real tenant. In the Models tab, the Language models (LLM) card is live:
 * the models come from the registry (providers and models in the database) and the switches are saved per tenant, so each
 * tenant has its own list. Toggling only changes a draft. Save sends the changed models in one request: all of it is applied
 * or none of it, and one audit entry is written for each model that changed.
 *
 * Still sample data, with no backend yet: the Speech to text and Text to speech cards, and the Tools and Knowledge Base tabs.
 * Their edits live in memory per tenant and are lost on reload. One Save and one Reset to defaults cover both parts.
 * The default for language models is All Off.
 */
export default function AgentConfigPage() {
  const t = useT();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [tenantsLoading, setTenantsLoading] = useState(true);
  const [tenantId, setTenantId] = useState("");
  /** What the server holds for the picked tenant. Null while it loads. */
  const [server, setServer] = useState<TenantLlmModels | null>(null);
  /** What the screen shows: the saved state plus the Super Admin's unsaved switches. */
  const [llmDraft, setLlmDraft] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; body: string; confirmLabel: string; onConfirm: () => void } | null>(null);

  // Sample-data parts (STT, TTS, Tools, Knowledge Base), kept per real tenant id.
  const draft = usePermissionDraft<AgentStudioPermissions>({
    scope: "agent-studio",
    subjectId: tenantId,
    initialFor: (id) => SAMPLE_PERMISSIONS[id] ?? PLATFORM_DEFAULTS,
    defaults: PLATFORM_DEFAULTS,
    same: samePermissions,
  });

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
        if (list.length > 0) setLoading(true);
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
    getTenantLlmModels(tenantId)
      .then((data) => {
        if (cancelled) return;
        setServer(data);
        setLlmDraft(toMap(data));
        setSavedOnce(false);
        setError(null);
      })
      .catch((e) => !cancelled && setError(messageOf(e, t("superAdmin.agentStudio.llm.loadFailed", "Could not load the models."))))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [tenantId, t]);

  const saved = useMemo(() => (server ? toMap(server) : {}), [server]);
  /** Model ids whose draft differs from what is saved. */
  const changed = Object.keys(saved).filter((id) => (llmDraft[id] ?? false) !== saved[id]);
  const llmDirty = changed.length > 0;
  const dirty = llmDirty || draft.dirty;
  const llmAtDefaults = Object.keys(saved).every((id) => !llmDraft[id]);

  // Closing the tab with unsaved switches asks first.
  useEffect(() => {
    if (!llmDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [llmDirty]);

  const suspended = server?.tenant_status === "suspended";
  const locked = !server || suspended || saving;

  const switchTenant = (id: string) => {
    setServer(null);
    setLlmDraft({});
    setError(null);
    setToast(null);
    setLoading(true);
    setTenantId(id);
  };

  const pickTenant = (id: string) => {
    if (id === tenantId) return;
    if (!llmDirty) return switchTenant(id);
    setConfirm({
      title: t("superAdmin.modules.discardTitle", "Discard unsaved changes?"),
      body: t("superAdmin.modules.discard", "You have unsaved changes. If you switch tenant, they are lost."),
      confirmLabel: t("superAdmin.modules.discardConfirm", "Discard and switch"),
      onConfirm: () => switchTenant(id),
    });
  };

  const reset = () => {
    setLlmDraft(Object.fromEntries(Object.keys(saved).map((id) => [id, false])));
    draft.reset();
  };

  const save = async () => {
    if (!dirty) return;
    if (!llmDirty) {
      draft.save();
      return;
    }
    const tenantName = tenants.find((x) => x.id === tenantId)?.name ?? "";
    const turnedOn = changed.filter((id) => llmDraft[id]);
    const turnedOff = changed.filter((id) => !llmDraft[id]);
    setSaving(true);
    setError(null);
    setToast(null);
    try {
      const result = await saveTenantLlmModels(tenantId, Object.fromEntries(changed.map((id) => [id, llmDraft[id] ?? false])));
      setServer(result);
      setLlmDraft(toMap(result));
      draft.save();
      setSavedOnce(true);
      const parts = [
        turnedOn.length > 0 ? `${turnedOn.length} ${t("superAdmin.modules.switchedOn", "switched on")}` : "",
        turnedOff.length > 0 ? `${turnedOff.length} ${t("superAdmin.modules.switchedOff", "switched off")}` : "",
      ].filter(Boolean);
      setToast({ tone: "success", text: `${t("superAdmin.agentStudio.llm.savedFor", "Language models saved for")} ${tenantName}. ${parts.join(", ")}.` });
    } catch (e) {
      // The draft stays, so nothing the Super Admin chose is lost.
      setToast({ tone: "error", text: messageOf(e, t("superAdmin.agentStudio.llm.saveFailed", "Could not save the models.")) });
    } finally {
      setSaving(false);
    }
  };

  const [tab, setTab] = useState<AgentStudioTab>("models");
  const tabs: PillTab<AgentStudioTab>[] = [
    { key: "models", label: t("superAdmin.agentStudio.tabs.models", "Models"), icon: Cpu },
    { key: "tools", label: t("superAdmin.agentStudio.tabs.tools", "Tools"), icon: Wrench },
    { key: "knowledgeBase", label: t("superAdmin.agentStudio.tabs.knowledgeBase", "Knowledge Base"), icon: Database },
  ];

  const change = (patch: Partial<AgentStudioPermissions>) => draft.edit((prev) => ({ ...prev, ...patch }));

  const picker = (
    <FieldSelect
      label={t("superAdmin.modules.chooseTenant", "Choose a tenant")}
      value={tenantId}
      onChange={pickTenant}
      options={
        tenants.length === 0
          ? [{ value: "", label: tenantsLoading ? t("superAdmin.modules.loadingTenants", "Loading tenants...") : t("superAdmin.modules.noTenants", "No tenants yet") }]
          : tenants.map((x) => ({ value: x.id, label: `${x.name} (${TENANT_DB_STATUS_LABEL[x.status]})` }))
      }
      className="w-full [&_select]:h-[52px] [&_select]:rounded-2xl [&_select]:text-[14px]"
    />
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("superAdmin.agentStudio.title", "Agent Config")}
        subtitle={t("superAdmin.agentStudio.subtitle", "Control what each admin can use in Agent Studio.")}
        icon={<SlidersHorizontal size={22} strokeWidth={2} />}
        center={picker}
        actions={
          <PermissionActions
            dirty={dirty}
            atDefaults={llmAtDefaults && draft.atDefaults}
            savedThisSession={(savedOnce || draft.savedThisSession) && !dirty}
            onReset={reset}
            onSave={() => void save()}
            disabled={locked}
          />
        }
      />
      {error && (
        <p role="alert" className="mx-4 mt-4 rounded-2xl border border-status-danger/30 bg-status-danger-bg px-4 py-3 text-[13px] text-status-danger-text">
          {error}
        </p>
      )}
      {suspended && (
        <div role="status" className="mx-4 mt-4 flex items-start gap-2.5 rounded-2xl border border-status-warning/30 bg-status-warning-bg/70 px-4 py-3 text-[13px] leading-snug text-ink">
          <PowerOff size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-status-warning-text" />
          <span>{t("superAdmin.agentStudio.llm.suspendedNotice", "This tenant is switched off. Its options are locked. Switch it on in Manage Tenants to change them.")}</span>
        </div>
      )}
      {tenantId && (
        <>
          {/* pb-4: the cards scroll under this bar, so the gap below the tabs stays when they are scrolled. */}
          <div className="shrink-0 px-4 pb-4 pt-4">
            <PillTabs tabs={tabs} value={tab} onChange={setTab} label={t("superAdmin.agentStudio.tabs.label", "Agent Studio sections")} idPrefix={AGENT_STUDIO_TABS_ID} />
          </div>
          {/* key: a new tenant starts the limit boxes from that tenant's values, not from half-typed text. */}
          <PermissionsPanel
            key={tenantId}
            tab={tab}
            permissions={draft.current}
            onChange={change}
            locked={locked}
            showTenantNotice={false}
            llmCard={<LlmModelsCard models={server ? server.models : null} enabled={llmDraft} onChange={setLlmDraft} locked={locked} loading={loading} />}
          />
        </>
      )}
      {!tenantId && (
        <p className="py-12 text-center text-sm text-ink-muted">
          {tenantsLoading ? t("superAdmin.modules.loading", "Loading...") : error ? "" : t("superAdmin.modules.noTenant", "No tenant has signed up yet.")}
        </p>
      )}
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
          <button type="button" onClick={() => setToast(null)} aria-label={t("common.dismiss", "Dismiss")} className="shrink-0 rounded-full p-1 opacity-70 transition-opacity hover:opacity-100">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
