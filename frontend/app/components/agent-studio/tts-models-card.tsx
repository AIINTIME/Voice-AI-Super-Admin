"use client";

import { useMemo } from "react";
import Link from "next/link";
import { AudioLines, PowerOff } from "lucide-react";
import { SUPER_ADMIN_SETTINGS_PATH } from "@/app/common/lib/routes";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Tag } from "@/app/components/agent-studio/controls";
import { ModelProviders } from "@/app/components/agent-studio/model-providers";
import { SettingsCard } from "@/app/components/agent-studio/settings-ui";
import type { ModelOption } from "@/app/components/agent-studio/types";
import type { TtsTenantProvider } from "@/app/components/settings/tts-api";
import { NO_MODEL, modelLabel, modelNotes, versionLabel, type TenantTtsModel } from "@/app/components/settings/tts-view";

/**
 * The Text to speech (TTS) card of Agent Config, fed by the real registry instead of sample data.
 *
 * The providers and models come from Settings > TTS. The switches are the selected tenant's own: one tenant can have a model that
 * another does not. A model can be given before it is ready. The row then says what is missing (provider off, model off...), and the
 * tenant can use it once it is. A model that is deprecated cannot be newly given.
 *
 * A provider saved with no model name has one "No model provided" row. Giving it to a tenant gives that provider.
 */
export function TtsModelsCard({
  models,
  providers,
  enabled,
  onChange,
  providerEnabled,
  onProviderChange,
  locked,
  loading,
  error,
}: {
  /** The tenant's models. Null while loading or when none is picked. */
  models: TenantTtsModel[] | null;
  /** The providers, with whether each is given to this tenant. */
  providers: TtsTenantProvider[];
  /** Draft: model id -> on or off. */
  enabled: Record<string, boolean>;
  onChange: (next: Record<string, boolean>) => void;
  /** Draft: provider id -> given to this tenant or not. A provider's models can be switched on only while its switch is on. */
  providerEnabled: Record<string, boolean>;
  onProviderChange: (next: Record<string, boolean>) => void;
  locked: boolean;
  loading: boolean;
  /** Why the models could not be loaded, if they could not. */
  error?: string | null;
}) {
  const t = useT();
  const providerByName = useMemo(() => new Map(providers.map((p) => [p.provider_name, p])), [providers]);

  const options = useMemo<ModelOption[]>(
    () =>
      (models ?? []).map(({ model }) => {
        const notes = modelNotes(model).map((n) => t(n.id, n.text));
        const version = `${t("superAdmin.agentStudio.tts.version", "Version")}: ${versionLabel({ display_name: model.version_name })}`;
        const base = model.description?.trim() || (model.model_code === NO_MODEL ? t("superAdmin.agentStudio.tts.placeholderLine", "No model name was given for this provider") : model.model_code);
        const line = `${version} · ${base}`;
        return {
          id: model.id,
          name: modelLabel(model),
          vendor: model.provider_name,
          summary: notes.length ? `${line} · ${notes.join(" · ")}` : line,
          // A deprecated model is locked. So is every model of a provider that is not given to this tenant (or is off in Settings).
          unavailable: model.is_deprecated || !model.provider_is_active || !(providerEnabled[model.provider_id] ?? false),
          unavailableHint: model.is_deprecated
            ? t("superAdmin.agentStudio.tts.cannotGive", "This model is deprecated, so it cannot be given to a tenant. Switch it off to remove it.")
            : !model.provider_is_active
              ? t("superAdmin.agentStudio.tts.switchOnFirst", "Switch this provider on in Settings first, then give it to a tenant.")
              : `${t("superAdmin.agentStudio.tts.enableForTenant", "Enable the provider for this tenant first:")} ${model.provider_name}`,
        };
      }),
    [models, providerEnabled, t]
  );

  const on = options.filter((o) => enabled[o.id]).length;
  const offProviders = [...new Set((models ?? []).filter((x) => !x.model.provider_is_active).map((x) => x.model.provider_name))];
  const badge = (
    <Tag size="lg" tone={options.length > 0 && on === options.length ? "success" : on === 0 ? "danger" : "warning"}>
      {on} {t("superAdmin.agentStudio.models.of", "of")} {options.length} {t("superAdmin.agentStudio.models.enabled", "enabled")}
    </Tag>
  );

  return (
    <SettingsCard
      searchTarget="studio-tts-card"
      icon={AudioLines}
      title={t("superAdmin.agentStudio.tts.title", "Text to speech (TTS)")}
      hint={t("superAdmin.agentStudio.tts.hintTenant", "Pick a provider, then choose which of its models this tenant can use in Voice & Models. A disabled model is hidden from the dropdown.")}
      badge={models ? badge : undefined}
    >
      {error ? (
        <p role="alert" className="rounded-xl bg-status-danger-bg px-3 py-2 text-[12.5px] leading-snug text-status-danger-text">
          {error}
        </p>
      ) : models === null ? (
        <p className="py-8 text-center text-sm text-ink-muted">{loading ? t("superAdmin.agentStudio.tts.loading", "Loading text to speech models...") : ""}</p>
      ) : options.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink-muted">{t("superAdmin.agentStudio.tts.none", "No text to speech models are set up yet. Add a provider and its models in Settings > TTS first.")}</p>
      ) : (
        <div className="flex flex-col gap-4">
          {offProviders.length > 0 && (
            <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-status-warning/30 bg-status-warning-bg/70 px-4 py-3">
              <p className="flex min-w-0 flex-1 items-start gap-2.5 text-[13px] leading-snug text-ink">
                <PowerOff size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-status-warning-text" />
                <span>
                  <span className="font-semibold">{offProviders.join(", ")}</span>{" "}
                  {offProviders.length === 1
                    ? t("superAdmin.agentStudio.tts.oneOff", "is off in Settings, so it cannot be given to a tenant. Switch it on in Settings > TTS.")
                    : t("superAdmin.agentStudio.tts.manyOff", "are off in Settings, so they cannot be given to a tenant. Switch them on in Settings > TTS.")}
                </span>
              </p>
              <Link
                href={SUPER_ADMIN_SETTINGS_PATH}
                className="shrink-0 rounded-full border border-accent-violet-500/25 bg-white/70 px-3.5 py-1.5 text-xs font-medium text-[#345746] transition-all duration-200 hover:-translate-y-px hover:border-accent-violet-500"
              >
                {t("superAdmin.agentStudio.tts.openSettings", "Open Settings > TTS")}
              </Link>
            </div>
          )}
          <ModelProviders
            models={options}
            rowIcon={AudioLines}
            lastOneHint=""
            enabled={enabled}
            onChange={onChange}
            locked={locked}
            allowNone
            providerSwitch={{
              label: t("superAdmin.agentStudio.tts.providerSwitch", "Enabled for this tenant"),
              checked: (name) => {
                const p = providerByName.get(name);
                return !!p && (providerEnabled[p.provider_id] ?? false);
              },
              // It can be turned on only while the provider is switched on in Settings.
              disabled: (name) => !providerByName.get(name)?.provider_is_active,
              hint: (name) =>
                providerByName.get(name)?.provider_is_active ? undefined : t("superAdmin.agentStudio.tts.providerSwitchOffHint", "Switch this provider on in Settings first."),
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
