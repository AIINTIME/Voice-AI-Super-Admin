import type { ClientDetail } from "@/app/components/founder/client-portfolio-api";
import type { DemoFigures } from "@/app/components/founder/client-portfolio-model";
import type { TicketPriority, TicketRow, TicketStatus } from "@/app/components/support/ticket-api";
import type { Tenant, TenantDbStatus } from "@/app/components/tenants/tenant-api";

/**
 * Sample data for a walkthrough of Founder > Client Portfolio. Frontend only: no API call, nothing is saved. Every figure here is made up.
 * The page shows it for every client while CLIENT_PORTFOLIO_DEMO is true. The page shows no "demo" label, so set the flag to false before the page
 * is used with a real client or shown as live data.
 *
 * It works for EVERY tenant: the numbers for a tenant come from its id, so the same tenant always shows the same figures, and any new tenant
 * gets a full set at once. If the real client list is empty or cannot be read, the page falls back to DEMO_TENANTS.
 * The company names are made up and match no real client.
 */

/** True: every client on the page shows the sample figures below. False: the page shows what the Super Admin returns. */
export const CLIENT_PORTFOLIO_DEMO = true;

/** A small fixed-seed random generator, so one tenant id always gives the same figures. */
function seeded(text: string) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i += 1) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    /** A whole number from min to max, both included. */
    int: (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min,
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)],
  };
}

const DEMO_NAMES: [string, TenantDbStatus][] = [
  ["Aster Logistics Private Limited", "active"],
  ["Bluewave Finserv", "active"],
  ["Cedar Health Network", "active"],
  ["Delta Retail Group", "active"],
  ["Evergreen Telecom Services", "active"],
  ["Falcon Insurance Brokers", "active"],
  ["Granite Education Trust", "active"],
  ["Harbor Hospitality", "active"],
  ["Indigo Motors", "active"],
  ["Juniper Realty", "active"],
  ["Kestrel Energy Limited", "active"],
  ["Lotus Consumer Brands", "active"],
  ["Meridian Travel", "active"],
  ["Northstar Capital", "onboarding"],
  ["Orchid Diagnostics", "suspended"],
];

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** 15 made-up clients: 13 active, one onboarding, one suspended. */
export const DEMO_TENANTS: Tenant[] = DEMO_NAMES.map(([name, status], i) => {
  const r = seeded(`tenant-${name}`);
  const first = name.split(" ")[0].toLowerCase();
  return {
    id: `demo-${slug(name)}`,
    name,
    status,
    gstin: null,
    admin_name: `${r.pick(["Anita", "Rahul", "Meera", "Imran", "Sneha", "Vikram", "Farah", "Arjun"])} ${r.pick(["Sen", "Das", "Rao", "Khan", "Iyer", "Roy", "Shah", "Nair"])}`,
    admin_email: `admin@${first}.example`,
    has_password: status !== "onboarding",
    created_at: new Date(Date.UTC(2025, 0, 10 + i * 17)).toISOString(),
    retention_days: 90,
    retention_saved: true,
  };
});

const MODULES: { key: string; name: string }[] = [
  { key: "dashboard", name: "Dashboard" },
  { key: "agent_studio", name: "Agent Studio" },
  { key: "second_brain", name: "Second Brain" },
  { key: "telephony", name: "Telephony" },
  { key: "call_history", name: "Call History" },
  { key: "contacts", name: "Contacts" },
  { key: "outbound_campaigns", name: "Outbound Campaigns" },
  { key: "campaign_results", name: "Campaign Results" },
  { key: "campaign_management", name: "Campaign Management" },
  { key: "simulation", name: "Simulation" },
  { key: "evaluations", name: "Evaluations" },
  { key: "integrations", name: "Integrations" },
  { key: "developers", name: "Developers" },
  { key: "usage", name: "Usage" },
  { key: "customer_support", name: "Customer Support" },
  { key: "settings", name: "Settings" },
  { key: "audit_logs", name: "Audit Logs" },
];

const status = (s: TenantDbStatus): "onboarding" | "active" | "suspended" => s;

/** Everything the page reads for one client, in the shape the Super Admin API returns it. */
export function demoDetail(tenant: Pick<Tenant, "id" | "status">): ClientDetail {
  const r = seeded(`detail-${tenant.id}`);
  const id = tenant.id;
  const st = status(tenant.status);
  // A client that has not started has little set up; the rest get a full picture.
  const small = tenant.status === "onboarding";

  const maxAgents = small ? 5 : r.pick([10, 15, 25, 25, 50, 100]);
  const maxVersions = r.pick([3, 5, 10, 10]);
  const rule = (min: number, max: number, def: number, presets: number[]) => ({ min, max, default: def, presets });

  const providers = [
    { provider_id: "p-openai", provider_code: "openai", provider_name: "OpenAI", models: ["GPT-4o", "GPT-4o mini", "GPT-4.1"], base: 12_500_000 },
    { provider_id: "p-gemini", provider_code: "google", provider_name: "Google Gemini", models: ["Gemini 2.5 Flash", "Gemini 2.5 Pro"], base: 6_000_000 },
    { provider_id: "p-claude", provider_code: "anthropic", provider_name: "Anthropic Claude", models: ["Claude Sonnet", "Claude Haiku"], base: 4_000_000 },
  ];
  const llmCount = small ? 1 : r.int(1, 3);
  const scale = small ? 0.2 : 0.4 + r.next() * 1.4;
  const llmProviders = providers.slice(0, llmCount).map((p) => {
    const limit = Math.round((p.base * scale) / 50_000) * 50_000;
    return {
      provider_id: p.provider_id,
      provider_code: p.provider_code,
      provider_name: p.provider_name,
      models: p.models.slice(0, r.int(1, p.models.length)).map((m) => ({ model_id: `${p.provider_code}-${slug(m)}`, display_name: m })),
      token_limit: limit,
      account_limit: p.base * 20,
      given_total: limit * 6,
      left: p.base * 20 - limit * 6,
    };
  });

  // Every client except one still onboarding holds every speech provider there is; a client still onboarding holds only the first.
  const speech = (kind: "tts" | "stt") => {
    const list =
      kind === "tts"
        ? [
            { id: "tts-eleven", name: "ElevenLabs", unit: "credits", base: 250_000 },
            { id: "tts-azure", name: "Azure Speech", unit: "credits", base: 150_000 },
            { id: "tts-google", name: "Google TTS", unit: "credits", base: 180_000 },
            { id: "tts-cartesia", name: "Cartesia", unit: "credits", base: 120_000 },
          ]
        : [
            { id: "stt-deepgram", name: "Deepgram", unit: "minutes", base: 1_500 },
            { id: "stt-google", name: "Google STT", unit: "minutes", base: 900 },
            { id: "stt-azure", name: "Azure Speech", unit: "minutes", base: 1_100 },
            { id: "stt-assembly", name: "AssemblyAI", unit: "minutes", base: 800 },
          ];
    return list.map((p, i) => {
      const on = i === 0 || !small;
      const value = Math.round((p.base * (0.5 + r.next() * 1.5)) / 10) * 10;
      return {
        provider_id: p.id,
        provider_name: p.name,
        enabled: on,
        provider_is_active: true,
        provider_has_key: true,
        account_unit: p.unit,
        account_value: String(p.base * 40),
        balance_unit: p.unit,
        balance_value: `${on ? value : 0}.0000`,
        given_total: String(value * 6),
        left: String(p.base * 40 - value * 6),
        models: [],
      };
    });
  };

  // Each module is on with a chance of about 65 percent; a small client has only a few. A few enabled modules are view only, and some of those hold capped items.
  const pages = MODULES.map((m, i) => {
    const enabled = small ? i < 3 : i === 0 || r.next() < 0.65;
    const level = enabled && r.next() < 0.22 ? ("view" as const) : ("edit" as const);
    const capped = enabled && level === "edit" && r.next() < 0.15 ? 1 : 0;
    return {
      key: m.key,
      name: m.name,
      enabled,
      level,
      items: Array.from({ length: capped + 1 }, (_, n) => ({
        key: `${m.key}.item.${n}`,
        name: `${m.name} item ${n + 1}`,
        kind: "sub_page" as const,
        parent: m.key,
        level: n < capped ? ("view" as const) : ("edit" as const),
        effective: n < capped ? ("view" as const) : level,
      })),
    };
  });

  const carriers = [
    { provider_id: "c-vobiz", provider_key: "vobiz", provider_name: "Vobiz", pool: 200 },
    { provider_id: "c-twilio", provider_key: "twilio", provider_name: "Twilio", pool: 100 },
    { provider_id: "c-exotel", provider_key: "exotel", provider_name: "Exotel", pool: 80 },
  ].map((c, i) => {
    const uses = !small && (i === 0 || r.next() > 0.5);
    const allowed = uses ? r.pick([5, 10, 20, 30, 50]) : 0;
    const count = uses ? r.int(1, 4) : 0;
    return {
      provider_id: c.provider_id,
      provider_key: c.provider_key,
      provider_name: c.provider_name,
      is_active: !(uses && r.next() < 0.08),
      pool: c.pool,
      allowed,
      given_to_others: Math.max(0, c.pool - allowed - 20),
      max_allowed: c.pool,
      numbers: Array.from({ length: count }, (_, n) => ({
        id: `${id}-${c.provider_key}-${n}`,
        number: `+91 9${r.int(10, 99)}${r.int(10, 99)} ${r.int(10000, 99999)}`,
        label: null,
        enabled: r.next() > 0.2,
      })),
    };
  });

  return {
    agentConfig: {
      ok: true,
      data: {
        tenant_id: id,
        tenant_status: st,
        configured: true,
        max_agents: maxAgents,
        max_versions_per_agent: maxVersions,
        limits: { agents: rule(1, 500, 10, [10, 25, 50, 100]), versions: rule(1, 20, 5, [3, 5, 10]) },
      },
    },
    llm: { ok: true, data: { tenant_id: id, tenant_status: st, providers: llmProviders } },
    tts: { ok: true, data: speech("tts") },
    stt: { ok: true, data: speech("stt") },
    modules: { ok: true, data: { tenant_id: id, tenant_status: tenant.status, has_admin: tenant.status !== "onboarding", pages } },
    telephony: { ok: true, data: { tenant_id: id, tenant_status: tenant.status, carriers } },
  };
}

const TITLES = [
  "Call recording not saved",
  "Agent voice sounds slow",
  "Cannot add a contact list",
  "Campaign stopped at 80 percent",
  "Need a new phone number",
  "Transcript is missing words",
  "Dashboard totals look wrong",
  "Reset my admin access",
  "Webhook returns an error",
  "Request to raise the call limit",
];
const CATEGORIES = ["bug", "agent-quality", "billing", "telephony", "access", "feature-request"];
const PRIORITIES: TicketPriority[] = ["urgent", "high", "medium", "medium", "low", "low"];

/** Tickets for every given client: about half resolved, the rest open, in progress or waiting on the client, spread over the last six months. */
export function demoTickets(tenants: readonly Pick<Tenant, "id" | "name" | "status">[], now: Date = new Date()): TicketRow[] {
  const rows: TicketRow[] = [];
  let n = 0;
  for (const tenant of tenants) {
    const r = seeded(`tickets-${tenant.id}`);
    const count = tenant.status === "onboarding" ? r.int(0, 1) : r.int(1, 9);
    for (let i = 0; i < count; i += 1) {
      n += 1;
      const roll = r.next();
      const state: TicketStatus = roll < 0.3 ? "resolved" : roll < 0.5 ? "closed" : roll < 0.7 ? "open" : roll < 0.87 ? "in-progress" : "waiting-on-client";
      const daysAgo = r.int(0, 170);
      rows.push({
        ticket_id: `HH-${String(1000 + n).padStart(4, "0")}`,
        tenant_id: tenant.id,
        tenant_name: tenant.name,
        tenant_status: tenant.status,
        title: r.pick(TITLES),
        status: state,
        priority: r.pick(PRIORITIES),
        category: r.pick(CATEGORIES),
        date_created: new Date(now.getTime() - daysAgo * 86_400_000).toISOString(),
        attachment_count: r.int(0, 2),
        message_count: r.int(1, 8),
      });
    }
  }
  return rows;
}

/** The figures the Super Admin API does not hold yet (agent counts, credits used and left), made up for the walkthrough. */
export function demoFigures(tenant: Pick<Tenant, "id" | "status">, detail: ClientDetail | "loading"): DemoFigures {
  const r = seeded(`figures-${tenant.id}`);
  const max = detail !== "loading" && detail.agentConfig.ok ? detail.agentConfig.data.max_agents : 10;
  const total = tenant.status === "onboarding" ? r.int(0, 2) : Math.max(1, Math.round(max * (0.25 + r.next() * 0.6)));
  const active = Math.round(total * (0.55 + r.next() * 0.4));
  const inbound = Math.round(total * (0.3 + r.next() * 0.5));
  const allocated =
    detail !== "loading" && detail.llm.ok ? detail.llm.data.providers.reduce((sum, p) => sum + p.token_limit, 0) : 0;
  const used = Math.round(allocated * (tenant.status === "onboarding" ? 0.02 : 0.15 + r.next() * 0.6));
  const versions = detail !== "loading" && detail.agentConfig.ok ? detail.agentConfig.data.max_versions_per_agent : 5;
  return {
    agents: { active, inactive: total - active, total, inbound, outbound: total - inbound },
    credits: { used, remaining: Math.max(0, allocated - used) },
    trends: {
      agents: (() => {
        const t = trend(r, max);
        return { series: t.series, percent: Math.round(((max - t.prev) / t.prev) * 100) };
      })(),
      versions: (() => {
        const t = trend(r, versions);
        return { series: t.series, added: versions - t.prev };
      })(),
    },
  };
}

/** Six readings that climb to `end`, and the reading of the month before. */
function trend(r: ReturnType<typeof seeded>, end: number) {
  const prev = Math.max(1, Math.min(end - 1, Math.round(end / (1.04 + r.next() * 0.2))));
  const series = [0, 1, 2, 3].map((i) => Math.max(1, Math.round(prev * (0.6 + (0.4 * i) / 3) + (r.next() - 0.5) * prev * 0.08)));
  series.push(prev, end);
  return { series, prev };
}
