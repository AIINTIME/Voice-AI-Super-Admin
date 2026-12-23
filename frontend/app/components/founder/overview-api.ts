import type { AuditPage, AuditRow } from "@/app/components/audit/audit-api";
import { settle, type Part } from "@/app/components/founder/client-portfolio-api";
import { AUDIT_WINDOW_DAYS, utcDayAgo } from "@/app/components/founder/overview-model";
import { listPhoneNumbers, type PhoneNumberRow } from "@/app/components/phone-numbers/phone-numbers-api";
import { getTenantLlmLimits, type LlmProviderLimit } from "@/app/components/agent-studio/llm-api";
import { listLlmProviders, type LlmProvider } from "@/app/components/settings/llm-providers-api";
import { listSttProviders, listTenantSttProviders, type SttProvider, type SttTenantProvider } from "@/app/components/settings/stt-api";
import { listTelephonyProviders, type TelephonyProvider } from "@/app/components/settings/telephony-api";
import { listTenantTtsProviders, listTtsProviders, type TtsProvider, type TtsTenantProvider } from "@/app/components/settings/tts-api";
import { listTickets, type TicketRow } from "@/app/components/support/ticket-api";
import { listTenants, request, type Tenant } from "@/app/components/tenants/tenant-api";

/**
 * Founder > Founder Overview reads only endpoints that already exist, all behind the Super Admin sign-in (require_super_admin):
 *   GET /tenants                              the clients
 *   GET /support/tickets                      every tenant's tickets, one call
 *   GET /llm/providers, /stt/providers, /tts/providers, /telephony/providers
 *   GET /phone-numbers                        every tenant's numbers
 *   GET /audit-logs?date_from=...             the last 7 days: newest rows and the total, then the failed and the refused totals
 *   GET /tenants/{id}/stt-providers, /tts-providers and /llm-limits
 *                                             the speech pools. The pool figures (account, handed out) are platform wide and the same for
 *                                             every tenant, so one tenant is asked, never all of them.
 * Thirteen calls, all started together. Each answers on its own, so one failure shows an error in its own section only.
 * It reads no billing, call or usage data: the platform holds none yet.
 */

export type { Part };

/** Turns the answer of a call into another shape, keeping its loading and error states. */
export function mapPart<T, U>(part: Part<T> | null, map: (data: T) => U): Part<U> | null {
  if (part === null || !part.ok) return part as Part<U> | null;
  return { ok: true, data: map(part.data) };
}

export interface AuditWindow {
  /** The newest rows of the window. */
  recent: AuditRow[];
  /** Every row of the window. Null when the server did not send a total. */
  total: number | null;
  /** Rows with outcome "failure" and "refused" in the window. Null when that call failed: the page then says it does not know. */
  failures: number | null;
  refused: number | null;
}

export interface OverviewData {
  tenants: Part<Tenant[]> | null;
  tickets: Part<TicketRow[]> | null;
  llm: Part<LlmProvider[]> | null;
  stt: Part<SttProvider[]> | null;
  tts: Part<TtsProvider[]> | null;
  telephony: Part<TelephonyProvider[]> | null;
  numbers: Part<PhoneNumberRow[]> | null;
  audit: Part<AuditWindow> | null;
  sttPool: Part<SttTenantProvider[]> | null;
  ttsPool: Part<TtsTenantProvider[]> | null;
  /** The LLM token limits and what is handed out, read through one tenant. The totals cover every tenant. */
  llmPool: Part<LlmProviderLimit[]> | null;
}

export const EMPTY_OVERVIEW: OverviewData = { tenants: null, tickets: null, llm: null, stt: null, tts: null, telephony: null, numbers: null, audit: null, sttPool: null, ttsPool: null, llmPool: null };

/** The tenant whose pool view is read: the first active one, else the first. Any tenant gives the same pool figures. */
export const poolTenantId = (tenants: readonly Pick<Tenant, "id" | "status">[]): string | null => (tenants.find((t) => t.status === "active") ?? tenants[0])?.id ?? null;

const auditQuery = (now: Date, extra: Record<string, string | number>) => {
  const params = new URLSearchParams({ date_from: utcDayAgo(AUDIT_WINDOW_DAYS - 1, now), ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, String(v)])) });
  return `/audit-logs?${params.toString()}`;
};

/** The audit window: the newest rows (with the window's total) and the failed and refused totals. A count that fails becomes null, not zero. */
export async function loadAuditWindow(now: Date): Promise<Part<AuditWindow>> {
  const [recent, failed, refused] = await Promise.all([
    settle(request<AuditPage>(auditQuery(now, { limit: 5 })), "Could not load the audit log."),
    settle(request<AuditPage>(auditQuery(now, { limit: 1, outcome: "failure" })), "Could not count failed actions."),
    settle(request<AuditPage>(auditQuery(now, { limit: 1, outcome: "refused" })), "Could not count refused actions."),
  ]);
  if (!recent.ok) return recent;
  return {
    ok: true,
    data: {
      recent: recent.data.items,
      total: recent.data.total ?? null,
      failures: failed.ok ? (failed.data.total ?? null) : null,
      refused: refused.ok ? (refused.data.total ?? null) : null,
    },
  };
}

type Setter = <K extends keyof OverviewData>(key: K, value: OverviewData[K]) => void;

/** Starts every call at once. `put` stores each answer as it lands. Resolves when all have answered. */
export function loadOverview(put: Setter, now: Date): Promise<unknown> {
  const tenants = settle(listTenants(), "Could not load the clients.");
  /** A pool call needs one tenant id, so it waits for the client list. */
  const pool = async <T>(read: (id: string) => Promise<T[]>, failure: string): Promise<Part<T[]>> => {
    const list = await tenants;
    if (!list.ok) return { ok: false, error: "The speech pools need the client list, which could not be loaded." };
    const id = poolTenantId(list.data);
    return id ? settle(read(id), failure) : { ok: true, data: [] };
  };
  return Promise.all([
    tenants.then((v) => put("tenants", v)),
    settle(listTickets(), "Could not load the tickets.").then((v) => put("tickets", v)),
    settle(listLlmProviders(), "Could not load the LLM providers.").then((v) => put("llm", v)),
    settle(listSttProviders(), "Could not load the STT providers.").then((v) => put("stt", v)),
    settle(listTtsProviders(), "Could not load the TTS providers.").then((v) => put("tts", v)),
    settle(listTelephonyProviders(), "Could not load the telephony carriers.").then((v) => put("telephony", v)),
    settle(listPhoneNumbers(), "Could not load the phone numbers.").then((v) => put("numbers", v)),
    loadAuditWindow(now).then((v) => put("audit", v)),
    pool(listTenantSttProviders, "Could not load the STT pools.").then((v) => put("sttPool", v)),
    pool(listTenantTtsProviders, "Could not load the TTS pools.").then((v) => put("ttsPool", v)),
    pool((id) => getTenantLlmLimits(id).then((r) => r.providers), "Could not load the LLM limits.").then((v) => put("llmPool", v)),
  ]);
}
