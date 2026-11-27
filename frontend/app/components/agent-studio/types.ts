/** Super Admin > Agent Studio: the shapes of the data. The sample values live in "app/mockup-data/agent-studio.ts". */

/** Tenant lifecycle. Trial and Active tenants can be used. Suspended and Offboarding tenants have every option off and locked. */
export type AdminStatus = "trial" | "active" | "suspended" | "offboarding";

/** Where a tenant's data lives (spec Module 2.2: India is the default). */
export type TenantRegion = "india" | "uae" | "bangladesh";

/** The tabs of Super Admin > Agent Studio. */
export type AgentStudioTab = "models" | "tools" | "knowledgeBase";

export interface AdminAccount {
  id: string;
  /** The label shown in the admin picker. For a tenant made with the New tenant form this is the tenant name. */
  name: string;
  /** Sample tenants have one. The New tenant form does not collect it. */
  email?: string;
  workspace: string;
  status: AdminStatus;
  agentCount: number;
  /** Billing ID, entered in the New tenant form. */
  billingId?: string;
  /** Tenant profile. Sample data for the first tenants, filled in by the New tenant form for the rest. A password is never stored here. */
  legalName?: string;
  /** GSTIN or trade licence. */
  taxId?: string;
  region?: TenantRegion;
  billingEmail?: string;
  /** ISO date. */
  createdAt?: string;
}

/** One model an admin can be given: a language model (LLM), a speech to text model (STT) or a text to speech model (TTS). */
export interface ModelOption {
  /** The provider id the app serves, for example "openai-gpt-4o". Unique across LLM, STT and TTS. */
  id: string;
  name: string;
  /** The provider the model is grouped under in the picker. */
  vendor: string;
  /** One line shown under the model name. */
  summary: string;
  /** True when this model cannot be switched ON for now, for example because its provider is off in Settings. A model that is
   *  already on can still be switched off. */
  unavailable?: boolean;
  /** Why it is unavailable. Shown as the hint on the locked switch. */
  unavailableHint?: string;
}

/** Everything the Super Admin can control for one admin inside Agent Studio. Nothing else belongs here. */
export interface AgentStudioPermissions {
  /** Model id (LLM, STT or TTS) -> may this admin pick it in Voice & Models. */
  models: Record<string, boolean>;
  /** The Tools page and the Tools tab in the agent builder. */
  tools: boolean;
  /** The Regression Tests page. */
  regressionTests: boolean;
  /** The Knowledge Base page and uploads. While off, the two limits below do not apply. */
  knowledgeBase: boolean;
  /** Largest single file this admin may upload to the Knowledge Base, in MB. */
  kbMaxFileMb: number;
  /** Most files this admin may keep in the Knowledge Base. */
  kbMaxFiles: number;
}
