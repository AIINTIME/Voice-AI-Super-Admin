/**
 * Super Admin > Tenants Activity: the filter lists and the activity records the page shows.
 * Import as "@/app/mockup-data/tenants-activity".
 *
 * Frontend design only. The people, addresses, numbers and events are made up, nothing is read from a server. The tenants are not: the page reads the real
 * tenants (GET /tenants) and hands them to `buildTenantsActivity`, which spreads the records over them, so every real tenant picked in the page has activity
 * to show. The records have the fields of a row of the Audit Logs table (AuditRow in app/components/audit/audit-api.ts), so the page can reuse that table,
 * filter bar and detail panel as they are. Replace with the audit API (GET /audit-logs with a tenant filter) when the page goes live.
 *
 * The times are laid out from "now": the first 40 records fall between the 1st of this month (UTC) and now (so the default month filter always has rows), and the
 * rest fall in the month before. Newest first, like the real log.
 */
import type { AuditMeta, AuditRow } from "@/app/components/audit/audit-api";
import type { Tenant } from "@/app/components/tenants/tenant-api";

/** The same lists the server sends for the Area, Action and Result filters (GET /audit-logs/meta), cut to what these records use. */
export const ACTIVITY_META: AuditMeta = {
  categories: [
    { key: "access", label: "Modules and access" },
    { key: "allocation", label: "Agent Config" },
    { key: "tokens", label: "Tokens and credits" },
    { key: "audit", label: "Audit" },
  ],
  outcomes: [
    { key: "success", label: "Done" },
    { key: "refused", label: "Refused" },
    { key: "failure", label: "Failed" },
  ],
  actions: [
    { action: "page_enabled", label: "switched a module on for a tenant", category: "access" },
    { action: "page_disabled", label: "switched a module off for a tenant", category: "access" },
    { action: "access_level_changed", label: "changed an access level for a tenant", category: "access" },
    { action: "stt_access_denied", label: "was refused: an STT model was used without access by a tenant", category: "access" },
    { action: "llm_alloc_enabled", label: "switched an LLM model on for a tenant", category: "allocation" },
    { action: "stt_alloc_created", label: "gave an STT model to a tenant", category: "allocation" },
    { action: "tts_alloc_disabled", label: "switched a TTS model off for a tenant", category: "allocation" },
    { action: "kb_alloc_enabled", label: "switched the Knowledge Base on for a tenant", category: "allocation" },
    { action: "agent_alloc_limits", label: "changed the agent limits for a tenant", category: "allocation" },
    { action: "llm_palloc_limit", label: "set the token total of the LLM provider for a tenant", category: "tokens" },
    { action: "stt_palloc_limit", label: "set the credits or minutes of the STT provider for a tenant", category: "tokens" },
    { action: "tts_palloc_limit", label: "set the credits or minutes of the TTS provider for a tenant", category: "tokens" },
    { action: "change_refused", label: "tried a change that was refused", category: "audit" },
  ],
};

const ACTORS = ["superadmin@hiandhello.example", "support.lead@hiandhello.example", "billing.ops@hiandhello.example"];

type Outcome = "success" | "refused" | "failure";

/** One record before its time, id and summary are worked out: [tenant number (1 and up; a number past the last real tenant goes round to the first), action, who (0 to 2), result, from, to, reason, what it is about]. */
type Event = [number, string, number, Outcome, string?, string?, string?, string?];

/** Newest first. The first 40 are this month, the last 24 are last month. */
const EVENTS: Event[] = [
  [3, "page_enabled", 0, "success", undefined, "Agent Studio", undefined, "Agent Studio"],
  [3, "tts_palloc_limit", 2, "success", "400", "700", undefined, "TTS provider (minutes)"],
  [1, "llm_palloc_limit", 2, "success", "5,000,000", "8,000,000", undefined, "LLM provider"],
  [5, "access_level_changed", 1, "success", undefined, "Agent Studio: Edit", undefined, "Agent Studio"],
  [2, "page_enabled", 0, "success", undefined, "Telephony", undefined, "Telephony"],
  [4, "access_level_changed", 1, "success", undefined, "Second Brain: View", undefined, "Second Brain"],
  [6, "kb_alloc_enabled", 0, "success", undefined, undefined, undefined, "Knowledge Base"],
  [6, "stt_palloc_limit", 2, "success", "1,000", "1,800", undefined, "STT provider (minutes)"],
  [2, "stt_palloc_limit", 2, "success", "1,200", "2,000", undefined, "STT provider (minutes)"],
  [1, "page_disabled", 0, "success", undefined, "Second Brain", undefined, "Second Brain"],
  [3, "page_disabled", 1, "success", undefined, "Telephony", undefined, "Telephony"],
  [4, "tts_palloc_limit", 2, "success", "600", "900", undefined, "TTS provider (minutes)"],
  [5, "stt_access_denied", 0, "refused", undefined, undefined, "The tenant has no access to this STT model."],
  [1, "agent_alloc_limits", 0, "success", "10 agents", "15 agents", undefined, "Agent limits"],
  [2, "llm_alloc_enabled", 0, "success", undefined, undefined, undefined, "LLM model"],
  [4, "page_enabled", 1, "success", undefined, "Agent Studio", undefined, "Agent Studio"],
  [6, "access_level_changed", 1, "success", undefined, "Dashboard: View", undefined, "Dashboard"],
  [3, "stt_alloc_created", 0, "success", undefined, undefined, undefined, "STT model"],
  [1, "llm_alloc_enabled", 0, "success", undefined, undefined, undefined, "LLM model"],
  [2, "change_refused", 0, "refused", undefined, undefined, "This change is not allowed while the tenant is suspended."],
  [5, "tts_alloc_disabled", 0, "success", undefined, undefined, undefined, "TTS model"],
  [4, "llm_palloc_limit", 2, "success", "2,000,000", "3,500,000", undefined, "LLM provider"],
  [2, "stt_access_denied", 0, "refused", undefined, undefined, "The tenant has no access to this STT model."],
  [2, "agent_alloc_limits", 0, "success", "8 agents", "12 agents", undefined, "Agent limits"],
  [6, "kb_alloc_enabled", 0, "success", undefined, undefined, undefined, "Knowledge Base"],
  [1, "access_level_changed", 1, "success", undefined, "Telephony: Edit", undefined, "Telephony"],
  [3, "page_enabled", 0, "success", undefined, "Dashboard", undefined, "Dashboard"],
  [5, "page_disabled", 1, "success", undefined, "Agent Studio", undefined, "Agent Studio"],
  [4, "stt_palloc_limit", 2, "success", "800", "1,500", undefined, "STT provider (minutes)"],
  [1, "llm_palloc_limit", 2, "success", "4,000,000", "6,000,000", undefined, "LLM provider"],
  [6, "llm_alloc_enabled", 0, "success", undefined, undefined, undefined, "LLM model"],
  [2, "tts_palloc_limit", 2, "success", "300", "600", undefined, "TTS provider (minutes)"],
  [3, "page_enabled", 0, "success", undefined, "Dashboard", undefined, "Dashboard"],
  [5, "change_refused", 0, "failure", undefined, undefined, "The request could not be saved. Try again."],
  [4, "agent_alloc_limits", 0, "success", "5 agents", "9 agents", undefined, "Agent limits"],
  [1, "stt_alloc_created", 0, "success", undefined, undefined, undefined, "STT model"],
  [2, "page_enabled", 1, "success", undefined, "Second Brain", undefined, "Second Brain"],
  [3, "access_level_changed", 1, "success", undefined, "Agent Studio: View", undefined, "Agent Studio"],
  [6, "page_enabled", 0, "success", undefined, "Agent Studio", undefined, "Agent Studio"],
  [4, "page_disabled", 0, "success", undefined, "Telephony", undefined, "Telephony"],
  // Last month.
  [1, "llm_palloc_limit", 2, "success", "3,000,000", "5,000,000", undefined, "LLM provider"],
  [2, "access_level_changed", 1, "success", undefined, "Second Brain: Edit", undefined, "Second Brain"],
  [3, "page_enabled", 0, "success", undefined, "Second Brain", undefined, "Second Brain"],
  [5, "access_level_changed", 1, "success", undefined, "Telephony: View", undefined, "Telephony"],
  [4, "stt_alloc_created", 0, "success", undefined, undefined, undefined, "STT model"],
  [1, "page_enabled", 0, "success", undefined, "Agent Studio", undefined, "Agent Studio"],
  [6, "tts_alloc_disabled", 0, "success", undefined, undefined, undefined, "TTS model"],
  [2, "llm_alloc_enabled", 0, "success", undefined, undefined, undefined, "LLM model"],
  [5, "stt_alloc_created", 0, "success", undefined, undefined, undefined, "STT model"],
  [1, "tts_palloc_limit", 2, "success", "200", "300", undefined, "TTS provider (minutes)"],
  [4, "page_enabled", 1, "success", undefined, "Second Brain", undefined, "Second Brain"],
  [3, "kb_alloc_enabled", 0, "success", undefined, undefined, undefined, "Knowledge Base"],
  [2, "stt_palloc_limit", 2, "success", "500", "1,200", undefined, "STT provider (minutes)"],
  [5, "page_enabled", 0, "success", undefined, "Second Brain", undefined, "Second Brain"],
  [1, "agent_alloc_limits", 0, "success", "5 agents", "10 agents", undefined, "Agent limits"],
  [4, "change_refused", 0, "refused", undefined, undefined, "The tenant is not active."],
  [6, "page_enabled", 1, "success", undefined, "Telephony", undefined, "Telephony"],
  [2, "access_level_changed", 1, "success", undefined, "Dashboard: Edit", undefined, "Dashboard"],
  [3, "tts_palloc_limit", 2, "success", "900", "1,200", undefined, "TTS provider (minutes)"],
  [1, "access_level_changed", 1, "success", undefined, "Telephony: View", undefined, "Telephony"],
  [4, "llm_palloc_limit", 2, "success", "1,000,000", "2,000,000", undefined, "LLM provider"],
  [5, "kb_alloc_enabled", 0, "success", undefined, undefined, undefined, "Knowledge Base"],
  [2, "page_disabled", 0, "success", undefined, "Telephony", undefined, "Telephony"],
  [1, "page_enabled", 1, "success", undefined, "Dashboard", undefined, "Dashboard"],
  [4, "page_disabled", 0, "success", undefined, "Second Brain", undefined, "Second Brain"],
];

const CURRENT_MONTH_COUNT = 40;
const CATEGORY_OF = new Map(ACTIVITY_META.actions.map((a) => [a.action, a.category]));
const LABEL_OF = new Map(ACTIVITY_META.actions.map((a) => [a.action, a.label]));
const ENTITY_OF: Record<string, string> = { access: "page", allocation: "allocation", tokens: "allocation", audit: "request" };
const FROM_TO = ["_palloc_limit", "agent_alloc_limits"];

/** The one sentence of a row, written the way the server writes it: who, what was done, and from what to what. */
function summaryOf(actor: string, action: string, tenant: string, from?: string, to?: string, reason?: string): string {
  if (action === "change_refused") return `${actor} tried a change, and it ${reason?.includes("could not be saved") ? "failed" : "was refused"}${reason ? `: ${reason}` : ""}`;
  const sentence = `${actor} ${(LABEL_OF.get(action) ?? action).replace("a tenant", tenant)}`;
  if (from && to && FROM_TO.some((part) => action.endsWith(part) || action === part)) return `${sentence}, from ${from} to ${to}`;
  if (to && (action.startsWith("page_") || action === "access_level_changed")) return `${sentence}: ${to}`;
  return sentence;
}

/**
 * The activity records, newest first, spread over `tenants` (none gives no records), with times laid out from `now` (see the top of the file). Called by the page with the real tenants; `now` is a parameter so a test can fix it.
 */
export function buildTenantsActivity(tenants: Tenant[], now: Date = new Date()): AuditRow[] {
  if (tenants.length === 0) return [];
  const monthStart = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1)).getTime();
  const previousStart = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 1, 1)).getTime();
  const span = Math.max(now.getTime() - monthStart, 3_600_000);
  const step = span / CURRENT_MONTH_COUNT;
  const lastMonthStep = (monthStart - previousStart) / (EVENTS.length - CURRENT_MONTH_COUNT);
  const total = EVENTS.length;

  return EVENTS.map(([tenantNo, action, who, outcome, from, to, reason, about], index) => {
    const tenant = tenants[(tenantNo - 1) % tenants.length];
    const actor = ACTORS[who];
    // A small steady offset (under 40% of a step) so the times are not evenly spaced. It is smaller than the step, so the order holds.
    const wobble = ((index * 37) % 100) / 100;
    const at =
      index < CURRENT_MONTH_COUNT
        ? now.getTime() - step * (index + 0.5) + step * 0.4 * wobble
        : monthStart - lastMonthStep * (index - CURRENT_MONTH_COUNT + 0.5) + lastMonthStep * 0.4 * wobble;
    const category = CATEGORY_OF.get(action) ?? "audit";
    const seq = total - index;
    const oldValue = from ?? null;
    return {
      id: `act-${String(seq).padStart(4, "0")}`,
      seq,
      occurred_at: new Date(at).toISOString(),
      actor_email: actor,
      actor_id: `usr-sample-${who + 1}`,
      actor_role: "super_admin",
      actor_type: "user",
      action,
      category,
      outcome,
      reason: reason ?? null,
      tenant_id: tenant.id,
      tenant_name: tenant.name,
      entity_type: ENTITY_OF[category] ?? null,
      entity_id: `${tenant.id}`,
      old_value: oldValue,
      new_value: to ?? null,
      details: about ? { target: about } : null,
      source_ip: `203.0.113.${10 + who}`,
      user_agent: "Mozilla/5.0 (sample browser)",
      request_id: `req-sample-${String(seq).padStart(4, "0")}`,
      is_legacy: false,
      row_hash: null,
      summary: summaryOf(actor, action, tenant.name, from, to, reason),
    };
  });
}
