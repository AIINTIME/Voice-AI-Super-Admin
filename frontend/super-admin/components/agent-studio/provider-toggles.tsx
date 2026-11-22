"use client";

import { useMemo } from "react";
import { useT } from "@/super-admin/lib/i18n/language-provider";
import { cn } from "@/super-admin/lib/utils";
import { ToggleSwitch } from "@/super-admin/components/agent-studio/controls";
import { isProviderEnabled, vendorsOf } from "@/super-admin/components/agent-studio/permissions";
import { ProviderMark } from "@/super-admin/components/agent-studio/provider-icon";
import type { AgentStudioPermissions, ModelOption } from "@/super-admin/components/agent-studio/types";

/**
 * The permissions for one kind of model (STT or TTS), one switch per provider, in a tall fixed-height single-column list that scrolls. There is no choice of single models: a
 * provider's switch turns all of its models on or off together. The stored value is still one on/off per model id, so the
 * backend ids do not change. The last enabled provider can never be switched off, because an admin with no provider of
 * a kind could not run an agent.
 */
export function ProviderToggles({
  models,
  lastOneHint,
  permissions,
  onChange,
  locked,
}: {
  /** The models of this kind. */
  models: ModelOption[];
  /** Shown on the last enabled provider's switch, for example "At least one speech to text provider must stay enabled." */
  lastOneHint: string;
  permissions: AgentStudioPermissions;
  onChange: (patch: Partial<AgentStudioPermissions>) => void;
  /** The tenant is switched off: every provider shows as off and cannot be changed. */
  locked?: boolean;
}) {
  const t = useT();
  const providers = useMemo(() => vendorsOf(models), [models]);
  const enabledCount = providers.filter((p) => isProviderEnabled(permissions, p.models)).length;
  const lockedHint = t("superAdmin.tenants.lockedHint", "This tenant is switched off. Switch it on to change this.");

  const setProvider = (providerModels: ModelOption[], next: boolean) =>
    onChange({ models: { ...permissions.models, ...Object.fromEntries(providerModels.map((m) => [m.id, next])) } });

  return (
    <ul
      aria-label={t("superAdmin.agentStudio.providers.label", "Providers")}
      tabIndex={0}
      // A tall, fixed height, so the card keeps one size however many providers there are. The single-column list scrolls inside it.
      className="scrollbar-visible grid h-[clamp(20rem,52dvh,32rem)] content-start gap-3 overflow-x-hidden overflow-y-scroll overscroll-y-contain rounded-lg py-1 pl-1 pr-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-violet-500"
    >
      {providers.map((provider) => {
        const on = isProviderEnabled(permissions, provider.models);
        const isLast = on && enabledCount === 1;
        const names = provider.models.map((m) => m.name).join(", ");
        return (
          <li key={provider.name} className="rounded-xl border border-white bg-white/60 px-4 py-3">
            <div className="flex items-center gap-3.5">
              <ProviderMark name={provider.name} faded={!on} />
              <div className={cn("min-w-0 flex-1 transition-opacity", !on && "opacity-60")}>
                <p className="text-[14px] font-semibold text-ink">{provider.name}</p>
                <p className="mt-0.5 truncate text-[12.5px] leading-snug text-ink-muted" title={names}>
                  {names}
                </p>
              </div>
              <span className="hidden w-[58px] shrink-0 text-right text-[12px] font-medium text-ink-muted xs:block">
                {on ? t("superAdmin.agentStudio.state.on", "Enabled") : t("superAdmin.agentStudio.state.off", "Disabled")}
              </span>
              <ToggleSwitch
                checked={on}
                onChange={(next) => setProvider(provider.models, next)}
                label={provider.name}
                disabled={locked || isLast}
                title={locked ? lockedHint : isLast ? lastOneHint : undefined}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
