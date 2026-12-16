"use client";

import { Bot } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import type { AgentConfigDraft, TenantAgentConfig } from "@/app/components/agent-studio/agent-config-api";
import { LimitControl } from "@/app/components/agent-studio/controls";
import { SettingsCard } from "@/app/components/agent-studio/settings-ui";

/**
 * The Agent Config tab of Studio Controls, fed by the database (sa_tenant_agent_config). It sets how many agents this admin may
 * create, and how many versions each agent may have. The ranges, defaults and preset chips come from the server. Every change is a
 * draft: nothing is written until Save changes.
 */
export function AgentLimitsCard({
  config,
  draft,
  onChange,
  locked,
  loading,
  error,
}: {
  /** What the server holds for this tenant. Null while it loads. */
  config: TenantAgentConfig | null;
  draft: AgentConfigDraft;
  onChange: (patch: Partial<AgentConfigDraft>) => void;
  /** Suspended tenant, saving, or still loading. */
  locked: boolean;
  loading: boolean;
  error: string | null;
}) {
  const t = useT();
  const platformMax = t("superAdmin.agentStudio.kb.platformMax", "Platform maximum:");

  return (
    <SettingsCard
      searchTarget="studio-agent-limits-card"
      icon={Bot}
      title={t("superAdmin.agentStudio.agentConfig.title", "Agent limits")}
      hint={t("superAdmin.agentStudio.agentConfig.liveHint", "Set how many agents this admin can create, and how many versions each agent can have.")}
    >
      {error && (
        <p role="alert" className="rounded-2xl border border-status-danger/30 bg-status-danger-bg px-4 py-3 text-[13px] text-status-danger-text">
          {error}
        </p>
      )}
      {!config && !error && <LimitsSkeleton label={t("superAdmin.modules.loading", "Loading...")} />}
      {config && (
        <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
          <LimitControl
            label={t("superAdmin.agentStudio.agentConfig.agents", "Maximum number of agents")}
            hint={`${t("superAdmin.agentStudio.agentConfig.agentsHint", "Most agents this admin can create.")} ${platformMax} ${config.limits.agents.max}.`}
            unit={t("superAdmin.agentStudio.agentConfig.agentsUnit", "agents")}
            value={draft.agents}
            min={config.limits.agents.min}
            max={config.limits.agents.max}
            presets={config.limits.agents.presets}
            onChange={(next) => onChange({ agents: next })}
            disabled={locked}
          />
          <LimitControl
            label={t("superAdmin.agentStudio.agentConfig.versions", "Maximum versions per agent")}
            hint={`${t("superAdmin.agentStudio.agentConfig.versionsHint", "Most versions one agent can have.")} ${platformMax} ${config.limits.versions.max}.`}
            unit={t("superAdmin.agentStudio.agentConfig.versionsUnit", "versions")}
            value={draft.versions}
            min={config.limits.versions.min}
            max={config.limits.versions.max}
            presets={config.limits.versions.presets}
            onChange={(next) => onChange({ versions: next })}
            disabled={locked}
          />
        </div>
      )}
    </SettingsCard>
  );
}

/** A grey placeholder shaped like the two limit boxes, shown while the limits load. */
function LimitsSkeleton({ label }: { label: string }) {
  const bar = "rounded-full bg-ink-muted/15";
  return (
    <div role="status" aria-busy="true" aria-label={label} className="grid animate-pulse gap-4 motion-reduce:animate-none md:grid-cols-2">
      {[0, 1].map((i) => (
        <div key={i} className="flex min-w-0 flex-col gap-3 rounded-2xl border border-white bg-white/60 p-4">
          <div className="flex flex-col gap-2">
            <div className={`${bar} h-4 w-48`} />
            <div className={`${bar} h-3 w-64 max-w-full`} />
          </div>
          <div className="flex items-center gap-3">
            <div className={`${bar} h-2 flex-1`} />
            <div className="h-10 w-[148px] shrink-0 rounded-xl bg-ink-muted/15" />
          </div>
          <div className="flex gap-2">
            {[0, 1, 2, 3].map((j) => (
              <div key={j} className={`${bar} h-6 w-16`} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
