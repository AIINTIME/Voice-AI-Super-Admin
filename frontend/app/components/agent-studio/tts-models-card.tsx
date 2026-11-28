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
  enabled,
  onChange,
  locked,
  loading,
  error,
}: {
  /** The tenant's models. Null while loading or when none is picked. */
  models: TenantTtsModel[] | null;
  /** Draft: model id -> on or off. */
  enabled: Record<string, boolean>;
  onChange: (next: Record<string, boolean>) => void;
  locked: boolean;
  loading: boolean;
  /** Why the models could not be loaded, if they could not. */
  error?: string | null;
}) {
  const t = useT();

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
          // Only a deprecated model is locked. A model whose provider is off can still be given.
          unavailable: model.is_deprecated,
          unavailableHint: t("superAdmin.agentStudio.tts.cannotGive", "This model is deprecated, so it cannot be given to a tenant. Switch it off to remove it."),
        };
      }),
    [models, t]
  );

  const on = options.filter((o) => enabled[o.id]).length;
  const offProviders = [...new Set((models ?? []).filter((x) => !x.model.provider_is_active).map((x) => x.model.provider_name))];
  const badge = (
    <Tag tone={options.length > 0 && on === options.length ? "success" : on === 0 ? "muted" : "warning"}>
      {on} {t("superAdmin.agentStudio.models.of", "of")} {options.length} {t("superAdmin.agentStudio.models.enabled", "enabled")}
    </Tag>
  );

  return (
    <SettingsCard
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
                    ? t("superAdmin.agentStudio.tts.oneOff", "is off, so its models do not work for any tenant yet. A model can still be given now. Switch the provider on in Settings > TTS.")
                    : t("superAdmin.agentStudio.tts.manyOff", "are off, so their models do not work for any tenant yet. Models can still be given now. Switch the providers on in Settings > TTS.")}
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
          <ModelProviders models={options} rowIcon={AudioLines} lastOneHint="" enabled={enabled} onChange={onChange} locked={locked} allowNone />
        </div>
      )}
    </SettingsCard>
  );
}
