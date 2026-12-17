// Tenant Telephony (live): wiring, columns, the edit-then-save flow, the calls to the server and the pool rule.
// The rule file has no imports, so it is compiled with the TypeScript package and called for real.
// Run with: npm test
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { test } = require("node:test");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

function loadRule() {
  const source = read("app/components/tenant-telephony/calls-rule.ts");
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
  assert.match(table, /onDraft\(key, Number\(text\)\)/);
});

test("the screen is live: it reads and saves through the server and has no sample data left", () => {
  const api = read("app/components/tenant-telephony/tenant-telephony-api.ts");
  assert.match(api, /request<TenantTelephony>\(`\/tenants\/\$\{tenantId\}\/concurrent-calls`\)/);
  assert.match(api, /method: "PUT"/);
  const page = read("app/pages/tenant-telephony.tsx");
  const table = read("app/components/tenant-telephony/tenant-telephony-table.tsx");
  assert.ok(!/mockup-data/.test(page + table));
  assert.ok(!fs.existsSync(path.join(root, "app/mockup-data/tenant-telephony.ts")));
  assert.match(page, /getTenantTelephony/);
  assert.match(page, /listTenants/);
});

test("Edit then Done only makes a draft, and Save changes sends the changed carriers in one request", () => {
  const page = read("app/pages/tenant-telephony.tsx");
  assert.match(page, /<PermissionActions/);
  assert.match(page, /onSave=\{\(\) => void save\(\)\}/);
  assert.match(page, /resetLabel=\{t\("superAdmin\.tenantTelephony\.discard", "Discard changes"\)\}/);
  assert.match(page, /changed\.map\(\(c\) => \(\{ provider_id: c\.provider_id, concurrent_calls: drafts\[c\.provider_id\] \}\)\)/);
  assert.match(page, /Discard unsaved changes\?/);
  assert.match(page, /server\.tenant_status !== "active"/);
});

test("a refused save keeps the drafts, shows the server's message and reads the numbers again", () => {
  const page = read("app/pages/tenant-telephony.tsx");
  const catchBlock = page.slice(page.indexOf("} catch (e) {", page.indexOf("const save = async")), page.indexOf("const switchTenant"));
  assert.match(catchBlock, /tone: "error"/);
  assert.match(catchBlock, /void load\(tenantId\)/);
  assert.ok(!catchBlock.includes("setDrafts({})"));
});

test("the rule: 0 up to the room left is allowed, more is refused, and the free count follows", () => {
  const r = loadRule();
  assert.strictEqual(r.problemWith("0", 4), null);
  assert.strictEqual(r.problemWith("4", 4), null);
  assert.strictEqual(r.problemWith("5", 4), "pool");
  assert.strictEqual(r.problemWith("", 4), "empty");
  assert.strictEqual(r.problemWith("  ", 4), "empty");
  assert.strictEqual(r.problemWith("2.5", 4), "whole");
  assert.strictEqual(r.problemWith("-1", 4), "whole");
  assert.strictEqual(r.problemWith("0", 0), null);
  assert.strictEqual(r.freeAfter(10, 6, 4), 0);
  assert.strictEqual(r.freeAfter(10, 6, 1), 3);
  assert.strictEqual(r.freeAfter(10, 0, 0), 10);
});
