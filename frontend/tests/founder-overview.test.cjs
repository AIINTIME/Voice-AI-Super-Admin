// Founder > Founder Overview: the rules that make its numbers and its attention list, and its wiring. Run with: npm test
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { test } = require("node:test");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

/** Loads a TypeScript file under Node. `@/app/...` imports are resolved to other loaded files, so the model can reuse the Client Portfolio rules. */
const cache = new Map();
function load(rel) {
  if (cache.has(rel)) return cache.get(rel);
  const { outputText } = ts.transpileModule(read(rel), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
  const module_ = { exports: {} };
  const req = (id) => {
    if (id.startsWith("@/")) return load(`${id.slice(2)}.ts`);
    throw new Error(`unexpected import ${id}`);
  };
  new Function("module", "exports", "require", outputText)(module_, module_.exports, req);
  cache.set(rel, module_.exports);
  return module_.exports;
}
const m = load("app/components/founder/overview-model.ts");

const NOW = new Date("2026-12-22T10:00:00Z");
const daysBefore = (n) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

test("days since: whole days, never negative, null for a missing or bad date", () => {
  assert.strictEqual(m.daysSince(daysBefore(3), NOW), 3);
  assert.strictEqual(m.daysSince(new Date(NOW.getTime() + 5 * 86_400_000).toISOString(), NOW), 0);
  assert.strictEqual(m.daysSince(null, NOW), null);
  assert.strictEqual(m.daysSince("not a date", NOW), null);
});

test("decimals arrive as text or numbers; anything else is null", () => {
  assert.strictEqual(m.toNumber("5000.00"), 5000);
  assert.strictEqual(m.toNumber(12.5), 12.5);
  assert.strictEqual(m.toNumber(null), null);
  assert.strictEqual(m.toNumber(""), null);
  assert.strictEqual(m.toNumber("abc"), null);
  assert.strictEqual(m.pct(1, 3), 33);
  assert.strictEqual(m.pct(5, 0), 0);
});

const tenant = (id, status, createdDaysAgo, hasPassword = true) => ({ id, name: `T-${id}`, status, has_password: hasPassword, created_at: createdDaysAgo === null ? null : daysBefore(createdDaysAgo) });

test("tenant summary: status counts, sign-ups in two 30 day windows, waiting and no-login counts", () => {
  const s = m.summarizeTenants(
    [tenant("a", "active", 5), tenant("b", "active", 45, false), tenant("c", "onboarding", 10), tenant("d", "onboarding", 1), tenant("e", "suspended", 200), tenant("f", "active", null)],
    NOW
  );
  assert.deepStrictEqual({ total: s.total, active: s.active, onboarding: s.onboarding, suspended: s.suspended }, { total: 6, active: 3, onboarding: 2, suspended: 1 });
  assert.strictEqual(s.total, s.active + s.onboarding + s.suspended);
  assert.strictEqual(s.activePct, 50);
  assert.strictEqual(s.signups30, 3); // a, c, d. f has no date, so it is in neither window.
  assert.strictEqual(s.signupsPrev30, 1); // b
  assert.strictEqual(s.accessNotSet, 1); // only the active tenant b
  assert.strictEqual(s.oldestVerificationDays, 10);
  assert.strictEqual(s.verificationDelayed, 1); // c waited 10 days, d one day
  assert.deepStrictEqual(s.newest.map((x) => x.id), ["d", "a", "c", "b", "e"]);
  assert.strictEqual(s.monthly.length, 6);
});

test("tenant summary: an empty list is all zeros, not an error", () => {
  const s = m.summarizeTenants([], NOW);
  assert.deepStrictEqual({ total: s.total, activePct: s.activePct, oldest: s.oldestVerificationDays, newest: s.newest.length }, { total: 0, activePct: 0, oldest: null, newest: 0 });
});

const ticket = (id, tenantId, status, priority, daysAgo) => ({ ticket_id: id, tenant_id: tenantId, tenant_name: `T-${tenantId}`, title: `Title ${id}`, status, priority, date_created: daysBefore(daysAgo) });

test("ticket summary: open is everything not resolved or closed, and an unknown status counts as open", () => {
  const rows = [
    ticket("1", "a", "open", "urgent", 1),
    ticket("2", "a", "in-progress", "high", 10),
    ticket("3", "b", "waiting-on-client", "low", 3),
    ticket("4", "b", "resolved", "urgent", 20),
    ticket("5", "c", "closed", "medium", 30),
    ticket("6", "c", "escalated", "medium", 2),
  ];
  const s = m.summarizeTickets(rows, NOW);
  assert.strictEqual(s.stats.raised, 6);
  assert.strictEqual(s.open, 4);
  assert.strictEqual(s.open, s.stats.raised - s.stats.resolved);
  assert.deepStrictEqual({ ...s.openByPriority }, { urgent: 1, high: 1, medium: 1, low: 1 }); // the resolved urgent ticket is not counted
  assert.strictEqual(s.stale, 1); // only ticket 2 is older than 7 days
  assert.strictEqual(s.oldestOpenDays, 10);
  assert.strictEqual(s.capped, false);
});

test("ticket summary: the first-to-handle list goes by priority, then oldest; the top clients by open tickets", () => {
  const rows = [
    ticket("1", "a", "open", "low", 30),
    ticket("2", "a", "open", "urgent", 1),
    ticket("3", "b", "open", "high", 9),
    ticket("4", "b", "open", "high", 2),
    ticket("5", "b", "open", "medium", 1),
    ticket("6", "c", "closed", "urgent", 5),
  ];
  const s = m.summarizeTickets(rows, NOW);
  assert.deepStrictEqual(s.urgentList.map((x) => x.ticket_id), ["2", "3", "4", "5"]);
  assert.deepStrictEqual(s.topOpen.map((x) => [x.id, x.open, x.raised]), [["b", 3, 3], ["a", 2, 2]]); // c has none open, so it is left out
});

test("ticket summary: a list at the server limit says it may be cut", () => {
  const rows = Array.from({ length: m.TICKET_LIST_LIMIT }, (_, i) => ticket(String(i), "a", "open", "low", 1));
  assert.strictEqual(m.summarizeTickets(rows, NOW).capped, true);
  assert.strictEqual(m.summarizeTickets(rows.slice(1), NOW).capped, false);
});

test("provider summary: ready needs a key that was not rejected and credit that is not exhausted; only switched on providers count", () => {
  const s = m.summarizeProviders([
    { display_name: "A", is_active: true, has_credential: true, key_status: "valid", credit_available_status: "available" },
    { display_name: "B", is_active: true, has_credential: false },
    { display_name: "C", is_active: true, has_credential: true, key_status: "rejected" },
    { display_name: "D", is_active: true, has_credential: true, key_status: "valid", credit_available_status: "exhausted" },
    { display_name: "E", is_active: false, has_credential: false },
  ]);
  assert.deepStrictEqual({ total: s.total, active: s.active, ready: s.ready }, { total: 5, active: 4, ready: 1 });
  assert.deepStrictEqual(s.activeNoKey, ["B"]);
  assert.deepStrictEqual(s.keyRejected, ["C"]);
  assert.deepStrictEqual(s.creditExhausted, ["D"]);
});

test("speech pools: shares come from decimal text, inactive providers are skipped, a missing account is listed, the share stops at 100", () => {
  const s = m.summarizePool([
    { provider_name: "P1", provider_is_active: true, account_unit: "minutes", account_value: "1000.00", given_total: "950.50" },
    { provider_name: "P2", provider_is_active: true, account_unit: "credits", account_value: "200.00", given_total: "50.00" },
    { provider_name: "P3", provider_is_active: true, account_unit: null, account_value: null, given_total: "10.00" },
    { provider_name: "P4", provider_is_active: false, account_unit: "minutes", account_value: "500.00", given_total: "500.00" },
    { provider_name: "P5", provider_is_active: true, account_unit: "minutes", account_value: "100.00", given_total: "130.00" },
  ]);
  assert.deepStrictEqual(s.rows.map((r) => [r.name, r.givenPct]), [["P5", 100], ["P1", 95], ["P2", 25]]);
  assert.deepStrictEqual(s.noAccount, ["P3"]);
  assert.deepStrictEqual(s.nearlyFull.map((r) => r.name), ["P5", "P1"]);
});

test("telephony summary: capacity counts only switched on carriers that have every required field", () => {
  const s = m.summarizeTelephony([
    { display_name: "Twilio", is_active: true, concurrent_calls: 10, missing_fields: [] },
    { display_name: "Vobiz", is_active: true, concurrent_calls: 5, missing_fields: ["auth_token"] },
    { display_name: "Telnyx", is_active: false, concurrent_calls: 20, missing_fields: [] },
  ]);
  assert.deepStrictEqual({ total: s.total, active: s.active, ready: s.ready, capacity: s.capacity }, { total: 3, active: 2, ready: 1, capacity: 10 });
  assert.deepStrictEqual(s.incomplete, ["Vobiz"]);
});

test("number summary: deleted numbers are left out, fees add up per currency, a number with no fee adds nothing", () => {
  const n = (tenant_id, enabled, label, fee, currency, deleted_at = null) => ({ tenant_id, enabled, deleted_at, provider_label: label, purchase_monthly_fee: fee, purchase_currency: currency });
  const s = m.summarizeNumbers([
    n("a", true, "Twilio", "1.50", "USD"),
    n("a", true, "Twilio", 1.5, "USD"),
    n("b", true, null, null, null),
    n("b", false, "Vobiz", "100.00", "INR"),
    n("c", true, "Vobiz", "100.00", "INR", "2026-12-01T00:00:00Z"),
  ]);
  assert.deepStrictEqual({ total: s.total, enabled: s.enabled, disabled: s.disabled, tenants: s.tenants }, { total: 4, enabled: 3, disabled: 1, tenants: 2 });
  assert.deepStrictEqual(s.byCarrier, [{ label: "Twilio", count: 2 }, { label: null, count: 1 }]);
  assert.deepStrictEqual(s.monthlyFees, [{ currency: "USD", amount: 3 }]); // the disabled and the deleted INR numbers are not counted
});

const calm = () => ({
  tenants: m.summarizeTenants([tenant("a", "active", 5)], NOW),
  tickets: m.summarizeTickets([ticket("1", "a", "resolved", "low", 1)], NOW),
  ai: { LLM: m.summarizeProviders([{ display_name: "L", is_active: true, has_credential: true, key_status: "valid", credit_available_status: "available" }]), STT: null, TTS: null },
  pools: { STT: null, TTS: null },
  telephony: m.summarizeTelephony([{ display_name: "Twilio", is_active: true, concurrent_calls: 3, missing_fields: [] }]),
  audit: { failures: 0, refused: 0 },
  chain: null,
});

test("attention: a calm platform has an empty list", () => {
  assert.deepStrictEqual(m.buildAttention(calm()), []);
});

test("attention: a source that has not loaded adds nothing and does not throw", () => {
  const out = m.buildAttention({ tenants: null, tickets: null, ai: { LLM: null, STT: null, TTS: null }, pools: { STT: null, TTS: null }, telephony: null, audit: { failures: null, refused: null }, chain: null });
  assert.deepStrictEqual(out, []);
});

test("attention: every rule fires, and the list is most serious first with ties kept in area order", () => {
  const input = calm();
  input.tenants = m.summarizeTenants([tenant("a", "active", 5, false), tenant("b", "onboarding", 9)], NOW);
  input.tickets = m.summarizeTickets([ticket("1", "a", "open", "urgent", 20), ticket("2", "a", "open", "high", 1)], NOW);
  input.ai.LLM = m.summarizeProviders([{ display_name: "L", is_active: true, has_credential: false }]);
  input.pools.STT = m.summarizePool([{ provider_name: "P", provider_is_active: true, account_unit: "minutes", account_value: "100", given_total: "95" }]);
  input.telephony = m.summarizeTelephony([{ display_name: "Vobiz", is_active: true, concurrent_calls: 3, missing_fields: ["auth_token"] }]);
  input.audit = { failures: 2, refused: 1 };
  input.chain = { ok: false, first_bad_seq: 42 };
  const kinds = m.buildAttention(input).map((i) => `${i.severity}:${i.kind}`);
  assert.deepStrictEqual(kinds, [
    "high:urgentTickets",
    "high:highTickets",
    "high:providerNoKey",
    "high:carrierIncomplete",
    "high:chainBroken",
    "medium:staleTickets",
    "medium:verificationDelay",
    "medium:accessNotSet",
    "medium:poolNearlyFull",
    "medium:auditFailures",
    "low:auditRefused",
  ]);
});

test("immediateAttention keeps only critical and high priority items", () => {
  const input = calm();
  input.tenants = m.summarizeTenants([tenant("a", "active", 5, false), tenant("b", "onboarding", 9)], NOW);
  input.tickets = m.summarizeTickets([ticket("1", "a", "open", "urgent", 20), ticket("2", "a", "open", "high", 1)], NOW);
  input.audit = { failures: 2, refused: 1 };
  const kinds = m.immediateAttention(m.buildAttention(input)).map((i) => i.kind);
  assert.deepStrictEqual(kinds, ["urgentTickets", "highTickets"]);
  assert.deepStrictEqual(m.immediateAttention(m.buildAttention(calm())), []);
});

test("attention: a client on verification for under three days is low, three days or more is medium", () => {
  const input = calm();
  input.tenants = m.summarizeTenants([tenant("b", "onboarding", 1)], NOW);
  assert.strictEqual(m.buildAttention(input)[0].severity, "low");
  input.tenants = m.summarizeTenants([tenant("b", "onboarding", 3)], NOW);
  assert.strictEqual(m.buildAttention(input)[0].severity, "medium");
});

test("the audit window starts on the right UTC day", () => {
  assert.strictEqual(m.utcDayAgo(6, new Date("2026-12-22T01:00:00Z")), "2026-12-16");
  assert.strictEqual(m.utcDayAgo(0, new Date("2026-01-01T23:59:00Z")), "2026-01-01");
});


test("client funnel: every stage is a subset of the one before", () => {
  const s = m.summarizeTenants([tenant("a", "active", 5), tenant("b", "active", 5, false), tenant("c", "onboarding", 5), tenant("d", "suspended", 5)], NOW);
  assert.deepStrictEqual({ ...s.funnel }, { registered: 4, verified: 3, active: 2, withLogin: 1 });
  const { registered, verified, active, withLogin } = s.funnel;
  assert.ok(registered >= verified && verified >= active && active >= withLogin);
});

test("telephony carriers: switched on only, most calls first, not-ready ones flagged", () => {
  const s = m.summarizeTelephony([
    { display_name: "B", is_active: true, concurrent_calls: 5, missing_fields: ["x"] },
    { display_name: "A", is_active: true, concurrent_calls: 20, missing_fields: [] },
    { display_name: "C", is_active: false, concurrent_calls: 99, missing_fields: [] },
  ]);
  assert.deepStrictEqual(s.carriers, [{ name: "A", calls: 20, ready: true }, { name: "B", calls: 5, ready: false }]);
});

test("audit outcomes: done, failed and refused add up to the total, and an unknown count gives no split", () => {
  assert.deepStrictEqual({ ...m.auditOutcomes(140, 3, 2) }, { done: 135, failed: 3, refused: 2, total: 140 });
  assert.strictEqual(m.auditOutcomes(140, null, 2), null);
  assert.strictEqual(m.auditOutcomes(null, 1, 1), null);
  assert.strictEqual(m.auditOutcomes(0, 0, 0), null);
  const odd = m.auditOutcomes(5, 4, 4); // counts that disagree are held inside the total
  assert.strictEqual(odd.done + odd.failed + odd.refused, 5);
  assert.ok(odd.done >= 0);
});

// ---- wiring ---------------------------------------------------------------------------------------------------

test("the Overview only reads: no call in its loader writes, and no sample data other than the flagged sample alerts, and no Dashboard code, is imported", () => {
  const api = read("app/components/founder/overview-api.ts");
  assert.ok(!/method:\s*["'](POST|PUT|PATCH|DELETE)/i.test(api), "overview-api.ts must not write");
  for (const file of ["app/pages/founder-overview.tsx", "app/components/founder/overview-api.ts", "app/components/founder/overview-model.ts", "app/components/founder/overview-sections.tsx", "app/components/founder/overview-ui.tsx", "app/components/founder/overview-charts.tsx", "app/components/founder/use-founder-overview.ts"]) {
    const src = read(file);
    // The page may import the one flagged sample-alert file. No other sample data may reach the Overview.
    const withoutAllowed = src.replace('@/app/mockup-data/founder-overview-attention', "");
    assert.ok(!/mockup-data/.test(withoutAllowed), `${file} must not import other sample data`);
    assert.ok(!/pages\/dashboard/.test(src), `${file} must not import the Dashboard page`);
  }
  // Only the verify call, started by a button, walks the audit log; it is not in the loader.
  assert.ok(!/verifyAuditLog/.test(api));
});

test("the Overview is a registered, rewritten and navigable Founder page, and its sidebar link is an exact match", () => {
  assert.ok(/"founder-overview":\s*\{\s*component:\s*FounderOverviewPage/.test(read("app/common/page-router.tsx")));
  assert.ok(/source:\s*"\/super-admin\/founder",\s*destination:\s*"\/common\?view=founder-overview"/.test(read("next.config.ts")));
  const sidebar = read("app/components/super-admin-sidebar.tsx");
  assert.ok(/href:\s*FOUNDER_OVERVIEW_PATH/.test(sidebar));
  // Without the exact match every Founder page below /super-admin/founder would light up the Overview link too.
  assert.ok(/href === FOUNDER_OVERVIEW_PATH \? pathname === href/.test(sidebar));
});

test("every link on the page points at a route that exists", () => {
  const routes = read("app/common/lib/routes.ts");
  const rewrites = read("next.config.ts");
  const used = new Set();
  for (const file of ["app/pages/founder-overview.tsx", "app/components/founder/overview-sections.tsx", "app/components/founder/overview-attention.tsx"]) {
    for (const [, name] of read(file).matchAll(/\b((?:SUPER_ADMIN|FOUNDER)_[A-Z_]+_PATH)\b/g)) used.add(name);
  }
  assert.ok(used.size >= 8);
  for (const name of used) {
    const value = new RegExp(`export const ${name} = "([^"]+)"`).exec(routes);
    assert.ok(value, `${name} is not exported by routes.ts`);
    assert.ok(rewrites.includes(`source: "${value[1]}"`), `${value[1]} has no rewrite in next.config.ts`);
  }
});

test("open tickets are grouped by age and the groups add up to the dated open tickets", () => {
  const rows = [
    ticket("1", "a", "open", "low", 0),
    ticket("2", "a", "open", "low", 2),
    ticket("3", "a", "open", "low", 3),
    ticket("4", "a", "open", "low", 7),
    ticket("5", "a", "open", "low", 8),
    ticket("6", "a", "open", "low", 14),
    ticket("7", "a", "open", "low", 15),
    ticket("8", "a", "resolved", "low", 40),
  ];
  const s = m.summarizeTickets(rows, NOW);
  assert.deepStrictEqual(s.ageBuckets.map((b) => [b.key, b.count]), [["d2", 2], ["d7", 2], ["d14", 2], ["older", 1]]);
  assert.strictEqual(s.ageBuckets.reduce((n, b) => n + b.count, 0), s.open);
});

test("each provider gets one state, in order of what matters", () => {
  const s = m.summarizeProviders([
    { display_name: "A", is_active: true, has_credential: true, key_status: "valid", credit_available_status: "available" },
    { display_name: "B", is_active: true, has_credential: false },
    { display_name: "C", is_active: true, has_credential: true, key_status: "rejected" },
    { display_name: "D", is_active: true, has_credential: true, key_status: "valid", credit_available_status: "exhausted" },
    { display_name: "E", is_active: false, has_credential: true },
  ]);
  assert.deepStrictEqual(s.providers.map((p) => `${p.name}:${p.state}`), ["A:ready", "B:noKey", "C:rejected", "D:exhausted", "E:off"]);
  assert.strictEqual(s.providers.filter((p) => p.state === "ready").length, s.ready);
});

test("the attention tally counts every item once by severity and once by area", () => {
  const items = [
    { id: "1", kind: "x", area: "support", severity: "high", count: 1 },
    { id: "2", kind: "x", area: "support", severity: "low", count: 1 },
    { id: "3", kind: "x", area: "ai", severity: "high", count: 1 },
  ];
  const t = m.attentionTally(items);
  assert.deepStrictEqual(t.severity, { high: 2, medium: 0, low: 1 });
  assert.deepStrictEqual(t.byArea.support, { high: 1, medium: 0, low: 1 });
  assert.deepStrictEqual(t.byArea.ai, { high: 1, medium: 0, low: 0 });
  assert.deepStrictEqual(t.byArea.audit, { high: 0, medium: 0, low: 0 });
});

test("the Data coverage card is gone", () => {
  assert.ok(!/CoverageSection/.test(read("app/pages/founder-overview.tsx")));
  assert.ok(!/CoverageSection/.test(read("app/components/founder/overview-sections.tsx")));
});

test("the area detail lists: latest and high priority open tickets, clients waiting, clients without a login", () => {
  const rows = [
    ticket("1", "a", "open", "low", 1),
    ticket("2", "a", "open", "high", 9),
    ticket("3", "b", "open", "urgent", 2),
    ticket("4", "b", "waiting-on-client", "high", 20),
    ticket("5", "b", "resolved", "urgent", 30),
    ticket("6", "a", "open", "medium", 0),
  ];
  const s = m.summarizeTickets(rows, NOW);
  assert.deepStrictEqual(s.latestOpen.map((r) => r.ticket_id), ["6", "1", "3", "2", "4"]);
  // Urgent first, then the longest open. Resolved tickets never appear.
  assert.deepStrictEqual(s.highOpen.map((r) => r.ticket_id), ["3", "4", "2"]);
  const t = m.summarizeTenants([tenant("a", "onboarding", 5), tenant("b", "onboarding", 26), tenant("c", "active", 40, false), tenant("d", "active", 3, true), tenant("e", "onboarding", null)], NOW);
  assert.deepStrictEqual(t.waiting.map((w) => [w.id, w.days]), [["b", 26], ["a", 5], ["e", null]]);
  assert.deepStrictEqual(t.noLogin.map((w) => w.id), ["c"]);
});

test("the attention panel filters by area with buttons, and support, clients and telephony have a detail view", () => {
  const src = read("app/components/founder/overview-attention.tsx");
  assert.ok(/aria-pressed=\{key === "all" \? selected === "all" : selected === key\}/.test(src));
  for (const area of ["support", "clients", "telephony"]) assert.ok(src.includes(`area === "${area}"`), `no detail view for ${area}`);
  // The AI services card already lists every provider, so the AI area shows its items only.
  assert.ok(!src.includes('area === "ai"') && !src.includes('area === "audit"'));
  assert.ok(src.includes('selected !== "ai"') && src.includes('selected !== "audit"'));
  // An area with no critical item shows no detail.
  assert.ok(src.includes('shownItems.length > 0 && !onlySamples && ('));
});

test("recharge: who needs a recharge now, who runs low, who has no balance, and who is connected", () => {
  const stt = [
    { display_name: "Full", is_active: true, has_credential: true, balance_unit: "minutes", balance_value: "1000.00", amount_paid: "50.00", amount_currency: "INR", balance_updated_at: daysBefore(2) },
    { display_name: "Near", is_active: true, has_credential: true, balance_unit: "minutes", balance_value: "1000.00" },
    { display_name: "Fine", is_active: true, has_credential: true, balance_unit: "minutes", balance_value: "1000.00" },
    { display_name: "NoBal", is_active: true, has_credential: false, balance_unit: null, balance_value: null },
    { display_name: "Off", is_active: false, has_credential: true, balance_unit: "minutes", balance_value: "10.00" },
  ];
  const llm = [
    { display_name: "Gone", is_active: true, has_credential: true, key_status: "valid", credit_available_status: "exhausted", token_limit: 1000 },
    { display_name: "Bad", is_active: true, has_credential: true, key_status: "rejected", credit_available_status: "unknown", token_limit: null },
    { display_name: "Ok", is_active: true, has_credential: true, key_status: "valid", credit_available_status: "available", token_limit: 1000 },
    { display_name: "New", is_active: true, has_credential: true, key_status: "unchecked", credit_available_status: "unknown", token_limit: 1000 },
  ];
  const r = m.buildRecharge({
    lists: { LLM: llm, STT: stt, TTS: null },
    pools: {
      LLM: [{ provider_name: "Ok", given_total: 100 }],
      STT: [{ provider_name: "Full", given_total: "1000.00" }, { provider_name: "Near", given_total: "920.00" }, { provider_name: "Fine", given_total: "100.00" }, { provider_name: "Off", given_total: "10.00" }],
      TTS: null,
    },
  });
  const need = Object.fromEntries(r.rows.map((x) => [x.name, x.need]));
  // The switched off provider is left out. Credit gone beats everything else for an LLM provider.
  assert.deepStrictEqual(need, { Gone: "now", Full: "now", Near: "low", Bad: "noBalance", NoBal: "noBalance", Ok: "ok", New: "ok", Fine: "ok" });
  assert.deepStrictEqual(r.unavailable, ["TTS"]);
  // Most urgent first.
  assert.deepStrictEqual(r.rows.slice(0, 3).map((x) => x.name), ["Full", "Gone", "Near"]);
  const full = r.rows.find((x) => x.name === "Full");
  assert.deepStrictEqual([full.balance, full.given, full.left, full.givenPct, full.paid, full.currency], [1000, 1000, 0, 100, 50, "INR"]);
  assert.strictEqual(r.rows.find((x) => x.name === "Near").left, 80);
  // Connection: only an LLM key that was checked counts as connected. A speech key that is stored is not claimed to work.
  const conn = Object.fromEntries(r.rows.map((x) => [x.name, x.connection]));
  assert.deepStrictEqual(conn, { Gone: "connected", Full: "keyStored", Near: "keyStored", Bad: "failed", NoBal: "noKey", Ok: "connected", New: "notChecked", Fine: "keyStored" });
  assert.deepStrictEqual(r.counts, { now: 2, low: 1, noBalance: 2, connected: 2, failed: 2, notChecked: 1 });
  assert.deepStrictEqual(r.problems.map((x) => x.name).sort(), ["Bad", "NoBal"]);
});

test("recharge: an unreadable pool means the handed out figure is unknown, not zero", () => {
  const r = m.buildRecharge({
    lists: { LLM: null, STT: [{ display_name: "A", is_active: true, has_credential: true, balance_unit: "credits", balance_value: "500.00" }], TTS: null },
    pools: { LLM: null, STT: null, TTS: null },
  });
  const a = r.rows[0];
  assert.deepStrictEqual([a.given, a.left, a.givenPct, a.need], [null, null, null, "ok"]);
});

test("the recharge panel reads one more existing GET and nothing else", () => {
  const api = read("app/components/founder/overview-api.ts");
  assert.ok(/getTenantLlmLimits\(id\)/.test(api));
  assert.ok(!/method:\s*"(POST|PUT|PATCH|DELETE)"/.test(api));
  const ui = read("app/components/founder/overview-recharge.tsx");
  assert.ok(!/request\(|fetch\(/.test(ui));
});

test("providerKey matches one provider across the three services", () => {
  assert.strictEqual(m.providerKey("  Open  AI "), "open ai");
  assert.strictEqual(m.providerKey("Deepgram"), m.providerKey("deepgram "));
  assert.notStrictEqual(m.providerKey("Deepgram"), m.providerKey("Deepseek"));
});

test("longest waiting: open tickets with our team, older than the stale limit, the longest first", () => {
  const rows = [
    ticket("1", "a", "open", "low", 1),
    ticket("2", "a", "open", "high", 9),
    ticket("4", "b", "waiting-on-client", "high", 20),
    ticket("5", "b", "resolved", "urgent", 30),
    ticket("7", "a", "open", "medium", 15),
  ];
  assert.deepStrictEqual(m.summarizeTickets(rows, NOW).longestWaiting.map((r) => r.ticket_id), ["7", "2"]);
});

test("sample alerts fill only the areas that have no real item, and every sample is marked", () => {
  const sampleMod = load("app/mockup-data/founder-overview-attention.ts");
  const samples = sampleMod.SAMPLE_ATTENTION_ITEMS;
  assert.ok(samples.length > 0 && samples.every((s) => s.sample === true && s.severity === "high"));
  for (const area of ["support", "clients", "ai", "telephony", "audit"]) assert.ok(samples.some((s) => s.area === area), `no sample for ${area}`);
  const real = [{ id: "r", kind: "urgentTickets", area: "support", severity: "high", count: 1, names: [], extra: null }];
  const out = m.withSampleItems(real, samples);
  assert.strictEqual(out.filter((i) => i.area === "support").length, 1, "support has a real item, so it gets no sample");
  assert.ok(out.filter((i) => i.area !== "support").every((i) => i.sample === true));
  assert.strictEqual(out[0].id, "r");
  assert.strictEqual(m.withSampleItems([], samples).length, samples.length);
  assert.ok(!("sample" in real[0]), "real items are never marked");
});

test("sample alerts live in app/mockup-data, behind one flag", () => {
  const mock = read("app/mockup-data/founder-overview-attention.ts");
  assert.ok(/export const FOUNDER_OVERVIEW_SAMPLE_ALERTS = (true|false);/.test(mock));
  assert.ok(!/SAMPLE_ATTENTION_ITEMS/.test(read("app/components/founder/overview-model.ts")));
  const page = read("app/pages/founder-overview.tsx");
  assert.ok(/FOUNDER_OVERVIEW_SAMPLE_ALERTS && sourcesClean/.test(page));
});

test("attention: balances used up or nearly used up are listed for the AI area, once per service", () => {
  const input = calm();
  input.recharge = m.buildRecharge({
    lists: {
      LLM: null,
      STT: [
        { display_name: "Full", is_active: true, has_credential: true, balance_unit: "minutes", balance_value: "100" },
        { display_name: "Near", is_active: true, has_credential: true, balance_unit: "minutes", balance_value: "100" },
        { display_name: "Fine", is_active: true, has_credential: true, balance_unit: "minutes", balance_value: "100" },
      ],
      TTS: null,
    },
    pools: { LLM: null, STT: [{ provider_name: "Full", given_total: "100" }, { provider_name: "Near", given_total: "95" }, { provider_name: "Fine", given_total: "10" }], TTS: null },
  });
  const items = m.buildAttention(input).filter((i) => i.kind === "rechargeNow" || i.kind === "rechargeLow");
  assert.deepStrictEqual(items.map((i) => `${i.kind}:${i.service}:${i.names.join("|")}`), ["rechargeNow:STT:Full", "rechargeLow:STT:Near"]);
  assert.ok(items.every((i) => i.area === "ai" && i.severity === "high"));
  assert.strictEqual(items[1].extra, 95);
});
