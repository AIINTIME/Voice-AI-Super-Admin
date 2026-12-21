// Founder > Client Portfolio: the rules that make its numbers, and its wiring. Run with: npm test
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { test } = require("node:test");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

// The model file imports only types, so it compiles and runs on its own.
function loadModel() {
  const { outputText } = ts.transpileModule(read("app/components/founder/client-portfolio-model.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const module_ = { exports: {} };
  new Function("module", "exports", outputText)(module_, module_.exports);
  return module_.exports;
}
const m = loadModel();

// Any other file that imports only types (the demo data file) loads the same way.
function load(rel) {
  const { outputText } = ts.transpileModule(read(rel), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
  const module_ = { exports: {} };
  new Function("module", "exports", outputText)(module_, module_.exports);
  return module_.exports;
}

test("ticket stats: raised is always active + pending + resolved, and an unknown status counts as active", () => {
  const rows = ["open", "in-progress", "waiting-on-client", "resolved", "closed", "escalated"].map((status) => ({ status }));
  const s = m.ticketStats(rows);
  assert.deepStrictEqual({ ...s }, { raised: 6, resolved: 2, active: 3, pending: 1 });
  assert.strictEqual(s.raised, s.active + s.pending + s.resolved);
  assert.deepStrictEqual({ ...m.ticketStats([]) }, { raised: 0, resolved: 0, active: 0, pending: 0 });
});

test("tickets are grouped by tenant and a tenant with none reads as zero", () => {
  const rows = [{ tenant_id: "a", status: "open" }, { tenant_id: "b", status: "closed" }, { tenant_id: "a", status: "resolved" }];
  const g = m.groupByTenant(rows);
  assert.strictEqual(g.get("a").length, 2);
  assert.strictEqual(g.get("b").length, 1);
  assert.strictEqual(m.ticketStats(g.get("c") ?? []).raised, 0);
});

test("module usage counts enabled modules by level and the items capped at View", () => {
  const pages = [
    { key: "agent_studio", name: "Agent Studio", enabled: true, level: "edit", items: [{ effective: "view" }, { effective: "edit" }, { effective: "view" }] },
    { key: "contacts", name: "Contacts", enabled: true, level: "view", items: [] },
    { key: "campaigns", name: "Campaigns", enabled: false, level: "edit" },
  ];
  const u = m.moduleUsage(pages);
  assert.strictEqual(u.total, 3);
  assert.strictEqual(u.enabled, 2);
  assert.strictEqual(u.editable, 1);
  assert.strictEqual(u.viewOnly, 1);
  assert.deepStrictEqual(u.used.map((x) => [x.key, x.capped]), [["agent_studio", 2], ["contacts", 0]]);
  assert.strictEqual(m.moduleUsage([]).enabled, 0);
});

test("a carrier counts as used when the tenant holds calls or numbers on it", () => {
  const num = (enabled) => ({ id: "n", number: "+91", label: null, enabled });
  const use = m.carriersInUse([
    { provider_id: "1", provider_name: "Vobiz", is_active: true, allowed: 10, numbers: [num(true), num(false)] },
    { provider_id: "2", provider_name: "Twilio", is_active: false, allowed: 0, numbers: [num(true)] },
    { provider_id: "3", provider_name: "Unused", is_active: true, allowed: 0, numbers: [] },
  ]);
  assert.deepStrictEqual(use.map((c) => c.name), ["Vobiz", "Twilio"]);
  assert.deepStrictEqual({ ...use[0] }, { providerId: "1", name: "Vobiz", allowed: 10, numbers: 2, numbersOn: 1, carrierOff: false });
  assert.strictEqual(use[1].carrierOff, true);
});

test("credits: LLM totals add up, and only providers switched on show for TTS and STT", () => {
  const llm = m.llmCredits([{ provider_name: "OpenAI", token_limit: 1000, models: [1, 2] }, { provider_name: "Google", token_limit: 500, models: [1] }]);
  assert.strictEqual(llm.totalTokens, 1500);
  assert.strictEqual(llm.rows[0].models, 2);
  const speech = m.speechCredits([
    { provider_name: "A", enabled: true, balance_value: "1500.0000", balance_unit: "minutes" },
    { provider_name: "B", enabled: false, balance_value: "9", balance_unit: "minutes" },
  ]);
  assert.deepStrictEqual(speech.map((s) => s.name), ["A"]);
  assert.strictEqual(m.formatAmount("1500.0000"), "1,500");
  assert.strictEqual(m.formatAmount("12345678.5"), "1,23,45,678.5");
  assert.strictEqual(m.formatAmount("n/a"), "n/a");
});

test("compact Indian numbers", () => {
  assert.strictEqual(m.formatCompactIn(99999), "99,999");
  assert.strictEqual(m.formatCompactIn(1250000), "12.5 L");
  assert.strictEqual(m.formatCompactIn(24000000), "2.4 Cr");
  assert.strictEqual(m.formatCount(1234567), "12,34,567");
});

test("clients are counted by status", () => {
  const tenants = [{ status: "active" }, { status: "active" }, { status: "onboarding" }, { status: "suspended" }];
  assert.deepStrictEqual({ ...m.countByStatus(tenants) }, { active: 2, onboarding: 1, suspended: 1 });
});

test("tickets per month: six months, oldest first, the current month last", () => {
  const now = new Date(2026, 11, 21); // 21 Dec 2026
  const rows = [new Date(2026, 11, 2), new Date(2026, 11, 20), new Date(2026, 9, 15), new Date(2026, 6, 1), new Date(2026, 5, 30), new Date(2027, 0, 5)].map((d) => ({ date_created: d.toISOString() }));
  const months = m.monthlyTicketCounts(rows, now);
  assert.deepStrictEqual(months.map((x) => x.label), ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
  // June 2026 is out of range, January 2027 is in the future, so neither counts.
  assert.deepStrictEqual(months.map((x) => x.count), [1, 0, 0, 1, 0, 2]);
  assert.deepStrictEqual(m.monthlyTicketCounts([{ date_created: "not a date" }], now).map((x) => x.count), [0, 0, 0, 0, 0, 0]);
});

test("trend line: the tallest month touches the top, zeros are flat, and the fill closes under the line", () => {
  const spark = m.sparkGeometry([0, 2, 4], 300, 100, 10, 10);
  assert.deepStrictEqual(spark.points.map((p) => [p.x, p.y]), [[10, 90], [150, 50], [290, 10]]);
  assert.match(spark.line, /^M 10 90 C /);
  assert.match(spark.area, /L 290 100 L 10 100 Z$/);
  const flat = m.sparkGeometry([0, 0, 0], 300, 100, 10, 10);
  assert.ok(flat.points.every((p) => p.y === 90));
  assert.deepStrictEqual({ ...m.sparkGeometry([], 300, 100) }, { line: "", area: "", points: [] });
});

test("latest tickets: newest first, at most five, unreadable dates last", () => {
  const rows = [
    { ticket_id: "HH-1", title: "a", status: "open", date_created: "2026-12-01T00:00:00Z" },
    { ticket_id: "HH-2", title: "b", status: "resolved", date_created: "2026-12-20T00:00:00Z" },
    { ticket_id: "HH-3", title: "c", status: "closed", date_created: "bad" },
    { ticket_id: "HH-4", title: "d", status: "open", date_created: "2026-11-01T00:00:00Z" },
    { ticket_id: "HH-5", title: "e", status: "open", date_created: "2026-12-10T00:00:00Z" },
    { ticket_id: "HH-6", title: "f", status: "open", date_created: "2026-10-01T00:00:00Z" },
  ];
  assert.deepStrictEqual(m.recentTickets(rows).map((r) => r.id), ["HH-2", "HH-5", "HH-1", "HH-4", "HH-6"]);
  assert.deepStrictEqual(m.recentTickets(rows, 2).map((r) => r.title), ["b", "e"]);
  assert.deepStrictEqual(m.recentTickets([]), []);
  assert.strictEqual(m.recentTickets(rows, 6)[5].id, "HH-3");
});

test("telephony totals add up over carriers", () => {
  const carriers = [{ allowed: 20, numbers: [1, 2] }, { allowed: 5, numbers: [] }, { allowed: 0, numbers: [3] }];
  assert.strictEqual(m.concurrentCallsTotal(carriers), 25);
  assert.strictEqual(m.phoneNumbersTotal(carriers), 3);
});

test("a client is chosen in the header with the shared tenant picker, and only that client's sections show", () => {
  const page = read("app/pages/founder-client-portfolio.tsx");
  assert.match(page, /import \{ TenantSwitcher, tenantItems/);
  assert.match(page, /center=\{<TenantSwitcher /);
  assert.ok(page.includes("<ClientDashboard"));
  const sections = read("app/components/founder/client-portfolio-sections.tsx");
  // Four sections, in this order: Agent (with Credit and Usage, TTS and STT inside it), Module Usage, Telephone Provider, Support.
  const order = ["<AgentSection", "<ModulesSection", "<TelephonySection", "<SupportSection"].map((c) => sections.lastIndexOf(c));
  assert.ok(order.every((i) => i > 0) && order.every((v, i) => i === 0 || v > order[i - 1]), "sections are in order");
  for (const c of ["<CreditBlock", "<TtsBlock", "<SttBlock"]) assert.ok(sections.includes(c), c);
  for (const gone of ["FeedbackSection", "<CreditSection", "<TtsSection", "<SttSection"]) assert.ok(!sections.includes(gone), gone);
  assert.match(page, /sa-scroll/);
  // No totals across all clients, no search box or status buttons, no tabs.
  for (const label of ["Active Clients", "Tickets Raised", "Tickets Resolved"]) assert.ok(!page.includes(`"${label}"`), label);
  assert.doesNotMatch(page, /filterClients|Segmented|type="search"|<Tabs|<Hero|<Summary/);
});

test("the page is wired in: route, rewrite, router view and a Founder sidebar link", () => {
  assert.match(read("app/common/lib/routes.ts"), /FOUNDER_CLIENT_PORTFOLIO_PATH = "\/super-admin\/founder\/client-portfolio"/);
  assert.match(read("next.config.ts"), /source: "\/super-admin\/founder\/client-portfolio", destination: "\/common\?view=founder-client-portfolio"/);
  assert.match(read("app/common/page-router.tsx"), /"founder-client-portfolio": \{ component: FounderClientPortfolioPage/);
  const sidebar = read("app/components/super-admin-sidebar.tsx");
  const founder = sidebar.indexOf("sidebar.section.founder");
  const link = sidebar.indexOf("FOUNDER_CLIENT_PORTFOLIO_PATH, icon: Briefcase");
  const next = sidebar.indexOf("sidebar.section.permissionsAndAccessability");
  assert.ok(founder > 0 && link > founder && link < next, "the link sits in the Founder section");
});

test("the page uses real data only: no sample data, and the Super Admin API for every call", () => {
  const files = ["app/pages/founder-client-portfolio.tsx", "app/components/founder/client-portfolio-card.tsx", "app/components/founder/client-portfolio-sections.tsx", "app/components/founder/client-portfolio-api.ts", "app/components/founder/client-portfolio-model.ts"];
  // Sample data is used only by the page, behind the Demo data switch; the loaders, the model and the sections never import it.
  for (const f of files.filter((x) => !x.endsWith("founder-client-portfolio.tsx"))) assert.doesNotMatch(read(f), /mockup-data/, `${f} must not import sample data`);
  const pageSrc = read("app/pages/founder-client-portfolio.tsx");
  assert.match(pageSrc, /CLIENT_PORTFOLIO_DEMO as demo/, "the page reads one demo flag");
  assert.match(read("app/mockup-data/client-portfolio-demo.ts"), /export const CLIENT_PORTFOLIO_DEMO = (true|false);/);
  assert.ok((pageSrc.match(/from "@\/app\/mockup-data\//g) ?? []).length === 1 && pageSrc.includes("@/app/mockup-data/client-portfolio-demo"), "the page imports only the Client Portfolio demo file");
  const api = read("app/components/founder/client-portfolio-api.ts");
  for (const fn of ["getTenantAgentConfig", "getTenantLlmLimits", "listTenantTtsProviders", "listTenantSttProviders", "getModules", "getTenantTelephony"]) assert.ok(api.includes(fn), fn);
  const page = read("app/pages/founder-client-portfolio.tsx");
  assert.ok(page.includes("listTenants()") && page.includes("listTickets()"));
  // Nothing on the page writes: no PUT, PATCH, POST or DELETE.
  for (const f of files) assert.doesNotMatch(read(f), /method:\s*["'](PUT|PATCH|POST|DELETE)/, f);
});

test("the page has loading, empty, error and not-available states", () => {
  const page = read("app/pages/founder-client-portfolio.tsx");
  for (const s of ["Loading clients", "There are no clients yet", "Try again"]) assert.ok(page.includes(s), s);
  const all = ["app/components/founder/client-portfolio-card.tsx", "app/components/founder/client-portfolio-sections.tsx"].map((f) => read(f)).join("\n") + page;
  for (const s of ["role=\"alert\"", "aria-busy", "aria-expanded", "not available"]) assert.ok(all.includes(s), s);
});

test("the old sample data page is gone from the Client Portfolio route", () => {
  const page = read("app/pages/founder-client-portfolio.tsx");
  assert.doesNotMatch(page, /CLIENT_TENANTS|REVENUE_DAILY|PlanConsumption|TenantPicker/);
});

test("the backend gained no route for this page", () => {
  const router = fs.readFileSync(path.join(root, "..", "backend", "app", "api", "router.py"), "utf8");
  assert.doesNotMatch(router, /founder|portfolio/i);
});

test("demo data: every tenant gets a full, steady set of sample figures, and the sample file stays out of the live code", () => {
  const demo = load("app/mockup-data/client-portfolio-demo.ts");
  assert.strictEqual(demo.DEMO_TENANTS.length, 15);
  assert.strictEqual(demo.DEMO_TENANTS.filter((x) => x.status === "active").length, 13);
  assert.strictEqual(new Set(demo.DEMO_TENANTS.map((x) => x.id)).size, 15);
  // Any tenant, even one the file has never seen, gets all six parts, and the same tenant always gets the same numbers.
  for (const tenant of [...demo.DEMO_TENANTS, { id: "11111111-2222-3333-4444-555555555555", status: "active" }, { id: "x", status: "onboarding" }]) {
    const d = demo.demoDetail(tenant);
    for (const part of ["agentConfig", "llm", "tts", "stt", "modules", "telephony"]) assert.strictEqual(d[part].ok, true, `${tenant.id} ${part}`);
    assert.deepStrictEqual(demo.demoDetail(tenant), d);
    assert.strictEqual(d.modules.data.pages.length, 17);
    const f = demo.demoFigures(tenant, d);
    assert.strictEqual(f.agents.active + f.agents.inactive, f.agents.total);
    assert.strictEqual(f.agents.inbound + f.agents.outbound, f.agents.total);
    assert.ok(f.agents.total <= d.agentConfig.data.max_agents + 0 || tenant.status === "onboarding");
    const allocated = d.llm.data.providers.reduce((s, p) => s + p.token_limit, 0);
    assert.strictEqual(f.credits.used + f.credits.remaining, allocated);
  }
  // Tickets: every client is covered, and each status is one the page understands.
  const rows = demo.demoTickets(demo.DEMO_TENANTS, new Date(2026, 11, 21));
  assert.ok(rows.length > 20);
  const known = ["open", "in-progress", "waiting-on-client", "resolved", "closed"];
  assert.ok(rows.every((r) => known.includes(r.status)));
  assert.strictEqual(new Set(rows.map((r) => r.ticket_id)).size, rows.length);
  assert.deepStrictEqual(demo.demoTickets(demo.DEMO_TENANTS, new Date(2026, 11, 21)), rows);
  // The live files never import the sample file.
  for (const f of ["client-portfolio-api.ts", "client-portfolio-model.ts", "client-portfolio-sections.tsx", "client-portfolio-card.tsx"]) assert.doesNotMatch(read(`app/components/founder/${f}`), /mockup-data\/client-portfolio-demo/, f);
});
