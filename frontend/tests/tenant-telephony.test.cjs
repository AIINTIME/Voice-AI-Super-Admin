// Tenant Telephony (design with sample data): wiring, columns, the edit-then-save flow and the pool rule.
// The pool rule is run for real: the sample data module has no imports, so it is compiled with the TypeScript package and called.
// Run with: npm test
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { test } = require("node:test");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

function loadMock() {
  const source = read("app/mockup-data/tenant-telephony.ts");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
  const module_ = { exports: {} };
  new Function("module", "exports", outputText)(module_, module_.exports);
  return module_.exports;
}

test("the page has a route, rewrites, a router view and a sidebar item after Studio Controls", () => {
  assert.match(read("app/common/lib/routes.ts"), /SUPER_ADMIN_TENANT_TELEPHONY_PATH = "\/super-admin\/tenant-telephony"/);
  const config = read("next.config.ts");
  assert.strictEqual(config.split('source: "/super-admin/tenant-telephony"').length - 1, 1);
  assert.strictEqual(config.split('source: "/tenant-telephony"').length - 1, 1);
  assert.strictEqual(config.split('destination: "/common?view=tenant-telephony"').length - 1, 2);
  assert.match(read("app/common/page-router.tsx"), /"tenant-telephony": \{ component: TenantTelephonyPage/);
  const sidebar = read("app/components/super-admin-sidebar.tsx");
  const studio = sidebar.indexOf("SUPER_ADMIN_AGENT_STUDIO_PATH, icon: SlidersHorizontal");
  const tenantTel = sidebar.indexOf("SUPER_ADMIN_TENANT_TELEPHONY_PATH, icon: PhoneCall");
  const credits = sidebar.indexOf("SUPER_ADMIN_TOKENS_PATH, icon: Coins");
  assert.ok(studio > 0 && tenantTel > studio && credits > tenantTel);
});

test("the table has the three columns and edits per carrier, not per phone number", () => {
  const table = read("app/components/tenant-telephony/tenant-telephony-table.tsx");
  for (const label of ["Telephony provider", "Numbers", "Allowed concurrent calls"]) assert.ok(table.includes(`"${label}"`), label);
  assert.match(table, /No numbers yet/);
  assert.match(table, /numbers\.map\(/);
  assert.match(table, /onDraft\(carrier\.key, Number\(text\)\)/);
});

test("Edit then Done only makes a draft, and the top bar Save changes is what takes effect", () => {
  const page = read("app/pages/tenant-telephony.tsx");
  assert.match(page, /<PermissionActions/);
  assert.match(page, /onSave=\{save\}/);
  assert.match(page, /resetLabel=\{t\("superAdmin\.tenantTelephony\.discard", "Discard changes"\)\}/);
  assert.match(page, /setAllocations\(\(all\) => \(\{ \.\.\.all, \[tenantId\]: \{ \.\.\.\(all\[tenantId\] \?\? \{\}\), \.\.\.drafts \} \}\)\)/);
  assert.match(page, /TenantSwitcher/);
  assert.match(page, /Discard unsaved changes\?/);
});

test("the screen is design only: it calls no telephony or tenant telephony endpoint", () => {
  const page = read("app/pages/tenant-telephony.tsx");
  const table = read("app/components/tenant-telephony/tenant-telephony-table.tsx");
  assert.ok(!/fetch\(|request\(|telephony-api/.test(page + table));
  assert.match(page, /listTenants/);
});

test("the sample pool holds: nobody is ever given more than the carrier total", () => {
  const m = loadMock();
  const ids = Array.from({ length: 40 }, (_, i) => `tenant-${i}-${i * 7919}`);
  const all = m.seedAllocations(ids);
  for (const carrier of m.MOCK_CARRIERS) {
    assert.ok(m.givenTotal(carrier.key, all) <= carrier.pool, `${carrier.key} over its pool`);
    for (const id of ids) assert.ok(all[id][carrier.key] >= 0);
  }
});

test("a tenant can be given up to the pool minus what the others hold, and 0 is allowed", () => {
  const m = loadMock();
  const all = m.seedAllocations(["a", "b", "c"]);
  const vobiz = m.MOCK_CARRIERS.find((c) => c.key === "vobiz");
  const max = m.maxFor(vobiz, "a", all);
  assert.strictEqual(max, vobiz.pool - m.givenToOthers("vobiz", "a", all));
  assert.strictEqual(m.problemWith(vobiz, "a", all, String(max)), null);
  assert.strictEqual(m.problemWith(vobiz, "a", all, String(max + 1)), "pool");
  assert.strictEqual(m.problemWith(vobiz, "a", all, "0"), null);
  assert.strictEqual(m.problemWith(vobiz, "a", all, ""), "empty");
  assert.strictEqual(m.problemWith(vobiz, "a", all, "2.5"), "whole");
  assert.strictEqual(m.problemWith(vobiz, "a", all, "-1"), "whole");
  assert.strictEqual(m.freeAfter(vobiz, "a", all, max), 0);
});

test("saving a tenant at its maximum leaves the other tenants unable to go over the pool", () => {
  const m = loadMock();
  const all = m.seedAllocations(["a", "b"]);
  const twilio = m.MOCK_CARRIERS.find((c) => c.key === "twilio");
  all.a.twilio = m.maxFor(twilio, "a", all);
  assert.ok(m.givenTotal("twilio", all) <= twilio.pool);
  assert.strictEqual(m.maxFor(twilio, "b", all), Math.max(0, twilio.pool - m.givenToOthers("twilio", "b", all)));
  assert.ok(m.givenToOthers("twilio", "b", all) + m.maxFor(twilio, "b", all) <= twilio.pool);
});

test("numbers per carrier are a list, and a tenant can have none or several", () => {
  const m = loadMock();
  const counts = new Set();
  for (let i = 0; i < 60; i += 1) counts.add(m.numbersFor("telnyx", `t-${i}`).length);
  assert.ok(counts.has(0) && [...counts].some((n) => n > 1));
});
