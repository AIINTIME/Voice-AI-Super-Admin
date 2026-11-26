import type { ModuleSettings } from "@/app/components/modules/types";

// Frontend sample data, not real tenant entitlements. The groups and modules mirror the sidebar of the tenant app.
// The one-line descriptions are placeholder wording. [TO CONFIRM] with product.
export type ModuleDef = { id: string; name: string; description: string };
export type ModuleGroup = { id: string; title: string; hint: string; modules: ModuleDef[] };

export const MODULE_GROUPS: ModuleGroup[] = [
  {
    id: "overview",
    title: "Overview",
    hint: "The home screen of the tenant app.",
    modules: [{ id: "dashboard", name: "Dashboard", description: "Home overview for the tenant." }],
  },
  {
    id: "build",
    title: "Build",
    hint: "Create and configure voice agents.",
    modules: [
      { id: "agent-studio", name: "Agent Studio", description: "Build and configure voice agents." },
      { id: "second-brain", name: "Second Brain", description: "Knowledge and memory the agents draw on." },
      { id: "telephony", name: "Telephony", description: "Phone numbers and call routing." },
    ],
  },
  {
    id: "engage",
    title: "Engage",
    hint: "Calls, contacts and campaigns.",
    modules: [
      { id: "call-history", name: "Call History", description: "Log of past calls." },
      { id: "contacts", name: "Contacts", description: "Contact lists." },
      { id: "outbound-campaigns", name: "Outbound Campaigns", description: "Set up outbound calling." },
      { id: "campaign-results", name: "Campaign Results", description: "Outcomes of campaigns." },
      { id: "campaign-management", name: "Campaign Management", description: "Run and monitor campaigns." },
    ],
  },
  {
    id: "optimize",
    title: "Optimize",
    hint: "Test, measure and connect.",
    modules: [
      { id: "simulation", name: "Simulation", description: "Test agents before going live." },
      { id: "evaluations", name: "Evaluations", description: "Score agent performance." },
      { id: "integrations", name: "Integrations", description: "Connect other systems." },
      { id: "developers", name: "Developers", description: "API access and developer tools." },
    ],
  },
  {
    id: "account",
    title: "Account",
    hint: "Help and tenant settings.",
    modules: [
      { id: "customer-support", name: "Customer Support", description: "Help and support for the tenant." },
      { id: "settings", name: "Settings", description: "Tenant settings." },
    ],
  },
];

export const ALL_MODULES: ModuleDef[] = MODULE_GROUPS.flatMap((group) => group.modules);

/** Platform default: every module on. Reset to defaults restores this. */
export const DEFAULT_MODULES: ModuleSettings = Object.fromEntries(ALL_MODULES.map(({ id }) => [id, true]));

const only = (off: string[]): ModuleSettings => ({ ...DEFAULT_MODULES, ...Object.fromEntries(off.map((id) => [id, false])) });

export const SAMPLE_MODULES: Record<string, ModuleSettings> = {
  "adm-1": DEFAULT_MODULES,
  "adm-2": only(["second-brain", "outbound-campaigns", "campaign-results", "campaign-management"]),
  "adm-3": only(["second-brain", "simulation", "evaluations", "integrations", "developers"]),
  "adm-4": only(["developers"]),
};
