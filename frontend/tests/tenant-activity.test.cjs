// Tests of the Tenants Activity page: its wiring, its sample data file, and the filters, search and paging applied to that data. Run with: npm test
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { test } = require("node:test");
const Module = require("module");

const root = path.join(__dirname, "..");
const read = (...p) => fs.readFileSync(path.join(root, ...p), "utf8");
const ts = require(path.join(root, "node_modules", "typescript"));
// The TypeScript is compiled on the fly. Both files under test import only types, so nothing else is loaded.
const load = (rel) => {
  const file = path.join(root, rel);
  const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = new Module(file);
  loaded.filename = file;
  loaded.paths = Module._nodeModulePaths(path.dirname(file));
  loaded._compile(compiled, file);
  return loaded.exports;
};
const sample = load("app/mockup-data/tenants-activity.ts");
const query = load("app/components/audit/activity-query.ts");
const view = load("app/components/audit/audit-view.ts");
const NOW = new Date("2026-12-16T10:00:00Z");
// Real tenants come from the server; these stand in for them. The sample records are spread over whatever tenants the page is given.
const TENANTS = ["t-a", "t-b", "t-c", "t-d", "t-e", "t-f"].map((id) => ({ id, name: `Tenant ${id}`, status: "active", admin_email: `${id}@client.example` }));
const build = (now = NOW, tenants = TENANTS) => sample.buildTenantsActivity(tenants, now);

test("the page is wired into the app: route, rewrites, router and sidebar", () => {
  assert.ok(read("app", "common", "lib", "routes.ts").includes('SUPER_ADMIN_TENANT_ACTIVITY_PATH = "/super-admin/tenant-activity"'));
  const config = read("next.config.ts");
  for (const source of ["/super-admin/tenant-activity", "/tenant-activity"]) assert.strictEqual(config.split(`source: "${source}"`).length - 1, 1, source);
  assert.ok(config.includes('destination: "/common?view=tenant-activity"'));
  assert.ok(read("app", "common", "page-router.tsx").includes('"tenant-activity": { component: TenantActivityPage'));
  const sidebar = read("app", "components", "super-admin-sidebar.tsx");
  const section = sidebar.slice(sidebar.indexOf("permissionsAndAccessability"), sidebar.indexOf("sidebar.section.platformSettings"));
  assert.ok(section.includes("SUPER_ADMIN_TENANT_ACTIVITY_PATH, icon: Activity"), "under Permissions and accessability");
});

test("the tenants are real and the records are sample data from the sample file", () => {
  const page = read("app", "pages", "tenant-activity.tsx");
  assert.ok(page.includes("listTenants()") && page.includes("tenantItems(tenants"), "the picker is filled from the server");
  assert.ok(page.includes('from "@/app/mockup-data/tenants-activity"') && page.includes("buildTenantsActivity(tenants, stamp)"), "the records come from the sample file, over the real tenants");
  assert.ok(page.includes("filterActivity(") && page.includes("pageOf("), "filters and pages the sample records");
  assert.ok(!/listAuditLogs|occurred_at|tenant_name:|ACTIVITY_TENANTS/.test(page), "no audit call and no record or sample tenant written in the page");
  assert.ok(!/ACTIVITY_TENANTS/.test(read("app", "mockup-data", "tenants-activity.ts")), "the sample file holds no tenants");
  for (const word of ["Loading tenants activity", "No activity matches", "Try again"]) assert.ok(page.includes(word), word);
});

test("the tenant is picked in the header only: no Tenant filter in the bar, no Tenant entry in the Area list, and Audit Logs is untouched", () => {
  const page = read("app", "pages", "tenant-activity.tsx");
  assert.ok(page.includes("<TenantSwitcher") && page.includes('filters.tenantId || "all"') && page.includes('tenantId: id === "all" ? "" : id'));
  assert.ok(!/tenants=\{/.test(page), "the filter bar gets no tenants");
  const bar = read("app", "components", "audit", "audit-filters.tsx");
  assert.ok(!/tenants|filters\.tenant\b|allTenants/.test(bar), "the bar has no tenant filter");
  assert.ok(!read("app", "pages", "audit-logs.tsx").includes("tenants="), "Audit Logs passes no tenants to the filter bar");
  assert.ok(!sample.ACTIVITY_META.categories.some((c) => c.key === "tenant"), "the Area list has no Tenant");
  assert.ok(!sample.ACTIVITY_META.actions.some((a) => a.category === "tenant"), "no action of the Tenant area");
  assert.ok(!build().some((r) => r.category === "tenant"), "no record of the Tenant area, so the table never shows that tag");
});

test("the sample records have the shape of an Audit Logs row, newest first, and every tenant has some", () => {
  const rows = build();
  assert.ok(rows.length >= 50, "enough to fill more than one page");
  const keys = ["id", "seq", "occurred_at", "actor_email", "action", "category", "outcome", "tenant_id", "tenant_name", "summary", "request_id"];
  rows.forEach((row) => keys.forEach((k) => assert.ok(row[k] !== undefined && row[k] !== "", `${row.id} has ${k}`)));
  for (let i = 1; i < rows.length; i++) {
    assert.ok(rows[i - 1].seq > rows[i].seq, "seq goes down");
    assert.ok(rows[i - 1].occurred_at > rows[i].occurred_at, "time goes back");
  }
  assert.strictEqual(new Set(rows.map((r) => r.id)).size, rows.length, "ids are unique");
  const counts = query.countByTenant(rows);
  TENANTS.forEach((tenant) => assert.ok(counts[tenant.id] > 0, `${tenant.name} has records`));
  // Every action and area in a record is in the filter lists, so the table can name it.
  const actions = new Set(sample.ACTIVITY_META.actions.map((a) => a.action));
  const areas = new Set(sample.ACTIVITY_META.categories.map((c) => c.key));
  rows.forEach((row) => {
    assert.ok(actions.has(row.action), row.action);
    assert.ok(areas.has(row.category), row.category);
    assert.strictEqual(sample.ACTIVITY_META.actions.find((a) => a.action === row.action).category, row.category);
  });
});

test("the default month filter always has rows, and an older month has the rest", () => {
  const rows = build();
  const thisMonth = query.filterActivity(rows, view.defaultFilters(NOW));
  assert.strictEqual(thisMonth.length, 40);
  const lastMonth = query.filterActivity(rows, { ...view.EMPTY_FILTERS, dateFrom: "2026-11-01", dateTo: "2026-11-30" });
  assert.strictEqual(lastMonth.length, rows.length - 40);
  // Also on the first day of a month, when only a few hours have passed.
  const first = new Date("2026-12-01T12:30:00Z");
  assert.ok(query.filterActivity(build(first), view.defaultFilters(first)).length > 0);
});

test("the tenant filter returns only that tenant, and the counts add up", () => {
  const rows = build();
  const counts = query.countByTenant(rows);
  assert.strictEqual(Object.values(counts).reduce((a, b) => a + b, 0), rows.length);
  TENANTS.forEach((tenant) => {
    const got = query.filterActivity(rows, { ...view.EMPTY_FILTERS, tenantId: tenant.id });
    assert.strictEqual(got.length, counts[tenant.id], tenant.name);
    assert.ok(got.every((r) => r.tenant_id === tenant.id && r.tenant_name === tenant.name));
  });
  assert.strictEqual(query.filterActivity(rows, view.EMPTY_FILTERS).length, rows.length, "no filter returns every record");
  assert.strictEqual(query.filterActivity(rows, { ...view.EMPTY_FILTERS, tenantId: "nobody" }).length, 0);
});

test("area, action, result, search and request filters combine, and the search is not case sensitive", () => {
  const rows = build();
  const f = (over) => query.filterActivity(rows, { ...view.EMPTY_FILTERS, ...over });
  assert.ok(f({ category: "tokens" }).every((r) => r.category === "tokens") && f({ category: "tokens" }).length > 0);
  assert.ok(f({ action: "page_enabled" }).length > 0 && f({ action: "page_enabled" }).every((r) => r.action === "page_enabled"));
  assert.ok(f({ outcome: "refused" }).length > 0 && f({ outcome: "refused" }).every((r) => r.outcome === "refused"));
  assert.ok(f({ outcome: "failure" }).length > 0);
  assert.ok(f({ q: "TENANT T-C" }).length > 0 && f({ q: "tenant t-c" }).length === f({ q: "TENANT T-C" }).length);
  assert.ok(f({ q: "telephony" }).every((r) => JSON.stringify(r).toLowerCase().includes("telephony")));
  assert.strictEqual(f({ q: "no such words anywhere" }).length, 0);
  const one = rows[5];
  assert.deepStrictEqual(f({ requestId: one.request_id }).map((r) => r.id), [one.id]);
  // Two filters together narrow, never widen.
  const both = f({ tenantId: "t-b", outcome: "success" });
  assert.ok(both.length < f({ tenantId: "t-b" }).length && both.every((r) => r.tenant_id === "t-b" && r.outcome === "success"));
});

test("both pages show the same fixed number of rows, 15 to 20 a page", () => {
  assert.ok(view.AUDIT_PAGE_SIZE >= 15 && view.AUDIT_PAGE_SIZE <= 20, "between 15 and 20");
  for (const name of ["audit-logs.tsx", "tenant-activity.tsx"]) {
    const page = read("app", "pages", name);
    assert.ok(page.includes("AUDIT_PAGE_SIZE") && !/\b(?:PAGE_SIZE|AUDIT_PAGE_SIZE) = \d+/.test(page), `${name} uses the shared number and sets none of its own`);
  }
  assert.ok(sample.buildTenantsActivity(TENANTS, NOW).length > view.AUDIT_PAGE_SIZE * 2, "the sample has more than two pages");
});

test("paging gives a full page of rows, the last page holds the rest, and a page out of range is moved in", () => {
  const size = view.AUDIT_PAGE_SIZE;
  const rows = build();
  const p1 = query.pageOf(rows, 1, size);
  assert.strictEqual(p1.rows.length, size);
  assert.strictEqual(p1.pages, Math.ceil(rows.length / size));
  const last = query.pageOf(rows, 99, size);
  assert.strictEqual(last.page, p1.pages);
  assert.strictEqual(last.rows.length, rows.length - size * (p1.pages - 1));
  assert.strictEqual(query.pageOf(rows, 0, size).page, 1);
  assert.deepStrictEqual(query.pageOf([], 3, size), { rows: [], page: 1, pages: 1 });
});
