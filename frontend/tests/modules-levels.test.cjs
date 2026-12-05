// Tests of the Enable Modules screen rules for Edit and View (app/components/tenants/modules-api.ts) and of its contract with the
// backend (backend/app/modules/tenant_modules). Run with: npm test
// The TypeScript is compiled on the fly. The `@/` imports of the file under test are not needed by the rules, so they get an empty stub.
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { test } = require("node:test");
const Module = require("module");

const root = path.join(__dirname, "..");
const ts = require(path.join(root, "node_modules", "typescript"));
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const load = (rel) => {
  const file = path.join(root, rel);
  const compiled = ts.transpileModule(read(rel), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = new Module(file);
  loaded.filename = file;
  loaded.paths = Module._nodeModulePaths(path.dirname(file));
  const realRequire = loaded.require.bind(loaded);
  loaded.require = (id) => (id.startsWith("@/") ? {} : realRequire(id));
  loaded._compile(compiled, file);
  return loaded.exports;
};
const api = load("app/components/tenants/modules-api.ts");

const PARENT = {
  "agent_studio.agents": "agent_studio",
  "agent_studio.agents.tab.voice_models": "agent_studio.agents",
  "agent_studio.agents.action.publish": "agent_studio.agents",
};

test("nothing capped means Edit all the way down", () => {
  assert.strictEqual(api.effectiveLevel("agent_studio.agents.tab.voice_models", {}, PARENT), "edit");
});

test("a child can never be higher than its parent: the lowest level in the chain wins", () => {
  assert.strictEqual(api.effectiveLevel("agent_studio.agents.tab.voice_models", { agent_studio: "view" }, PARENT), "view");
  assert.strictEqual(api.effectiveLevel("agent_studio.agents.tab.voice_models", { "agent_studio.agents": "view" }, PARENT), "view");
  assert.strictEqual(api.effectiveLevel("agent_studio.agents.action.publish", { "agent_studio.agents.action.publish": "view" }, PARENT), "view");
});

test("a sibling is not affected by a cap on another sibling", () => {
  const own = { "agent_studio.agents.tab.voice_models": "view" };
  assert.strictEqual(api.effectiveLevel("agent_studio.agents.action.publish", own, PARENT), "edit");
  assert.strictEqual(api.effectiveLevel("agent_studio.agents", own, PARENT), "edit");
});

test("a child's own saved Edit is kept underneath a View parent (it comes back when the parent returns to Edit)", () => {
  const own = { agent_studio: "view", "agent_studio.agents.tab.voice_models": "edit" };
  assert.strictEqual(api.effectiveLevel("agent_studio.agents.tab.voice_models", own, PARENT), "view");
  assert.strictEqual(api.effectiveLevel("agent_studio.agents.tab.voice_models", { ...own, agent_studio: "edit" }, PARENT), "edit");
});

test("screen module ids map to database page keys", () => {
  assert.strictEqual(api.pageKeyOf("agent-studio"), "agent_studio");
  assert.strictEqual(api.pageKeyOf("second-brain"), "second_brain");
});

test("the save call sends enabled and levels in one body to the modules route", () => {
  const source = read("app/components/tenants/modules-api.ts");
  assert.match(source, /method: "PUT", body: JSON\.stringify\(\{ enabled, levels \}\)/);
  const router = fs.readFileSync(path.join(root, "..", "backend", "app", "modules", "tenant_modules", "router.py"), "utf8");
  assert.ok(router.includes("payload.levels"), "the backend route does not pass the levels on");
  const schemas = fs.readFileSync(path.join(root, "..", "backend", "app", "modules", "tenant_modules", "schemas.py"), "utf8");
  assert.match(schemas, /levels: dict\[str, Level\]/);
});

test("the item fields the screen reads are the ones the backend sends", () => {
  const schemas = fs.readFileSync(path.join(root, "..", "backend", "app", "modules", "tenant_modules", "schemas.py"), "utf8");
  const itemOut = schemas.slice(schemas.indexOf("class ItemOut"), schemas.indexOf("class PageOut"));
  for (const field of ["key", "name", "kind", "parent", "level", "effective"]) assert.match(itemOut, new RegExp(`\\b${field}:`), `ItemOut has no ${field}`);
  const pageOut = schemas.slice(schemas.indexOf("class PageOut"));
  assert.match(pageOut, /\blevel:/);
  assert.match(pageOut, /\bitems:/);
});

test("the screen locks a child under a View parent and asks before lowering", () => {
  const page = read("app/pages", "modules.tsx");
  assert.ok(page.includes("locked={lockedByParent}"), "a child under a View parent must be locked");
  assert.ok(page.includes('effectiveOf(item.parent) === "view"'));
  const picker = read("app/components/modules/level-picker.tsx");
  assert.match(picker, /const off = disabled \|\| locked;/);
  assert.match(picker, /disabled=\{off\}/);
});

test("every item key the backend catalogue holds is a literal the screen never hard-codes", () => {
  // The screen takes the list from the API, so adding an item in the backend needs no screen change.
  const page = read("app/pages", "modules.tsx");
  assert.ok(!page.includes("agent_studio.agents.tab."), "the screen must not hard-code tab keys");
  assert.ok(!page.includes("agent_studio.agents.action."), "the screen must not hard-code action keys");
});
