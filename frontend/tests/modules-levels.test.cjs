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
  const card = read("app/components/modules/module-card.tsx");
  const page = read("app/pages", "modules.tsx");
  // A tab or button is locked by its sub-page (the page decides), a sub-page by its module (the sub-page card decides).
  assert.ok(page.includes("locked={lockedByParent}"), "a button or tab under a View sub-page must be locked");
  assert.ok(page.includes('effectiveOf(item.parent) === "view"'));
  assert.ok(card.includes("locked={subPageLocked}"), "a sub-page under a View module must be locked");
  assert.ok(card.includes('effectiveOf(subPage.parent) === "view"'));
  const picker = read("app/components/modules/level-picker.tsx");
  assert.match(picker, /const off = disabled \|\| locked;/);
  assert.match(picker, /disabled=\{off\}/);
  assert.ok(page.includes("lowered.length === 0") || page.includes("lowered.length > 0"), "lowering must still ask first");
});

const ITEM = (key, kind, parent, name = key) => ({ key, name, kind, parent, level: "edit", effective: "edit" });
const STUDIO = [
  ITEM("agent_studio.agents", "sub_page", "agent_studio"),
  ITEM("agent_studio.tools", "sub_page", "agent_studio"),
  ITEM("agent_studio.knowledge_base", "sub_page", "agent_studio"),
  ITEM("agent_studio.regression_tests", "sub_page", "agent_studio"),
  ITEM("agent_studio.agents.tab.voice_models", "tab", "agent_studio.agents"),
  ITEM("agent_studio.agents.action.publish", "action", "agent_studio.agents"),
  ITEM("agent_studio.agents.action.new_agent", "action", "agent_studio.agents"),
  ITEM("agent_studio.tools.action.delete_tool", "action", "agent_studio.tools"),
  ITEM("agent_studio.tools.action.new_tool", "action", "agent_studio.tools"),
  ITEM("agent_studio.knowledge_base.action.upload_documents", "action", "agent_studio.knowledge_base"),
  ITEM("agent_studio.regression_tests.action.run_suite", "action", "agent_studio.regression_tests"),
];

test("the items are grouped under their own sub-page, in the order the server sent them", () => {
  const { groups, orphans } = api.groupBySubPage(STUDIO);
  assert.deepStrictEqual(groups.map((g) => g.subPage.key), ["agent_studio.agents", "agent_studio.tools", "agent_studio.knowledge_base", "agent_studio.regression_tests"]);
  assert.deepStrictEqual(orphans, []);
  const [agents, tools, kb, regression] = groups;
  assert.deepStrictEqual(agents.tabs.map((i) => i.key), ["agent_studio.agents.tab.voice_models"]);
  assert.deepStrictEqual(agents.actions.map((i) => i.key), ["agent_studio.agents.action.publish", "agent_studio.agents.action.new_agent"]);
  assert.deepStrictEqual(tools.tabs, []); // a group with no tabs has no Tabs list
  assert.deepStrictEqual(tools.actions.map((i) => i.key), ["agent_studio.tools.action.delete_tool", "agent_studio.tools.action.new_tool"]);
  assert.deepStrictEqual(kb.actions.map((i) => i.key), ["agent_studio.knowledge_base.action.upload_documents"]);
  assert.deepStrictEqual(regression.actions.map((i) => i.key), ["agent_studio.regression_tests.action.run_suite"]);
  // every item lands in exactly one place
  const placed = groups.flatMap((g) => [g.subPage, ...g.tabs, ...g.actions]);
  assert.strictEqual(placed.length, STUDIO.length);
});

test("a button whose sub-page is not in the list is not lost", () => {
  const stray = ITEM("agent_studio.other.action.go", "action", "agent_studio.other");
  const { groups, orphans } = api.groupBySubPage([...STUDIO, stray]);
  assert.strictEqual(groups.length, 4);
  assert.deepStrictEqual(orphans, [stray]);
  assert.deepStrictEqual(api.groupBySubPage([]), { groups: [], orphans: [] });
});

test("a View sub-page applies View to its own buttons and to no other sub-page's", () => {
  const parentOf = Object.fromEntries(STUDIO.map((i) => [i.key, i.parent]));
  const own = { "agent_studio.tools": "view" };
  assert.strictEqual(api.effectiveLevel("agent_studio.tools.action.delete_tool", own, parentOf), "view");
  assert.strictEqual(api.effectiveLevel("agent_studio.tools.action.new_tool", own, parentOf), "view");
  assert.strictEqual(api.effectiveLevel("agent_studio.knowledge_base.action.upload_documents", own, parentOf), "edit");
  assert.strictEqual(api.effectiveLevel("agent_studio.agents.action.publish", own, parentOf), "edit");
});

test("the sub-page card shows the count, starts closed, and counts Tabs and Buttons only when it has them", () => {
  const card = read("app/components/modules/module-card.tsx");
  const page = read("app/pages", "modules.tsx");
  assert.match(page, /const \[openSubPage, setOpenSubPage\] = useState<string \| null>\(null\)/, "no sub-page may start open");
  assert.ok(card.includes("onOpen"), "the sub-page card must open its own tabs and buttons");
  assert.ok(card.includes('aria-label={`${t("superAdmin.modules.open", "Open")} ${subPage.name}`}'), "the arrow must be a labelled control");
  assert.ok(card.includes('"at View"'), "the card must show how many are at View");
  assert.ok(card.includes("tabs.length > 0 ?") && card.includes("actions.length > 0 ?"), "Tabs and Buttons are counted only when there are some");
  assert.ok(card.includes("const expandable = children.length > 0;"), "a sub-page with nothing under it has nothing to open");
  assert.ok(card.includes("expandable && ("), "a sub-page with nothing under it has no arrow");
});

test("every item key the backend catalogue holds is a literal the screen never hard-codes", () => {
  // The screen takes the list from the API, so adding an item in the backend needs no screen change.
  const page = read("app/pages", "modules.tsx");
  assert.ok(!page.includes("agent_studio.agents.tab."), "the screen must not hard-code tab keys");
  assert.ok(!page.includes("agent_studio.agents.action."), "the screen must not hard-code action keys");
});
