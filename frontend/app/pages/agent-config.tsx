"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Cpu, Bot, Database, PowerOff, SlidersHorizontal, Wrench, X } from "lucide-react";
import { TopBar } from "@/app/components/layout/top-bar";
import { Modal } from "@/app/components/modal";
import { BlueButton } from "@/app/components/ui/blue-button";
import { PermissionActions } from "@/app/components/permission-actions";
import { PillTabs, type PillTab } from "@/app/components/pill-tabs";
import { usePermissionDraft } from "@/app/components/context/use-permission-draft";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { PLATFORM_DEFAULTS, SAMPLE_PERMISSIONS } from "@/app/mockup-data/agent-studio";
import { TenantSwitcher, tenantItems } from "@/app/components/tenants/tenant-switcher";
import { getTenantLlmModels, saveTenantLlmModels, type TenantLlmModels } from "@/app/components/agent-studio/llm-api";
import { LlmModelsCard } from "@/app/components/agent-studio/llm-models-card";
import { getTenantSttModels, getTenantSttProviders, saveTenantSttModels } from "@/app/components/agent-studio/stt-tenant-api";
import type { SttTenantProvider } from "@/app/components/settings/stt-api";
import { SttModelsCard } from "@/app/components/agent-studio/stt-models-card";
import { getTenantTtsModels, getTenantTtsProviders, saveTenantTtsModels } from "@/app/components/agent-studio/tts-tenant-api";
import type { TtsTenantProvider } from "@/app/components/settings/tts-api";
import { TtsModelsCard } from "@/app/components/agent-studio/tts-models-card";
import { sttChangedIds, sttSavedMap, type TenantSttModel } from "@/app/components/settings/stt-view";
import { ttsChangedIds, ttsSavedMap, type TenantTtsModel } from "@/app/components/settings/tts-view";
import { getTenantKb, kbDefaults, kbDraftOf, kbSame, saveTenantKb, type KbDraft, type TenantKb } from "@/app/components/agent-studio/kb-api";
import { agentConfigDefaults, agentConfigDraftOf, agentConfigSame, getTenantAgentConfig, saveTenantAgentConfig, type AgentConfigDraft, type TenantAgentConfig } from "@/app/components/agent-studio/agent-config-api";
import { AgentLimitsCard } from "@/app/components/agent-studio/agent-limits-card";
import { KbCard } from "@/app/components/agent-studio/kb-card";
import { PermissionsPanel } from "@/app/components/agent-studio/permissions-panel";
import { AGENT_STUDIO_TABS_ID, samePermissions } from "@/app/components/agent-studio/permissions";
import type { AgentStudioPermissions, AgentStudioTab } from "@/app/components/agent-studio/types";
import { listTenants, type Tenant } from "@/app/components/tenants/tenant-api";

/** The saved state of a tenant as a map of model id to on or off. */
const toMap = (data: TenantLlmModels): Record<string, boolean> => Object.fromEntries(data.models.map((m) => [m.model_id, m.enabled]));
/** The saved state of the tenant's providers: provider id to given or not. */
const providerMap = (data: TenantLlmModels): Record<string, boolean> => Object.fromEntries(data.providers.map((p) => [p.provider_id, p.enabled]));

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * Super Admin > Agent Config. The Super Admin picks a real tenant. In the Models tab, the Language models (LLM) card and the
 * Speech to text (STT) and Text to speech (TTS) cards are live: the models come from the registry (providers and models in the database) and the switches
 * are saved per tenant, so each tenant has its own list. Toggling only changes a draft. Save sends the changed models of each
 * card in one request: all of a card's changes are applied or none of them, and one audit entry is written for each change.
 * If one card fails to save, its draft stays and the message says which part saved and which did not.
 *
 * The Knowledge Base tab is live too: the tenant's row in sa_kb_details (status, maximum file size, maximum number of files). Its
 * draft is separate from the other parts. Reset to defaults only changes the draft (Disabled, 20 MB, 10 files). The database is
 * written only by Save changes, in one request.
 *
 * The Agent Config tab is live too: the tenant's row in sa_tenant_agent_config (maximum agents, maximum versions per agent). Its draft is
 * separate, saved in one request, and Reset to defaults only changes the draft.
 *
 * Still sample data, with no backend yet: the Tools tab. Its edits live in memory per tenant and are lost on reload. One Save and
 * one Reset to defaults cover all parts.
 * The default for language models and for speech to text models is All Off.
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
  /** The providers given to this tenant, as the screen shows them: the saved state plus the unsaved switches. */
  const [providerDraft, setProviderDraft] = useState<Record<string, boolean>>({});
  /** The same for speech to text: what the server holds for the tenant, the draft, and why it could not load. */
  const [sttServer, setSttServer] = useState<TenantSttModel[] | null>(null);
  const [sttDraft, setSttDraft] = useState<Record<string, boolean>>({});
  const [sttError, setSttError] = useState<string | null>(null);
  /** The providers given to this tenant for STT, as saved and as the screen shows them (with the unsaved switches). */
  const [sttProviders, setSttProviders] = useState<SttTenantProvider[]>([]);
  const [sttProviderDraft, setSttProviderDraft] = useState<Record<string, boolean>>({});
  /** The same for text to speech. */
  const [ttsServer, setTtsServer] = useState<TenantTtsModel[] | null>(null);
  const [ttsDraft, setTtsDraft] = useState<Record<string, boolean>>({});
  const [ttsError, setTtsError] = useState<string | null>(null);
  /** The providers given to this tenant for TTS, as saved and as the screen shows them (with the unsaved switches). */
  const [ttsProviders, setTtsProviders] = useState<TtsTenantProvider[]>([]);
  const [ttsProviderDraft, setTtsProviderDraft] = useState<Record<string, boolean>>({});
  /** The Knowledge Base of this tenant: what the server holds, the draft (null until loaded), and why it could not load. */
  const [kbServer, setKbServer] = useState<TenantKb | null>(null);
  const [kbDraft, setKbDraft] = useState<KbDraft | null>(null);
  const [kbError, setKbError] = useState<string | null>(null);
  /** The Agent Config limits of this tenant (sa_tenant_agent_config): what the server holds, the draft (null until loaded), and why it could not load. */
  const [acServer, setAcServer] = useState<TenantAgentConfig | null>(null);
  const [acDraft, setAcDraft] = useState<AgentConfigDraft | null>(null);
  const [acError, setAcError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; body: string; confirmLabel: string; onConfirm: () => void } | null>(null);

  // Sample-data parts (Tools, Knowledge Base), kept per real tenant id.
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
        setProviderDraft(providerMap(data));
        setSavedOnce(false);
        setError(null);
      })
      .catch((e) => !cancelled && setError(messageOf(e, t("superAdmin.agentStudio.llm.loadFailed", "Could not load the models."))))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [tenantId, t]);

  useEffect(() => {
    if (!tenantId) return;
    let cancelled = false;
    Promise.all([getTenantSttModels(tenantId), getTenantSttProviders(tenantId)])
      .then(([list, providerList]) => {
        if (cancelled) return;
        setSttServer(list);
        setSttDraft(sttSavedMap(list));
        setSttProviders(providerList);
        setSttProviderDraft(Object.fromEntries(providerList.map((p) => [p.provider_id, p.enabled])));
        setSttError(null);
      })
      .catch((e) => !cancelled && setSttError(messageOf(e, t("superAdmin.agentStudio.stt.loadFailed", "Could not load the speech to text models."))));
    return () => {
      cancelled = true;
    };
  }, [tenantId, t]);

  useEffect(() => {
    if (!tenantId) return;
    let cancelled = false;
    Promise.all([getTenantTtsModels(tenantId), getTenantTtsProviders(tenantId)])
      .then(([list, providerList]) => {
        if (cancelled) return;
        setTtsServer(list);
        setTtsDraft(ttsSavedMap(list));
        setTtsProviders(providerList);
        setTtsProviderDraft(Object.fromEntries(providerList.map((p) => [p.provider_id, p.enabled])));
        setTtsError(null);
      })
      .catch((e) => !cancelled && setTtsError(messageOf(e, t("superAdmin.agentStudio.tts.loadFailed", "Could not load the text to speech models."))));
    return () => {
      cancelled = true;
    };
  }, [tenantId, t]);

  useEffect(() => {
    if (!tenantId) return;
    let cancelled = false;
    getTenantKb(tenantId)
      .then((kb) => {
        if (cancelled) return;
        setKbServer(kb);
        setKbDraft(kbDraftOf(kb));
        setKbError(null);
      })
      .catch((e) => !cancelled && setKbError(messageOf(e, t("superAdmin.agentStudio.kb.loadFailed", "Could not load the Knowledge Base settings."))));
    return () => {
      cancelled = true;
    };
  }, [tenantId, t]);

  useEffect(() => {
    if (!tenantId) return;
    let cancelled = false;
    getTenantAgentConfig(tenantId)
      .then((c) => {
        if (cancelled) return;
        setAcServer(c);
        setAcDraft(agentConfigDraftOf(c));
        setAcError(null);
      })
      .catch((e) => !cancelled && setAcError(messageOf(e, t("superAdmin.agentStudio.agentConfig.loadFailed", "Could not load the agent limits."))));
    return () => {
      cancelled = true;
    };
  }, [tenantId, t]);

  const saved = useMemo(() => (server ? toMap(server) : {}), [server]);
  const sttSaved = useMemo(() => (sttServer ? sttSavedMap(sttServer) : {}), [sttServer]);
  const ttsSaved = useMemo(() => (ttsServer ? ttsSavedMap(ttsServer) : {}), [ttsServer]);
  /** Model ids whose draft differs from what is saved. */
  const changed = Object.keys(saved).filter((id) => (llmDraft[id] ?? false) !== saved[id]);
  const providerSaved = useMemo(() => (server ? providerMap(server) : {}), [server]);
  const providerChanged = Object.keys(providerSaved).filter((id) => (providerDraft[id] ?? false) !== providerSaved[id]);
  const llmDirty = changed.length > 0 || providerChanged.length > 0;
  const sttChanged = sttChangedIds(sttSaved, sttDraft);
  const sttProviderSaved = useMemo(() => Object.fromEntries(sttProviders.map((p) => [p.provider_id, p.enabled])) as Record<string, boolean>, [sttProviders]);
  const sttProviderChanged = Object.keys(sttProviderSaved).filter((id) => (sttProviderDraft[id] ?? false) !== sttProviderSaved[id]);
  const sttDirty = sttChanged.length > 0 || sttProviderChanged.length > 0;
  const ttsChanged = ttsChangedIds(ttsSaved, ttsDraft);
  const ttsProviderSaved = useMemo(() => Object.fromEntries(ttsProviders.map((p) => [p.provider_id, p.enabled])) as Record<string, boolean>, [ttsProviders]);
  const ttsProviderChanged = Object.keys(ttsProviderSaved).filter((id) => (ttsProviderDraft[id] ?? false) !== ttsProviderSaved[id]);
  const ttsDirty = ttsChanged.length > 0 || ttsProviderChanged.length > 0;
  const kbDirty = !!kbServer && !!kbDraft && !kbSame(kbDraft, kbDraftOf(kbServer));
  const kbAtDefaults = !kbServer || !kbDraft || kbSame(kbDraft, kbDefaults(kbServer));
  const acDirty = !!acServer && !!acDraft && !agentConfigSame(acDraft, agentConfigDraftOf(acServer));
  const acAtDefaults = !acServer || !acDraft || agentConfigSame(acDraft, agentConfigDefaults(acServer));
  /** Unsaved switches on a live card. The sample parts keep their own draft. */
  const liveDirty = llmDirty || sttDirty || ttsDirty || kbDirty || acDirty;
  const dirty = liveDirty || draft.dirty;
  const llmAtDefaults = Object.keys(saved).every((id) => !llmDraft[id]) && Object.keys(providerSaved).every((id) => !providerDraft[id]);
  const sttAtDefaults = Object.keys(sttSaved).every((id) => !sttDraft[id]) && Object.keys(sttProviderSaved).every((id) => !sttProviderDraft[id]);
  const ttsAtDefaults = Object.keys(ttsSaved).every((id) => !ttsDraft[id]) && Object.keys(ttsProviderSaved).every((id) => !ttsProviderDraft[id]);

  // Closing the tab with unsaved switches asks first.
  useEffect(() => {
    if (!liveDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [liveDirty]);

  const suspended = server?.tenant_status === "suspended";
  const locked = !server || suspended || saving;
  /** The Knowledge Base card is locked on its own state, so it works even if the model lists could not load. */
  const kbLocked = !kbServer || kbServer.tenant_status === "suspended" || saving;

  /** The Agent Config card is locked on its own state, so it works even if the model lists could not load. */
  const acLocked = !acServer || acServer.tenant_status === "suspended" || saving;

  const switchTenant = (id: string) => {
    setAcServer(null);
    setAcDraft(null);
    setAcError(null);
    setKbServer(null);
    setKbDraft(null);
    setKbError(null);
    setServer(null);
    setLlmDraft({});
    setProviderDraft({});
    setSttServer(null);
    setSttDraft({});
    setSttProviders([]);
    setSttProviderDraft({});
    setSttError(null);
    setTtsServer(null);
    setTtsDraft({});
    setTtsProviders([]);
    setTtsProviderDraft({});
    setTtsError(null);
    setError(null);
    setToast(null);
    setLoading(true);
    setTenantId(id);
  };

  const pickTenant = (id: string) => {
    if (id === tenantId) return;
    if (!liveDirty) return switchTenant(id);
    setConfirm({
      title: t("superAdmin.modules.discardTitle", "Discard unsaved changes?"),
      body: t("superAdmin.modules.discard", "You have unsaved changes. If you switch tenant, they are lost."),
      confirmLabel: t("superAdmin.modules.discardConfirm", "Discard and switch"),
      onConfirm: () => switchTenant(id),
    });
  };

  const reset = () => {
    setLlmDraft(Object.fromEntries(Object.keys(saved).map((id) => [id, false])));
    setProviderDraft(Object.fromEntries(Object.keys(providerSaved).map((id) => [id, false])));
    setSttDraft(Object.fromEntries(Object.keys(sttSaved).map((id) => [id, false])));
    setSttProviderDraft(Object.fromEntries(Object.keys(sttProviderSaved).map((id) => [id, false])));
    setTtsDraft(Object.fromEntries(Object.keys(ttsSaved).map((id) => [id, false])));
    setTtsProviderDraft(Object.fromEntries(Object.keys(ttsProviderSaved).map((id) => [id, false])));
    // Knowledge Base: back to Disabled, 20 MB and 10 files, on screen only. Nothing is written until Save changes.
    if (kbServer) setKbDraft(kbDefaults(kbServer));
    // Agent Config: back to the default limits, on screen only. Nothing is written until Save changes.
    if (acServer) setAcDraft(agentConfigDefaults(acServer));
    draft.reset();
  };

  const save = async () => {
    if (!dirty) return;
    if (!liveDirty) {
      draft.save();
      return;
    }
    const tenantName = tenants.find((x) => x.id === tenantId)?.name ?? "";
    const counts = (ids: string[], draftOf: Record<string, boolean>) => {
      const on = ids.filter((id) => draftOf[id]).length;
      return [
        on > 0 ? `${on} ${t("superAdmin.modules.switchedOn", "switched on")}` : "",
        ids.length - on > 0 ? `${ids.length - on} ${t("superAdmin.modules.switchedOff", "switched off")}` : "",
      ]
        .filter(Boolean)
        .join(", ");
    };
    setSaving(true);
    setError(null);
    setToast(null);
    // Each live card is saved on its own, all of its changes or none. One failing does not undo or hide the other.
    const done: string[] = [];
    const failed: string[] = [];
    if (llmDirty) {
      try {
        // Providers and models go in one request: the server applies the providers first, so a provider and its models can be switched on together.
        const result = await saveTenantLlmModels(
          tenantId,
          Object.fromEntries(changed.map((id) => [id, llmDraft[id] ?? false])),
          Object.fromEntries(providerChanged.map((id) => [id, providerDraft[id] ?? false]))
        );
        setServer(result);
        setLlmDraft(toMap(result));
        setProviderDraft(providerMap(result));
        const providerText = providerChanged.length > 0 ? ` ${t("superAdmin.agentStudio.llm.providersPart", "Providers")}: ${counts(providerChanged, providerDraft)}.` : "";
        const modelText = changed.length > 0 ? ` ${counts(changed, llmDraft)}.` : "";
        done.push(`${t("superAdmin.agentStudio.llm.savedFor", "Language models saved for")} ${tenantName}.${providerText}${modelText}`);
      } catch (e) {
        // The draft stays, so nothing the Super Admin chose is lost.
        failed.push(`${t("superAdmin.agentStudio.llm.part", "Language models")}: ${messageOf(e, t("superAdmin.agentStudio.llm.saveFailed", "Could not save the models."))}`);
      }
    }
    if (sttDirty) {
      try {
        // Providers and models go in one request: the server applies the providers first, so a provider and its models can be switched on together.
        const result = await saveTenantSttModels(
          tenantId,
          Object.fromEntries(sttChanged.map((id) => [id, sttDraft[id] ?? false])),
          Object.fromEntries(sttProviderChanged.map((id) => [id, sttProviderDraft[id] ?? false]))
        );
        setSttServer(result.models);
        setSttDraft(sttSavedMap(result.models));
        setSttProviders(result.providers);
        setSttProviderDraft(Object.fromEntries(result.providers.map((p) => [p.provider_id, p.enabled])));
        const providerText = sttProviderChanged.length > 0 ? ` ${t("superAdmin.agentStudio.stt.providersPart", "Providers")}: ${counts(sttProviderChanged, sttProviderDraft)}.` : "";
        const modelText = sttChanged.length > 0 ? ` ${counts(sttChanged, sttDraft)}.` : "";
        done.push(`${t("superAdmin.agentStudio.stt.savedFor", "Speech to text models saved for")} ${tenantName}.${providerText}${modelText}`);
      } catch (e) {
        failed.push(`${t("superAdmin.agentStudio.stt.part", "Speech to text")}: ${messageOf(e, t("superAdmin.agentStudio.stt.saveFailed", "Could not save the speech to text models."))}`);
      }
    }
    if (ttsDirty) {
      try {
        // Providers and models go in one request: the server applies the providers first, so a provider and its models can be switched on together.
        const result = await saveTenantTtsModels(
          tenantId,
          Object.fromEntries(ttsChanged.map((id) => [id, ttsDraft[id] ?? false])),
          Object.fromEntries(ttsProviderChanged.map((id) => [id, ttsProviderDraft[id] ?? false]))
        );
        setTtsServer(result.models);
        setTtsDraft(ttsSavedMap(result.models));
        setTtsProviders(result.providers);
        setTtsProviderDraft(Object.fromEntries(result.providers.map((p) => [p.provider_id, p.enabled])));
        const providerText = ttsProviderChanged.length > 0 ? ` ${t("superAdmin.agentStudio.tts.providersPart", "Providers")}: ${counts(ttsProviderChanged, ttsProviderDraft)}.` : "";
        const modelText = ttsChanged.length > 0 ? ` ${counts(ttsChanged, ttsDraft)}.` : "";
        done.push(`${t("superAdmin.agentStudio.tts.savedFor", "Text to speech models saved for")} ${tenantName}.${providerText}${modelText}`);
      } catch (e) {
        failed.push(`${t("superAdmin.agentStudio.tts.part", "Text to speech")}: ${messageOf(e, t("superAdmin.agentStudio.tts.saveFailed", "Could not save the text to speech models."))}`);
      }
    }
    if (kbDirty && kbDraft) {
      try {
        // One request: the status and both limits are applied together or not at all.
        const result = await saveTenantKb(tenantId, kbDraft);
        setKbServer(result);
        setKbDraft(kbDraftOf(result));
        done.push(`${t("superAdmin.agentStudio.kb.savedFor", "Knowledge Base saved for")} ${tenantName}.`);
      } catch (e) {
        // The draft stays, so nothing the Super Admin chose is lost.
        failed.push(`${t("superAdmin.agentStudio.kb.part", "Knowledge Base")}: ${messageOf(e, t("superAdmin.agentStudio.kb.saveFailed", "Could not save the Knowledge Base settings."))}`);
      }
    }
    if (acDirty && acDraft) {
      try {
        // One request: both limits are applied together or not at all.
        const result = await saveTenantAgentConfig(tenantId, acDraft);
        setAcServer(result);
        setAcDraft(agentConfigDraftOf(result));
        done.push(`${t("superAdmin.agentStudio.agentConfig.savedFor", "Agent limits saved for")} ${tenantName}.`);
      } catch (e) {
        // The draft stays, so nothing the Super Admin chose is lost.
        failed.push(`${t("superAdmin.agentStudio.agentConfig.part", "Agent limits")}: ${messageOf(e, t("superAdmin.agentStudio.agentConfig.saveFailed", "Could not save the agent limits."))}`);
      }
    }
    if (done.length > 0) setSavedOnce(true);
    if (failed.length === 0) {
      draft.save();
      setToast({ tone: "success", text: done.join(" ") });
    } else {
      // Say exactly which part saved and which did not.
      const savedText = done.length > 0 ? ` ${t("superAdmin.agentStudio.partialSaved", "These were saved:")} ${done.join(" ")}` : "";
      setToast({ tone: "error", text: `${t("superAdmin.agentStudio.partialNotSaved", "Not saved:")} ${failed.join(" ")}${savedText}` });
    }
    setSaving(false);
  };

  const [tab, setTab] = useState<AgentStudioTab>("agentConfig");
  const tabs: PillTab<AgentStudioTab>[] = [
    { key: "agentConfig", label: t("superAdmin.agentStudio.tabs.agentConfig", "Agent Config"), icon: Bot },
    { key: "models", label: t("superAdmin.agentStudio.tabs.models", "Models"), icon: Cpu },
    { key: "tools", label: t("superAdmin.agentStudio.tabs.tools", "Tools"), icon: Wrench },
    { key: "knowledgeBase", label: t("superAdmin.agentStudio.tabs.knowledgeBase", "Knowledge Base"), icon: Database },
  ];

  const change = (patch: Partial<AgentStudioPermissions>) => draft.edit((prev) => ({ ...prev, ...patch }));

  const picker = <TenantSwitcher items={tenantItems(tenants, t("superAdmin.tenants.profile.notSet", "Not set"))} value={tenantId} onChange={pickTenant} loading={tenantsLoading} label={t("superAdmin.modules.chooseTenant", "Choose a tenant")} />;

  return (
    <div className="sa-page flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("superAdmin.agentStudio.title", "Studio Controls")}
        subtitle={t("superAdmin.agentStudio.subtitle", "Control what each admin can use in Agent Studio.")}
        icon={<SlidersHorizontal size={22} strokeWidth={2} />}
        center={picker}
        rightClassName="w-full sm:w-auto sm:max-w-full sm:shrink-0"
        actions={
          <PermissionActions
            dirty={dirty}
            atDefaults={llmAtDefaults && sttAtDefaults && ttsAtDefaults && kbAtDefaults && acAtDefaults && draft.atDefaults}
            savedThisSession={(savedOnce || draft.savedThisSession) && !dirty}
            onReset={reset}
            onSave={() => void save()}
            disabled={locked}
          />
        }
      />
      {/* One scroll box for everything under the title card, so the notices and the tabs scroll with the cards. */}
      <div className="sa-scroll flex min-h-0 flex-1 flex-col">
      {error && (
        <p role="alert" className="mx-2.5 mt-3 rounded-2xl border border-status-danger/30 sm:mx-4 sm:mt-4 bg-status-danger-bg px-4 py-3 text-[13px] text-status-danger-text">
          {error}
        </p>
      )}
      {suspended && (
        <div role="status" className="mx-2.5 mt-3 flex items-start gap-2.5 rounded-2xl border border-status-warning/30 sm:mx-4 sm:mt-4 bg-status-warning-bg/70 px-4 py-3 text-[13px] leading-snug text-ink">
          <PowerOff size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-status-warning-text" />
          <span>{t("superAdmin.agentStudio.llm.suspendedNotice", "This tenant is switched off. Its options are locked. Switch it on in Manage Tenants to change them.")}</span>
        </div>
      )}
      {tenantId && (
        <>
          {/* pb-4: the cards scroll under this bar, so the gap below the tabs stays when they are scrolled. */}
          <div className="shrink-0 px-2.5 pb-3 pt-3 sm:px-4 sm:pb-4 sm:pt-4">
            <PillTabs compact className="mx-auto max-w-[1760px] max-sm:grid max-sm:grid-cols-2" tabs={tabs} value={tab} onChange={setTab} label={t("superAdmin.agentStudio.tabs.label", "Agent Studio sections")} idPrefix={AGENT_STUDIO_TABS_ID} />
          </div>
          {/* key: a new tenant starts the limit boxes from that tenant's values, not from half-typed text. */}
          <PermissionsPanel
            key={tenantId}
            tab={tab}
            permissions={draft.current}
            onChange={change}
            locked={locked}
            showTenantNotice={false}
            llmCard={<LlmModelsCard models={server ? server.models : null} providers={server ? server.providers : []} enabled={llmDraft} onChange={setLlmDraft} providerEnabled={providerDraft} onProviderChange={setProviderDraft} locked={locked} loading={loading} />}
            sttCard={<SttModelsCard models={sttServer} providers={sttProviders} enabled={sttDraft} onChange={setSttDraft} providerEnabled={sttProviderDraft} onProviderChange={setSttProviderDraft} locked={locked || !sttServer} loading={!sttServer && !sttError} error={sttError} />}
            ttsCard={<TtsModelsCard models={ttsServer} providers={ttsProviders} enabled={ttsDraft} onChange={setTtsDraft} providerEnabled={ttsProviderDraft} onProviderChange={setTtsProviderDraft} locked={locked || !ttsServer} loading={!ttsServer && !ttsError} error={ttsError} />}
            agentConfigCard={
              <AgentLimitsCard
                config={acServer}
                draft={acDraft ?? { agents: 0, versions: 0 }}
                onChange={(patch) => setAcDraft((prev) => (prev ? { ...prev, ...patch } : prev))}
                locked={acLocked}
                loading={!acServer && !acError}
                error={acError}
              />
            }
            kbCard={
              <KbCard
                kb={kbServer}
                draft={kbDraft ?? { enabled: false, fileMb: 0, files: 0 }}
                onChange={(patch) => setKbDraft((prev) => (prev ? { ...prev, ...patch } : prev))}
                locked={kbLocked}
                loading={!kbServer && !kbError}
                error={kbError}
              />
            }
          />
        </>
      )}
      {!tenantId && (
        <p className="py-12 text-center text-sm text-ink-muted">
          {tenantsLoading ? t("superAdmin.modules.loading", "Loading...") : error ? "" : t("superAdmin.modules.noTenant", "No tenant has signed up yet.")}
        </p>
      )}
      </div>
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
