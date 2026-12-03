import { request } from "@/app/components/tenants/tenant-api";

/** One limit as the server states it: the range, the default and the preset chips. The screen never hard-codes these numbers. */
export interface AgentLimitRule {
  min: number;
  max: number;
  default: number;
  presets: number[];
}

/** What the server holds for one tenant (sa_tenant_agent_config). A tenant with no row reads as the defaults (configured is false). */
export interface TenantAgentConfig {
  tenant_id: string;
  tenant_status: "onboarding" | "active" | "suspended";
  configured: boolean;
  max_agents: number;
  max_versions_per_agent: number;
  limits: { agents: AgentLimitRule; versions: AgentLimitRule };
}

/** What the screen shows: the saved state plus the Super Admin's unsaved changes. */
export interface AgentConfigDraft {
  agents: number;
  versions: number;
}

export const getTenantAgentConfig = (tenantId: string): Promise<TenantAgentConfig> => request<TenantAgentConfig>(`/tenants/${tenantId}/agent-config`);

/** Saves both limits in one request (all of it is applied or none of it) and returns what the server now holds. */
export const saveTenantAgentConfig = (tenantId: string, draft: AgentConfigDraft): Promise<TenantAgentConfig> =>
  request<TenantAgentConfig>(`/tenants/${tenantId}/agent-config`, {
    method: "PUT",
    body: JSON.stringify({ max_agents: draft.agents, max_versions_per_agent: draft.versions }),
  });

/** The draft that matches what the server holds. */
export const agentConfigDraftOf = (c: TenantAgentConfig): AgentConfigDraft => ({ agents: c.max_agents, versions: c.max_versions_per_agent });

/** The platform default limits the server states. */
export const agentConfigDefaults = (c: TenantAgentConfig): AgentConfigDraft => ({ agents: c.limits.agents.default, versions: c.limits.versions.default });

export const agentConfigSame = (a: AgentConfigDraft, b: AgentConfigDraft): boolean => a.agents === b.agents && a.versions === b.versions;
