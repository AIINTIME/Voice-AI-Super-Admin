"use client";

import { useState } from "react";
import { Bot } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { LimitControl } from "@/app/components/agent-studio/controls";
import { SettingsCard } from "@/app/components/agent-studio/settings-ui";

/** Sample ranges for the mockup. The real ranges will come from the server when this tab gets a backend. */
const AGENTS = { min: 1, max: 100, presets: [5, 10, 25, 50], start: 10 };
const VERSIONS = { min: 1, max: 50, presets: [3, 5, 10, 20], start: 5 };

/**
 * The Agent Config tab of Studio Controls. Mockup only: no backend, nothing is saved, and the values reset when the tenant or the
 * page changes. It sets how many agents this admin may create, and how many versions each agent may have.
 */
export function AgentLimitsCard({ locked }: { locked: boolean }) {
  const t = useT();
  const [agents, setAgents] = useState(AGENTS.start);
  const [versions, setVersions] = useState(VERSIONS.start);

  return (
    <SettingsCard
      icon={Bot}
      title={t("superAdmin.agentStudio.agentConfig.title", "Agent limits")}
      hint={t("superAdmin.agentStudio.agentConfig.hint", "Set how many agents this admin can create, and how many versions each agent can have. Sample data: nothing is saved.")}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <LimitControl
          label={t("superAdmin.agentStudio.agentConfig.agents", "Maximum number of agents")}
          hint={`${t("superAdmin.agentStudio.agentConfig.agentsHint", "Most agents this admin can create.")} ${t("superAdmin.agentStudio.kb.platformMax", "Platform maximum:")} ${AGENTS.max}.`}
          unit={t("superAdmin.agentStudio.agentConfig.agentsUnit", "agents")}
          value={agents}
          min={AGENTS.min}
          max={AGENTS.max}
          presets={AGENTS.presets}
          onChange={setAgents}
          disabled={locked}
        />
        <LimitControl
          label={t("superAdmin.agentStudio.agentConfig.versions", "Maximum versions per agent")}
          hint={`${t("superAdmin.agentStudio.agentConfig.versionsHint", "Most versions one agent can have.")} ${t("superAdmin.agentStudio.kb.platformMax", "Platform maximum:")} ${VERSIONS.max}.`}
          unit={t("superAdmin.agentStudio.agentConfig.versionsUnit", "versions")}
          value={versions}
          min={VERSIONS.min}
          max={VERSIONS.max}
          presets={VERSIONS.presets}
          onChange={setVersions}
          disabled={locked}
        />
      </div>
    </SettingsCard>
  );
}
