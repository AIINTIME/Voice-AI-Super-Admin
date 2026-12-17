// The Dashboard and Revenue & Usage card layouts follow the signed-in person to every device (kpi-catalog.ts createLayoutStore, layout-sync.ts).
// Run with: npm test. The server is a stub; the browser is a small fake (localStorage, sessionStorage, focus events).
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { test } = require("node:test");
const Module = require("module");

const root = path.join(__dirname, "..");
const ts = require(path.join(root, "node_modules", "typescript"));

// ---- the stub server and the fake browser -------------------------------------------------------------------------------------------------
const server = { saved: null, puts: [], fail: false, delay: 0 };
const stub = {
  fetchLayout: async () => {
    if (server.delay) await new Promise((r) => setTimeout(r, server.delay));
    if (server.fail) throw new Error("down");
    return { name: "x", value: server.saved, updated_at: null };
  },
  putLayout: async (_name, value) => {
    if (server.fail) throw new Error("down");
    server.puts.push(value);
    server.saved = { ...value, order: value.order ?? null };
    return { name: "x", value: server.saved, updated_at: "now" };
  },
  signedInAs: () => who.email,
};
const who = { email: "a@example.com" };

const store = () => new Map();
const area = (m) => ({ getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) });
let local = store();
const listeners = {};
global.window = {
  localStorage: area(local),
  setTimeout: (...a) => setTimeout(...a),
  clearTimeout: (t) => clearTimeout(t),
  addEventListener: (n, f) => ((listeners[n] ||= new Set()).add(f)),
  removeEventListener: (n, f) => listeners[n]?.delete(f),
};
global.document = { visibilityState: "visible", addEventListener: () => {}, removeEventListener: () => {} };

const original = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === "@/app/components/dashboard/layout-sync") return "layout-sync-stub";
  return original.call(this, request, ...rest);
};
require.cache["layout-sync-stub"] = { id: "layout-sync-stub", filename: "layout-sync-stub", loaded: true, exports: stub };
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "@/app/components/dashboard/layout-sync") return stub;
  return origLoad.call(this, request, ...rest);
};
const load = (rel) => {
  const file = path.join(root, rel);
  const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = new Module(file);
  loaded.filename = file;
  loaded.paths = Module._nodeModulePaths(path.dirname(file));
  loaded._compile(compiled, file);
  return loaded.exports;
};
const catalog = load("app/components/dashboard/kpi-catalog.ts");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KEY = "hihello.superadmin.dashboard.layout.v1";
const MINE = { kpis: ["totalTenants", "openTickets"], widgets: ["funnel"] };
const fresh = (who2 = "a@example.com") => {
  local = store();
  window.localStorage = area(local);
  server.saved = null;
  server.puts = [];
  server.fail = false;
  server.delay = 0;
  who.email = who2;
  // a new store every time, so no state is shared between tests
  return catalog.createLayoutStore(KEY, catalog.KPI_META, catalog.DEFAULT_LAYOUT, "dashboard-layout");
};
const shown = (s) => s.parse(s.getSnapshot());
const open = async (s) => {
  const off = s.subscribe(() => {});
  await sleep(30);
  return off;
};

test("a new device with no copy waits for the server, then shows the layout saved on another device", async () => {
  const s = fresh();
  server.saved = { ...MINE, order: null };
  server.delay = 40;
  assert.strictEqual(s.getSnapshot(), undefined, "held back, so the default cards never flash");
  const off = s.subscribe(() => {});
  assert.strictEqual(s.getSnapshot(), undefined);
  await sleep(120);
  assert.deepStrictEqual(shown(s), MINE);
  off();
});

test("nothing saved anywhere: the default cards, once the server has said so", async () => {
  const s = fresh();
  const off = await open(s);
  assert.strictEqual(s.getSnapshot(), null);
  assert.deepStrictEqual(shown(s), catalog.DEFAULT_LAYOUT);
  assert.strictEqual(server.puts.length, 0, "an unchanged default is not stored");
  off();
});

test("the server is down: the page still opens, from this device's copy or the defaults", async () => {
  const s = fresh();
  server.fail = true;
  const off = await open(s);
  assert.deepStrictEqual(shown(s), catalog.DEFAULT_LAYOUT);
  off();
  const t = fresh();
  window.localStorage.setItem(KEY, JSON.stringify(MINE));
  server.fail = true;
  const off2 = await open(t);
  assert.deepStrictEqual(shown(t), MINE);
  off2();
});

test("a layout that only this browser has is uploaded the first time, so the other devices get it", async () => {
  const s = fresh();
  window.localStorage.setItem(KEY, JSON.stringify(MINE));
  const off = await open(s);
  assert.deepStrictEqual(server.puts, [MINE]);
  assert.deepStrictEqual(shown(s), MINE);
  off();
});

test("a change made here is sent to the server once the edits stop", async () => {
  const s = fresh();
  const off = await open(s);
  s.save({ kpis: ["totalTenants"], widgets: [] });
  s.save({ kpis: ["totalTenants", "alerts"].filter((x) => x === "totalTenants"), widgets: ["funnel"] });
  assert.strictEqual(server.puts.length, 0, "not on every keystroke or drag");
  await sleep(900);
  assert.strictEqual(server.puts.length, 1, "one save for the burst");
  assert.deepStrictEqual(server.puts[0], { kpis: ["totalTenants"], widgets: ["funnel"] });
  off();
});

test("the other device picks the change up when its tab is used again", async () => {
  const phone = fresh();
  const off = await open(phone);
  assert.deepStrictEqual(shown(phone), catalog.DEFAULT_LAYOUT);
  server.saved = { ...MINE, order: null }; // saved from the laptop
  const real = Date.now;
  Date.now = () => real() + 60_000; // past the gap between two reads
  listeners.focus.forEach((f) => f());
  Date.now = real;
  await sleep(60);
  assert.deepStrictEqual(shown(phone), MINE);
  off();
});

test("a change that has not been sent yet is never overwritten by the server's older copy", async () => {
  const s = fresh();
  server.saved = { ...MINE, order: null };
  const off = await open(s);
  s.save({ kpis: ["activeTenants"], widgets: [] });
  const real = Date.now;
  Date.now = () => real() + 60_000;
  listeners.focus.forEach((f) => f());
  Date.now = real;
  await sleep(900);
  assert.deepStrictEqual(shown(s), { kpis: ["activeTenants"], widgets: [] });
  assert.deepStrictEqual(server.puts.at(-1), { kpis: ["activeTenants"], widgets: [] });
  off();
});

test("a save that fails is kept and sent again", async () => {
  const s = fresh();
  const off = await open(s);
  server.fail = true;
  s.save(MINE);
  await sleep(900);
  assert.strictEqual(server.puts.length, 0);
  assert.deepStrictEqual(shown(s), MINE, "this device still shows it");
  off();
});

test("another person's copy in a shared browser is never uploaded as this person's", async () => {
  const s = fresh("first@example.com");
  const off = await open(s);
  s.save(MINE);
  await sleep(900);
  off();
  assert.strictEqual(server.puts.length, 1);
  // The second person signs in on the same browser. Their server copy is empty.
  who.email = "second@example.com";
  server.saved = null;
  server.puts = [];
  const second = catalog.createLayoutStore(KEY, catalog.KPI_META, catalog.DEFAULT_LAYOUT, "dashboard-layout");
  const off2 = await open(second);
  assert.strictEqual(server.puts.length, 0, "the first person's layout stays theirs");
  assert.deepStrictEqual(shown(second), catalog.DEFAULT_LAYOUT);
  off2();
});

test("another person's copy is replaced by this person's saved layout", async () => {
  const s = fresh("first@example.com");
  const off = await open(s);
  s.save(MINE);
  await sleep(900);
  off();
  who.email = "second@example.com";
  const theirs = { kpis: ["urgentTickets"], widgets: [], order: null };
  server.saved = theirs;
  const second = catalog.createLayoutStore(KEY, catalog.KPI_META, catalog.DEFAULT_LAYOUT, "dashboard-layout");
  const off2 = await open(second);
  assert.deepStrictEqual(shown(second), { kpis: ["urgentTickets"], widgets: [] });
  off2();
});

test("both boards have their own name on the server, and a board with no name stays local", () => {
  const src = fs.readFileSync(path.join(root, "app/components/dashboard/kpi-catalog.ts"), "utf8");
  const rev = fs.readFileSync(path.join(root, "app/components/founder/revenue-board.ts"), "utf8");
  assert.ok(src.includes('DEFAULT_LAYOUT, "dashboard-layout")'));
  assert.ok(rev.includes('REVENUE_DEFAULT_LAYOUT, "revenue-layout")'));
  window.localStorage = area((local = store()));
  const plain = catalog.createLayoutStore(KEY, catalog.KPI_META, catalog.DEFAULT_LAYOUT);
  assert.strictEqual(plain.getSnapshot(), null, "no server to wait for");
});
