// Tests of the Tokens page rules for the STT and TTS tabs (app/components/tokens/speech-limits-view.ts). Run with: npm test
// The TypeScript is compiled on the fly. The file under test has no imports.
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { test } = require("node:test");
const Module = require("module");

const root = path.join(__dirname, "..");
const ts = require(path.join(root, "node_modules", "typescript"));
const file = path.join(root, "app/components/tokens/speech-limits-view.ts");
const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const loaded = new Module(file);
loaded.filename = file;
loaded.paths = Module._nodeModulePaths(path.dirname(file));
loaded._compile(compiled, file);
const v = loaded.exports;

const provider = (over = {}) => ({
  provider_id: "deepgram",
  provider_name: "Deepgram",
  enabled: true,
  balance_unit: "minutes",
  balance_value: "500.00",
  account_unit: "minutes",
  account_value: "2000.00",
  given_total: "800.00",
  left: "1200.00",
  ...over,
});
const fmt = (n) => String(n);

test("the saved amounts become a map by provider id, as numbers", () => {
  assert.deepStrictEqual(v.limitsMap([provider(), provider({ provider_id: "sarvam", balance_value: "0.00" })]), { deepgram: 500, sarvam: 0 });
  assert.deepStrictEqual(v.limitsMap([]), {});
});

test("only providers whose amount changed are sent, with the new amount as text", () => {
  const saved = { deepgram: 500, sarvam: 0 };
  assert.deepStrictEqual(v.changedLimits(saved, { ...saved }), {});
  assert.deepStrictEqual(v.changedLimits(saved, { ...saved, deepgram: 700 }), { deepgram: "700" });
  assert.deepStrictEqual(v.changedLimits(saved, { deepgram: 0, sarvam: 12 }), { deepgram: "0", sarvam: "12" });
  assert.strictEqual(v.limitsDirty(saved, { ...saved, deepgram: 700 }), true);
  assert.strictEqual(v.limitsDirty(saved, { ...saved, deepgram: 500 }), false);
});

test("a provider that is not saved for the tenant is never sent, and a missing draft value is not a change", () => {
  const saved = { deepgram: 500 };
  assert.deepStrictEqual(v.changedLimits(saved, { deepgram: 500, other: 5 }), {});
  assert.deepStrictEqual(v.changedLimits(saved, {}), {});
});

test("the box stops at what the tenant already holds plus what is left of the account", () => {
  // The pool is 2000, 800 is given (500 of it to this tenant), 1200 is left: this tenant can go up to 1700.
  assert.strictEqual(v.maxFor(provider()), 1700);
  assert.strictEqual(v.maxFor(provider({ balance_value: "0.00", given_total: "0.00", left: "2000.00" })), 2000);
  assert.strictEqual(v.maxFor(provider({ balance_value: "300.00", left: "0.00" })), 300); // nothing left: it can only keep what it has
  assert.strictEqual(v.maxFor(provider({ balance_value: "10.50", left: "5.40" })), 15); // whole numbers only
});

test("a provider with no balance in Settings accepts nothing", () => {
  assert.strictEqual(v.maxFor(provider({ account_unit: null, account_value: null, left: null })), 0);
  assert.strictEqual(v.poolNote(provider({ account_unit: null, account_value: null, left: null }), fmt), "");
});

test("the arrow step is coarser for a bigger pool", () => {
  assert.deepStrictEqual([0, 999, 1000, 9999, 10000, 99999, 100000, 5_000_000].map(v.stepFor), [1, 1, 10, 10, 100, 100, 1000, 1000]);
});

test("the note under a provider says the account, what is given and what is left", () => {
  assert.strictEqual(v.poolNote(provider(), fmt), "2000 minutes in the account · 800 given · 1200 left");
  assert.strictEqual(v.poolNote(provider({ account_unit: "credits", account_value: "50.00", given_total: "50.00", left: "0.00" }), fmt), "50 credits in the account · 50 given · 0 left");
});

test("minutes and credits have their own totals and are never added together", () => {
  const list = [provider(), provider({ provider_id: "sarvam", account_unit: "credits", balance_unit: "credits" }), provider({ provider_id: "cartesia" })];
  const draft = { deepgram: 100, sarvam: 40, cartesia: 7 };
  assert.deepStrictEqual(v.totalsByUnit(list, draft), { minutes: 107, credits: 40 });
  assert.deepStrictEqual(v.totalsByUnit([provider({ account_unit: null, balance_unit: null })], { deepgram: 5 }), { minutes: 0, credits: 0 });
  assert.strictEqual(v.providersWithAmount(list, draft), 3);
  assert.strictEqual(v.providersWithAmount(list, { deepgram: 0 }), 0);
});

test("the request body shape matches what the backend accepts", () => {
  const backend = (rel) => fs.readFileSync(path.join(root, "..", "backend", rel), "utf8");
  for (const kind of ["stt", "tts"]) {
    const schema = backend(`app/modules/${kind}_allocations/schemas.py`);
    assert.ok(schema.includes("class LimitsSave"));
    assert.ok(schema.includes("decimal_places=2"));
  }
});
