"use client";

import type { ReactNode } from "react";
import { AudioLines, Cpu, Database, FlaskConical, Mic, Wrench } from "lucide-react";
import { InactiveTenantNotice } from "@/app/components/inactive-tenant-notice";
import { tabButtonId, tabPanelId } from "@/app/components/pill-tabs";
import { useTenantLocked } from "@/app/components/context/use-tenant-locked";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { ALL_MODELS, LLM_MODELS, PLATFORM_LIMITS, STT_MODELS, TTS_MODELS } from "@/app/mockup-data/agent-studio";
import { LimitControl, Tag, ToggleSwitch } from "@/app/components/agent-studio/controls";
import { ModelProviders } from "@/app/components/agent-studio/model-providers";
import { ProviderToggles } from "@/app/components/agent-studio/provider-toggles";
import { AGENT_STUDIO_TABS_ID, enabledModelCount, isProviderEnabled, vendorsOf } from "@/app/components/agent-studio/permissions";
import { SettingsCard, SwitchRow } from "@/app/components/agent-studio/settings-ui";
import type { AgentStudioPermissions, AgentStudioTab, ModelOption } from "@/app/components/agent-studio/types";

/** The Agent Studio permissions of the selected admin, one tab at a time under the page header. Only the three Super
 *  Admin controls live here: Models (LLM, STT and TTS, provider by provider), Tools (Tools and Regression Tests), and
 *  Knowledge Base (on or off, and the upload limits). The tab bar itself is drawn by the page. */
export function PermissionsPanel({
  tab,
  permissions: stored,
  onChange,
  llmCard,
  sttCard,
  ttsCard,
  locked: lockedProp,
  showTenantNotice = true,
}: {
  /** The tab to show. */
  tab: AgentStudioTab;
  permissions: AgentStudioPermissions;
  onChange: (patch: Partial<AgentStudioPermissions>) => void;
  /** Replaces the sample Language models card, for example with the one that reads the registry. */
  llmCard?: ReactNode;
  /** Replaces the sample Speech to text card, for example with the one that reads the STT registry. */
  sttCard?: ReactNode;
  /** Replaces the sample Text to speech card, for example with the one that reads the TTS registry. */
  ttsCard?: ReactNode;
  /** Overrides the "tenant is switched off" state of the sample admin picker, for pages that pick real tenants. */
  locked?: boolean;
  /** The sample admin notice. Pages with a real tenant picker show their own. */
  showTenantNotice?: boolean;
}) {
  const t = useT();
  // A tenant that is switched off has every option off and locked. What was chosen before is kept in `stored` and comes back
  // when the tenant is switched on again.
  const sampleLocked = useTenantLocked();
  const locked = lockedProp ?? sampleLocked;
  const permissions: AgentStudioPermissions = locked
    ? { ...stored, tools: false, regressionTests: false, knowledgeBase: false, models: Object.fromEntries(ALL_MODELS.map((m) => [m.id, false])) }
    : stored;
  const lockedHint = t("superAdmin.tenants.lockedHint", "This tenant is switched off. Switch it on to change this.");
  const countBadge = (enabled: number, total: number) => (
    <Tag size="lg" tone={total > 0 && enabled === total ? "success" : enabled === 0 ? "danger" : "warning"}>
      {enabled} {t("superAdmin.agentStudio.models.of", "of")} {total} {t("superAdmin.agentStudio.models.enabled", "enabled")}
    </Tag>
  );
  // LLM counts models. STT and TTS are switched by provider, so they count providers.
  const modelBadge = (models: ModelOption[]) => countBadge(enabledModelCount(permissions, models), models.length);
  const providerBadge = (models: ModelOption[]) => {
    const providers = vendorsOf(models);
    return countBadge(providers.filter((p) => isProviderEnabled(permissions, p.models)).length, providers.length);
  };

  return (
    <section
      aria-label={t("superAdmin.agentStudio.permissions.title", "Agent Studio permissions")}
      className="scrollbar-thin viewport-fit-scroll min-h-0 flex-1 overflow-y-auto pb-4 pl-4 pr-2 pt-1"
    >
      <div className="flex flex-col gap-4">
        {showTenantNotice && <InactiveTenantNotice />}
        <div role="tabpanel" id={tabPanelId(AGENT_STUDIO_TABS_ID, tab)} aria-labelledby={tabButtonId(AGENT_STUDIO_TABS_ID, tab)} className="flex flex-col gap-4">
          {/* Models: LLM, STT and TTS, each by provider */}
          {tab === "models" && (
            <>
              {llmCard ?? (
              <SettingsCard
                icon={Cpu}
                title={t("superAdmin.agentStudio.models.title", "Language models (LLM)")}
                hint={t(
                  "superAdmin.agentStudio.models.hintProviders",
                  "Pick a provider, then choose which of its models this admin can use in Voice & Models. A disabled model is hidden from the dropdown."
                )}
                badge={modelBadge(LLM_MODELS)}
              >
                <ModelProviders
                  models={LLM_MODELS}
                  rowIcon={Cpu}
                  lastOneHint={t("superAdmin.agentStudio.models.lastOne", "At least one model must stay enabled.")}
                  enabled={permissions.models}
                  onChange={(models) => onChange({ models })}
                  locked={locked}
                />
              </SettingsCard>
              )}

              {/* STT and TTS. The sample cards sit side by side (two tall single-column cards, stacked on a narrow screen). The real STT
                  card has a provider list and a model list, so with it the two cards stack at full width. */}
              <div className={sttCard || ttsCard ? "flex flex-col gap-4" : "grid gap-4 lg:grid-cols-2"}>
                {sttCard ?? (
                <SettingsCard
                  icon={Mic}
                  title={t("superAdmin.agentStudio.stt.title", "Speech to text (STT)")}
                  hint={t(
                    "superAdmin.agentStudio.stt.hint2",
                    "Choose which speech to text providers this admin can use in Voice & Models. A disabled provider is hidden from the dropdown."
                  )}
                  badge={providerBadge(STT_MODELS)}
                >
                  <ProviderToggles
                    models={STT_MODELS}
                    lastOneHint={t("superAdmin.agentStudio.stt.lastOne2", "At least one speech to text provider must stay enabled.")}
                    permissions={permissions}
                    onChange={onChange}
                    locked={locked}
                  />
                </SettingsCard>
                )}

                {ttsCard ?? (
                <SettingsCard
                  icon={AudioLines}
                  title={t("superAdmin.agentStudio.tts.title", "Text to speech (TTS)")}
                  hint={t(
                    "superAdmin.agentStudio.tts.hint2",
                    "Choose which text to speech providers this admin can use in Voice & Models. A disabled provider is hidden from the dropdown."
                  )}
                  badge={providerBadge(TTS_MODELS)}
                >
                  <ProviderToggles
                    models={TTS_MODELS}
                    lastOneHint={t("superAdmin.agentStudio.tts.lastOne2", "At least one text to speech provider must stay enabled.")}
                    permissions={permissions}
                    onChange={onChange}
                    locked={locked}
                  />
                </SettingsCard>
                )}
              </div>
            </>
          )}

          {/* Tools: Tools and Regression Tests */}
          {tab === "tools" && (
            <SettingsCard
              icon={Wrench}
              title={t("superAdmin.agentStudio.features.title", "Tools and Regression Tests")}
              hint={t("superAdmin.agentStudio.features.hint", "Switch a whole area of Agent Studio on or off for this admin.")}
            >
              <ul className="grid gap-4 md:grid-cols-2">
                <SwitchRow
                  tile
                  icon={Wrench}
                  name={t("superAdmin.agentStudio.features.tools", "Tools")}
                  description={t("superAdmin.agentStudio.features.toolsHint", "Shows the Tools page and the Tools tab in the agent builder.")}
                  checked={permissions.tools}
                  disabled={locked}
                  lockedHint={lockedHint}
                  onChange={(next) => onChange({ tools: next })}
                />
                <SwitchRow
                  tile
                  icon={FlaskConical}
                  name={t("superAdmin.agentStudio.features.regression", "Regression Tests")}
                  description={t("superAdmin.agentStudio.features.regressionHint", "Shows the Regression Tests page.")}
                  checked={permissions.regressionTests}
                  disabled={locked}
                  lockedHint={lockedHint}
                  onChange={(next) => onChange({ regressionTests: next })}
                />
              </ul>
            </SettingsCard>
          )}

          {/* Knowledge Base: on or off, and the upload limits */}
          {tab === "knowledgeBase" && (
            <SettingsCard
              icon={Database}
              title={t("superAdmin.agentStudio.kb.title", "Knowledge Base uploads")}
              hint={t(
                "superAdmin.agentStudio.kb.hint",
                "Allow this admin to upload and manage Knowledge Base files, and set how much they can upload. Limits apply to new uploads."
              )}
              badge={
                <span className="flex shrink-0 items-center gap-3">
                  <span className="hidden text-[12px] font-medium text-ink-muted xs:block">
                    {permissions.knowledgeBase ? t("superAdmin.agentStudio.state.on", "Enabled") : t("superAdmin.agentStudio.state.off", "Disabled")}
                  </span>
                  <ToggleSwitch
                    checked={permissions.knowledgeBase}
                    onChange={(next) => onChange({ knowledgeBase: next })}
                    label={t("superAdmin.agentStudio.kb.title", "Knowledge Base uploads")}
                    disabled={locked}
                    title={locked ? lockedHint : undefined}
                  />
                </span>
              }
            >
              <div className="grid gap-4 md:grid-cols-2">
                <LimitControl
                  label={t("superAdmin.agentStudio.kb.fileSize", "Maximum file size")}
                  hint={`${t("superAdmin.agentStudio.kb.fileSizeHint", "Largest single file.")} ${t("superAdmin.agentStudio.kb.platformMax", "Platform maximum:")} ${PLATFORM_LIMITS.fileMb.max} MB.`}
                  unit="MB"
                  value={permissions.kbMaxFileMb}
                  min={PLATFORM_LIMITS.fileMb.min}
                  max={PLATFORM_LIMITS.fileMb.max}
                  presets={PLATFORM_LIMITS.fileMb.presets}
                  onChange={(next) => onChange({ kbMaxFileMb: next })}
                  disabled={!permissions.knowledgeBase}
                />
                <LimitControl
                  label={t("superAdmin.agentStudio.kb.fileCount", "Maximum number of files")}
                  hint={`${t("superAdmin.agentStudio.kb.fileCountHint", "Most files kept in the Knowledge Base.")} ${t("superAdmin.agentStudio.kb.platformMax", "Platform maximum:")} ${PLATFORM_LIMITS.files.max}.`}
                  unit={t("superAdmin.agentStudio.kb.filesUnit", "files")}
                  value={permissions.kbMaxFiles}
                  min={PLATFORM_LIMITS.files.min}
                  max={PLATFORM_LIMITS.files.max}
                  presets={PLATFORM_LIMITS.files.presets}
                  onChange={(next) => onChange({ kbMaxFiles: next })}
                  disabled={!permissions.knowledgeBase}
                />
              </div>
            </SettingsCard>
          )}
        </div>
      </div>
    </section>
  );
}
