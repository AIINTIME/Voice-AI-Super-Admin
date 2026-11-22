import { ALL_MODELS, LLM_MODELS } from "@/super-admin/mockup-data/agent-studio";
import type { AgentStudioPermissions, ModelOption } from "@/super-admin/components/agent-studio/types";

/** Prefix for the ids that tie the Agent Studio tab buttons to their panels. */
export const AGENT_STUDIO_TABS_ID = "agent-studio";

/** True when two permission sets hold the same values (model switches, Tools, Regression Tests, upload limits). */
export function samePermissions(a: AgentStudioPermissions, b: AgentStudioPermissions): boolean {
  return (
    a.tools === b.tools &&
    a.regressionTests === b.regressionTests &&
    a.knowledgeBase === b.knowledgeBase &&
    a.kbMaxFileMb === b.kbMaxFileMb &&
    a.kbMaxFiles === b.kbMaxFiles &&
    ALL_MODELS.every((m) => (a.models[m.id] ?? false) === (b.models[m.id] ?? false))
  );
}

/** The models grouped by provider, in the order each provider first appears. */
export function vendorsOf(models: ModelOption[]): { name: string; models: ModelOption[] }[] {
  const byName = new Map<string, ModelOption[]>();
  for (const model of models) byName.set(model.vendor, [...(byName.get(model.vendor) ?? []), model]);
  return [...byName.entries()].map(([name, list]) => ({ name, models: list }));
}

/** A provider counts as enabled when at least one of its models is. STT and TTS are switched provider by provider. */
export function isProviderEnabled(p: AgentStudioPermissions, vendorModels: ModelOption[]): boolean {
  return vendorModels.some((m) => p.models[m.id] ?? false);
}

/** How many of the given models (the LLM models by default) the admin may use. */
export function enabledModelCount(p: AgentStudioPermissions, models: ModelOption[] = LLM_MODELS): number {
  return models.filter((m) => p.models[m.id] ?? false).length;
}
