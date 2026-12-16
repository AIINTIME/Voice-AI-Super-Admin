// Tests of the Audit Logs screen rules (app/components/audit/audit-view.ts) and of its contract with the backend. Run with: npm test
// The TypeScript is compiled on the fly. The file under test has no imports.
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { test } = require("node:test");
const Module = require("module");

const root = path.join(__dirname, "..");
const ts = require(path.join(root, "node_modules", "typescript"));
const load = (rel) => {
  const file = path.join(root, rel);
  const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = new Module(file);
  loaded.filename = file;
  loaded.paths = Module._nodeModulePaths(path.dirname(file));
  loaded._compile(compiled, file);
  return loaded.exports;
};
const v = load("app/components/audit/audit-view.ts");

test("no filter gives an empty query, and only set filters are sent, trimmed", () => {
  assert.strictEqual(v.filtersQuery(v.EMPTY_FILTERS), "");
  const q = v.filtersQuery({ ...v.EMPTY_FILTERS, q: "  acme  ", tenantId: "t-1", outcome: "refused", dateFrom: "2026-11-01" });
  const params = new URLSearchParams(q.slice(1));
  assert.deepStrictEqual(Object.fromEntries(params), { q: "acme", tenant_id: "t-1", outcome: "refused", date_from: "2026-11-01" });
});

test("extras (the page size and the cursor) join the query, and empty extras are left out", () => {
  const q = v.filtersQuery(v.EMPTY_FILTERS, { limit: 50, before_seq: 120, format: "", gone: null, none: undefined });
  assert.deepStrictEqual(Object.fromEntries(new URLSearchParams(q.slice(1))), { limit: "50", before_seq: "120" });
});

test("the query names match the backend filter parameters", () => {
  const router = fs.readFileSync(path.join(root, "..", "backend", "app", "modules", "audit", "router.py"), "utf8");
  const sent = Object.keys(Object.fromEntries(new URLSearchParams(v.filtersQuery({ q: "a", tenantId: "b", category: "c", action: "d", outcome: "e", dateFrom: "f", dateTo: "g", requestId: "h" }).slice(1))));
  assert.strictEqual(sent.length, 8);
  for (const name of sent) assert.ok(router.includes(`${name}: str | None = Query`), `the backend has no filter ${name}`);
});

test("the backend row has every field the screen reads", () => {
  const schema = fs.readFileSync(path.join(root, "..", "backend", "app", "modules", "audit", "schemas.py"), "utf8");
  const api = fs.readFileSync(path.join(root, "app", "components", "audit", "audit-api.ts"), "utf8");
  const interfaceBody = /export interface AuditRow \{([\s\S]*?)\n\}/.exec(api)[1];
  const fields = [...interfaceBody.matchAll(/^\s+(\w+):/gm)].map((m) => m[1]);
  assert.ok(fields.length >= 20);
  for (const field of fields) assert.ok(new RegExp(`^\\s+${field}:`, "m").test(schema), `the backend row has no ${field}`);
});

test("the API calls match the backend routes", () => {
  const api = fs.readFileSync(path.join(root, "app", "components", "audit", "audit-api.ts"), "utf8");
  const router = fs.readFileSync(path.join(root, "..", "backend", "app", "modules", "audit", "router.py"), "utf8");
  for (const [call, route] of [["/audit-logs/meta", '"/meta"'], ["/audit-logs/verify", '"/verify"'], ["/audit-logs/export", '"/export"']]) {
    assert.ok(api.includes(call), call);
    assert.ok(router.includes(`@router.get(${route}`), route);
  }
  assert.ok(router.includes('@router.get("",'));
});

test("the number of active filters, for the Clear button", () => {
  assert.strictEqual(v.activeFilterCount(v.EMPTY_FILTERS), 0);
  assert.strictEqual(v.activeFilterCount({ ...v.EMPTY_FILTERS, q: " ", outcome: "success" }), 1);
  assert.strictEqual(v.activeFilterCount({ ...v.EMPTY_FILTERS, q: "x", tenantId: "t", category: "c", action: "a", outcome: "o", dateFrom: "d", dateTo: "e", requestId: "r" }), 8);
});

test("the list starts on the current month, and that month is not counted as a filter", () => {
  const base = v.defaultFilters(new Date(2026, 11, 16));
  assert.deepStrictEqual({ from: base.dateFrom, to: base.dateTo }, { from: "2026-12-01", to: "2026-12-16" });
  assert.strictEqual(v.filtersQuery(base), "?date_from=2026-12-01&date_to=2026-12-16");
  assert.strictEqual(v.activeFilterCount(base, base), 0);
  assert.strictEqual(v.activeFilterCount({ ...base, outcome: "failure", dateFrom: "2026-11-01" }, base), 2);
});

test("picking another area drops an action that belongs to the old area", () => {
  const area = (a) => ({ palloc: "tokens", alloc: "allocation" })[a];
  const base = { ...v.EMPTY_FILTERS, category: "tokens", action: "palloc" };
  assert.strictEqual(v.withCategory(base, "tokens", area).action, "palloc");
  assert.strictEqual(v.withCategory(base, "allocation", area).action, "");
  assert.strictEqual(v.withCategory(base, "", area).action, "palloc");
  assert.strictEqual(v.withCategory(base, "allocation", area).category, "allocation");
});

test("a time is shown in UTC to the second, and a bad time is returned as it came", () => {
  assert.strictEqual(v.formatUtc("2026-11-30T09:45:12.345+00:00"), "2026-11-30 09:45:12 UTC");
  assert.strictEqual(v.formatUtc("2026-11-30T15:15:12+05:30"), "2026-11-30 09:45:12 UTC");
  assert.strictEqual(v.formatUtc("not a time"), "not a time");
  assert.strictEqual(v.formatLocal("not a time"), "not a time");
});

test("the result of a row has a label and a tone, and an unknown result is a warning", () => {
  assert.deepStrictEqual([v.outcomeLabel("success"), v.outcomeLabel("refused"), v.outcomeLabel("failure")], ["Done", "Refused", "Failed"]);
  assert.deepStrictEqual([v.outcomeTone("success"), v.outcomeTone("refused"), v.outcomeTone("failure"), v.outcomeTone("other")], ["success", "warning", "danger", "warning"]);
});

test("details read as before and after for a change, and as a fact for the rest; the target is left out", () => {
  const lines = v.detailLines({
    target: "OpenAI",
    token_limit: { old: 100000, new: 250000 },
    enabled: { old: false, new: true },
    cause: "the provider was switched off in Settings",
    changed: { display_name: { old: "Open AI", new: "OpenAI" } },
    removed: { models: ["gpt-4o", "gpt-4o-mini"], tenants_affected: 2 },
  });
  assert.deepStrictEqual(lines, [
    { label: "Token limit", before: "100000", after: "250000" },
    { label: "Enabled", before: "no", after: "yes" },
    { label: "Cause", value: "the provider was switched off in Settings" },
    { label: "Changed / Display name", before: "Open AI", after: "OpenAI" },
    { label: "Removed / Models", value: "gpt-4o, gpt-4o-mini" },
    { label: "Removed / Tenants affected", value: "2" },
  ]);
  assert.deepStrictEqual(v.detailLines(null), []);
  assert.deepStrictEqual(v.detailLines({ amount: { old: null, new: "5.00" } }), [{ label: "Amount", before: "empty", after: "5.00" }]);
});

test("a range of a page, and the words after Verify", () => {
  assert.strictEqual(v.pageRange([]), "");
  assert.strictEqual(v.pageRange([{ seq: 120 }, { seq: 119 }, { seq: 71 }]), "#120 to #71");
  assert.strictEqual(v.verifyMessage({ ok: true, checked: 1234, first_bad_seq: null, reason: null }), "All 1,234 rows are as they were written.");
  assert.strictEqual(
    v.verifyMessage({ ok: false, checked: 7, first_bad_seq: 8, reason: "the row was changed after it was written" }),
    "Row #8 does not fit: the row was changed after it was written. 7 rows before it are fine.",
  );
});

test("the page is wired into the app: route, rewrite, router and sidebar", () => {
  const read = (...p) => fs.readFileSync(path.join(root, ...p), "utf8");
  assert.ok(read("app", "common", "lib", "routes.ts").includes('SUPER_ADMIN_AUDIT_LOGS_PATH = "/super-admin/audit-logs"'));
  const config = read("next.config.ts");
  assert.strictEqual(config.split('source: "/super-admin/audit-logs"').length - 1, 1);
  assert.ok(config.includes('destination: "/common?view=audit-logs"'));
  assert.ok(read("app", "common", "page-router.tsx").includes('"audit-logs": { component: AuditLogsPage'));
  const sidebar = read("app", "components", "super-admin-sidebar.tsx");
  assert.ok(sidebar.indexOf("SUPER_ADMIN_SETTINGS_PATH, icon: Settings") < sidebar.indexOf("SUPER_ADMIN_AUDIT_LOGS_PATH, icon: ScrollText"));
});
