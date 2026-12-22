import { getTenantAgentConfig, type TenantAgentConfig } from "@/app/components/agent-studio/agent-config-api";
import { getTenantLlmLimits, type TenantLlmLimits } from "@/app/components/agent-studio/llm-api";
import { listTenantSttProviders, type SttTenantProvider } from "@/app/components/settings/stt-api";
import { listTenantTtsProviders, type TtsTenantProvider } from "@/app/components/settings/tts-api";
import { getTenantTelephony, type TenantTelephony } from "@/app/components/tenant-telephony/tenant-telephony-api";
import { getModules, type TenantModules } from "@/app/components/tenants/modules-api";

/**
 * Founder > Client Portfolio reads only endpoints that already exist, all behind the Super Admin sign-in (require_super_admin):
 *   GET /tenants                          the clients
 *   GET /support/tickets                  every tenant's tickets, one call (up to the server's list limit)
 *   GET /tenants/{id}/agent-config        agent limits
 *   GET /tenants/{id}/llm-limits          LLM token totals
 *   GET /tenants/{id}/tts-providers       TTS amounts
 *   GET /tenants/{id}/stt-providers       STT amounts
 *   GET /tenants/{id}/modules             modules enabled
 *   GET /tenants/{id}/concurrent-calls    telephony carriers and numbers
 * The six per-client calls run only when a client card is opened, never for the whole list at once.
 */

/** One call's outcome. A failed call is kept as its message, so only its own section shows an error. */
export type Part<T> = { ok: true; data: T } | { ok: false; error: string };

export interface ClientDetail {
  agentConfig: Part<TenantAgentConfig>;
  llm: Part<TenantLlmLimits>;
  tts: Part<TtsTenantProvider[]>;
  stt: Part<SttTenantProvider[]>;
  modules: Part<TenantModules>;
  telephony: Part<TenantTelephony>;
}

export const settle = async <T>(call: Promise<T>, fallback: string): Promise<Part<T>> => {
  try {
    return { ok: true, data: await call };
  } catch (e) {
    return { ok: false, error: e instanceof Error && e.message ? e.message : fallback };
  }
};

export async function loadClientDetail(tenantId: string): Promise<ClientDetail> {
  const [agentConfig, llm, tts, stt, modules, telephony] = await Promise.all([
    settle(getTenantAgentConfig(tenantId), "Could not load the agent limits."),
    settle(getTenantLlmLimits(tenantId), "Could not load the LLM credits."),
    settle(listTenantTtsProviders(tenantId), "Could not load the TTS credits."),
    settle(listTenantSttProviders(tenantId), "Could not load the STT credits."),
    settle(getModules(tenantId), "Could not load the modules."),
    settle(getTenantTelephony(tenantId), "Could not load the telephony providers."),
  ]);
  return { agentConfig, llm, tts, stt, modules, telephony };
}
