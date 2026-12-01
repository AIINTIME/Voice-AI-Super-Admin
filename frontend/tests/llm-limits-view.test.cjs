// Tests of the Tokens page rules for the LLMs tab (app/components/tokens/llm-limits-view.ts). Run with: npm test
// The TypeScript is compiled on the fly. The file under test imports only types, so nothing else is needed.
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { test } = require("node:test");
const Module = require("module");

const root = path.join(__dirname, "..");
const ts = require(path.join(root, "node_modules", "typescript"));
const file = path.join(root, "app/components/tokens/llm-limits-view.ts");
const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const loaded = new Module(file);
loaded.filename = file;
loaded.paths = Module._nodeModulePaths(path.dirname(file));
loaded._compile(compiled, file);
const v = loaded.exports;

const providers = [
  { provider_id: "openai", token_limit: 1_000_000 },
  { provider_id: "google", token_limit: 750_000 },
  { provider_id: "groq", token_limit: 0 },
];

test("the saved numbers become a map by provider id", () => {
  assert.deepStrictEqual(v.limitsMap(providers), { openai: 1_000_000, google: 750_000, groq: 0 });
  assert.deepStrictEqual(v.limitsMap([]), {});
});

test("only providers whose number changed are sent, with the new number", () => {
  const saved = v.limitsMap(providers);
  assert.deepStrictEqual(v.changedLimits(saved, { ...saved }), {});
  assert.deepStrictEqual(v.changedLimits(saved, { ...saved, google: 800_000 }), { google: 800_000 });
  assert.deepStrictEqual(v.changedLimits(saved, { ...saved, openai: 0, groq: 50_000 }), { openai: 0, groq: 50_000 });
});

test("a number set back to the saved value is not a change", () => {
  const saved = v.limitsMap(providers);
  assert.strictEqual(v.limitsDirty(saved, { ...saved, google: 1 }), true);
  assert.strictEqual(v.limitsDirty(saved, { ...saved, google: saved.google }), false);
});

test("a provider that is not saved for the tenant is never sent, even if the draft has it", () => {
  const saved = v.limitsMap(providers);
  assert.deepStrictEqual(v.changedLimits(saved, { ...saved, anthropic: 5 }), {});
});

test("a missing draft value is not a change (the draft starts as the saved numbers)", () => {
  const saved = v.limitsMap(providers);
  assert.deepStrictEqual(v.changedLimits(saved, { openai: 1_000_000 }), {});
});

test("zero is a real number and a real change", () => {
  const saved = v.limitsMap(providers);
  assert.deepStrictEqual(v.changedLimits(saved, { ...saved, openai: 0 }), { openai: 0 });
});

test("the total and the count of providers with a number come from the draft", () => {
  const ids = providers.map((p) => p.provider_id);
  const draft = v.limitsMap(providers);
  assert.strictEqual(v.totalLimit(draft, ids), 1_750_000);
  assert.strictEqual(v.providersWithLimit(draft, ids), 2);
  assert.strictEqual(v.totalLimit({ ...draft, groq: 10 }, ids), 1_750_010);
  assert.strictEqual(v.providersWithLimit({ ...draft, groq: 10 }, ids), 3);
  assert.strictEqual(v.totalLimit({}, ids), 0);
});

test("the box takes whole numbers, 0 or more", () => {
  for (const ok of [0, 1, 50_000, 10_000_000, 2 ** 52]) assert.strictEqual(v.validLimit(ok), true, String(ok));
  for (const bad of [-1, 1.5, NaN, Infinity, 2 ** 60]) assert.strictEqual(v.validLimit(bad), false, String(bad));
});

const limit = (over = {}) => ({ token_limit: 500_000, account_limit: 2_000_000, given_total: 800_000, left: 1_200_000, ...over });
const fmt = (n) => String(n);

test("the box stops at what the tenant holds plus what is left of the provider's limit", () => {
  // The limit is 2,000,000, 800,000 is given (500,000 of it to this tenant), 1,200,000 is left: this tenant can go up to 1,700,000.
  assert.strictEqual(v.maxFor(limit()), 1_700_000);
  assert.strictEqual(v.maxFor(limit({ token_limit: 0, given_total: 0, left: 2_000_000 })), 2_000_000);
  assert.strictEqual(v.maxFor(limit({ left: 0 })), 500_000); // nothing left: it can only keep what it has
});

test("a provider with no limit in Settings accepts nothing", () => {
  assert.strictEqual(v.maxFor(limit({ account_limit: null, left: null })), 0);
  assert.strictEqual(v.poolNote(limit({ account_limit: null, left: null }), fmt), "");
});

test("the arrow step follows the size of the box", () => {
  assert.deepStrictEqual([0, 999, 1000, 9999, 10_000, 1_700_000, 10_000_000, 5_000_000_000].map(v.stepFor), [1, 1, 10, 10, 100, 10_000, 100_000, 10_000_000]);
  assert.strictEqual(v.stepFor(NaN), 1);
});

test("the note under a provider says the limit, what is given and what is left", () => {
  assert.strictEqual(v.poolNote(limit(), fmt), "2000000 tokens in the account · 800000 given · 1200000 left");
});

test("the numbers the screen reads exist in the backend reply", () => {
  const schema = fs.readFileSync(path.join(root, "..", "backend", "app", "modules", "llm_allocations", "schemas.py"), "utf8");
  for (const field of ["account_limit", "given_total", "left"]) assert.ok(new RegExp(`^    ${field}:`, "m").test(schema), field);
});
