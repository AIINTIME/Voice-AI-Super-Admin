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

test("the box takes whole numbers from 0 to the maximum", () => {
  for (const ok of [0, 1, 50_000, 10_000_000]) assert.strictEqual(v.validLimit(ok), true, String(ok));
  for (const bad of [-1, 1.5, 10_000_001, NaN, Infinity, 2 ** 60]) assert.strictEqual(v.validLimit(bad), false, String(bad));
});

test("the screen limits match what the sample page used and what the backend allows", () => {
  assert.strictEqual(v.MAX_LLM_TOKENS, 10_000_000);
  assert.strictEqual(v.LLM_TOKEN_STEP, 50_000);
  const schema = fs.readFileSync(path.join(root, "..", "backend", "app", "modules", "llm_allocations", "schemas.py"), "utf8");
  const backendMax = Number(/MAX_TOKEN_LIMIT = ([\d_]+)/.exec(schema)[1].replace(/_/g, ""));
  assert.ok(v.MAX_LLM_TOKENS <= backendMax);
});
