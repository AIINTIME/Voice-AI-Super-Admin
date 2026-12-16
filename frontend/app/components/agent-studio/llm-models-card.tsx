"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Cpu, PowerOff } from "lucide-react";
import { SUPER_ADMIN_SETTINGS_PATH } from "@/app/common/lib/routes";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Tag } from "@/app/components/agent-studio/controls";
import { ModelProviders } from "@/app/components/agent-studio/model-providers";
import type { TenantLlmModel, TenantLlmProvider } from "@/app/components/agent-studio/llm-api";
import { SettingsCard } from "@/app/components/agent-studio/settings-ui";
import type { ModelOption } from "@/app/components/agent-studio/types";

/**
 * The Language models (LLM) card of Agent Config, fed by the model registry instead of sample data.
 *
 * The providers and models come from the database. The switches are the selected tenant's own: one tenant can have a model
 * that another does not. A model can be switched on before its provider is ready. The row then says what is missing, and the
 * tenant can only use it once the provider is on and has a key.
 */
export function LlmModelsCard({
  models,
  providers,
  enabled,
  onChange,
  providerEnabled,
  onProviderChange,
  locked,
  loading,
}: {
  /** The registry's models for this tenant. Null while loading or when none is picked. */
  models: TenantLlmModel[] | null;
  /** The providers of those models, with whether each is given to this tenant. */
  providers: TenantLlmProvider[];
  /** Draft: model id -> on or off. */
  enabled: Record<string, boolean>;
  onChange: (next: Record<string, boolean>) => void;
  /** Draft: provider id -> given to this tenant or not. A provider's models can be switched on only while its switch is on. */
  providerEnabled: Record<string, boolean>;
  onProviderChange: (next: Record<string, boolean>) => void;
  locked: boolean;
  loading: boolean;
}) {
  const t = useT();
  const providerByName = useMemo(() => new Map(providers.map((p) => [p.provider_name, p])), [providers]);
  const providerOn = (providerId: string) => providerEnabled[providerId] ?? false;

  const options = useMemo<ModelOption[]>(
    () =>
      (models ?? []).map((m) => {
        const notes = [
          m.is_deprecated ? t("superAdmin.agentStudio.llm.deprecated", "Deprecated") : "",
          !m.provider_is_active ? t("superAdmin.agentStudio.llm.providerOff", "Provider is off") : "",
          m.provider_is_active && !m.provider_has_key ? t("superAdmin.agentStudio.llm.noKey", "Provider has no API key") : "",
          m.provider_is_active && !(providerEnabled[m.provider_id] ?? false) ? t("superAdmin.agentStudio.llm.notForTenant", "Provider is not enabled for this tenant") : "",
        ].filter(Boolean);
        const base = m.description?.trim() || m.model_code;
        return {
          id: m.model_id,
          name: m.display_name,
          vendor: m.provider_name,
          summary: notes.length ? `${base} · ${notes.join(" · ")}` : base,
          // A model is given to a tenant only while its provider is on in Settings > LLMs AND enabled for this tenant.
          unavailable: !m.provider_is_active || !(providerEnabled[m.provider_id] ?? false),
          unavailableHint: !m.provider_is_active
            ? t("superAdmin.agentStudio.llm.switchOnFirst", "Add a key for this provider in Settings > LLMs to switch it on, then give its models to a tenant.")
            : `${t("superAdmin.agentStudio.llm.enableForTenant", "Enable the provider for this tenant first:")} ${m.provider_name}`,
        };
      }),
    [models, providerEnabled, t]
  );

  const on = options.filter((o) => enabled[o.id]).length;
  const offProviders = [...new Set((models ?? []).filter((m) => !m.provider_is_active).map((m) => m.provider_name))];
  const badge = (
    <Tag size="lg" tone={options.length > 0 && on === options.length ? "success" : on === 0 ? "danger" : "warning"}>
      {on} {t("superAdmin.agentStudio.models.of", "of")} {options.length} {t("superAdmin.agentStudio.models.enabled", "enabled")}
    </Tag>
  );

  return (
    <SettingsCard
      searchTarget="studio-llm-card"
      icon={Cpu}
      title={t("superAdmin.agentStudio.models.title", "Language models (LLM)")}
      hint={t(
        "superAdmin.agentStudio.models.hintTenant",
        "Pick a provider, then choose which of its models this tenant can use in Voice & Models. A disabled model is hidden from the dropdown."
      )}
      badge={models ? badge : undefined}
    >
      {models === null ? (
        <p className="py-8 text-center text-sm text-ink-muted">{loading ? t("superAdmin.agentStudio.llm.loading", "Loading models...") : ""}</p>
      ) : options.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink-muted">
          {t("superAdmin.agentStudio.llm.none", "No language models are set up yet. Add models to the registry first.")}
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {offProviders.length > 0 && (
            <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-status-warning/30 bg-status-warning-bg/70 px-4 py-3">
              <p className="flex min-w-0 flex-1 items-start gap-2.5 text-[13px] leading-snug text-ink">
                <PowerOff size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-status-warning-text" />
                <span>
                  <span className="font-semibold">{offProviders.join(", ")}</span>{" "}
                  {offProviders.length === 1
                    ? t("superAdmin.agentStudio.llm.oneOff", "is off, so its models are locked. Add its API key in Settings > LLMs to switch it on.")
                    : t("superAdmin.agentStudio.llm.manyOff", "are off, so their models are locked. Add their API keys in Settings > LLMs to switch them on.")}
                </span>
              </p>
              <Link
                href={SUPER_ADMIN_SETTINGS_PATH}
                className="shrink-0 rounded-full border border-accent-violet-500/25 bg-white/70 px-3.5 py-1.5 text-xs font-medium text-[#345746] transition-all duration-200 hover:-translate-y-px hover:border-accent-violet-500"
              >
                {t("superAdmin.agentStudio.llm.openSettings", "Open Settings > LLMs")}
              </Link>
            </div>
          )}
          <ModelProviders
          models={options}
          rowIcon={Cpu}
          lastOneHint=""
          enabled={enabled}
          onChange={onChange}
          locked={locked}
          allowNone
          providerSwitch={{
            label: t("superAdmin.agentStudio.llm.providerSwitch", "Enabled for this tenant"),
            checked: (name) => {
              const p = providerByName.get(name);
              return !!p && providerOn(p.provider_id);
            },
            // It can be turned on only while the Super Admin has the provider switched on in Settings > LLMs.
            disabled: (name) => !providerByName.get(name)?.provider_is_active,
            hint: (name) =>
              providerByName.get(name)?.provider_is_active
                ? undefined
                : t("superAdmin.agentStudio.llm.providerSwitchOffHint", "Switch this provider on in Settings > LLMs first."),
            onChange: (name, next) => {
              const p = providerByName.get(name);
              if (p) onProviderChange({ ...providerEnabled, [p.provider_id]: next });
            },
          }}
        />
        </div>
      )}
    </SettingsCard>
  );
}
