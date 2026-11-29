// Tests of the provider balance rules (app/components/settings/provider-balance.ts), shared by Settings > STT and Settings > TTS. Run with: npm test
// The TypeScript is compiled on the fly. The file under test has no imports.
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { test } = require("node:test");
const Module = require("module");

const root = path.join(__dirname, "..");
const ts = require(path.join(root, "node_modules", "typescript"));
const file = path.join(root, "app/components/settings/provider-balance.ts");
const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const loaded = new Module(file);
loaded.filename = file;
loaded.paths = Module._nodeModulePaths(path.dirname(file));
loaded._compile(compiled, file);
const b = loaded.exports;

const full = (over = {}) => ({ unit: "minutes", value: "5000", paid: "50", currency: "USD", ...over });
const stored = (over = {}) => ({ balance_unit: "minutes", balance_value: "5000.00", amount_paid: "50.00", amount_currency: "USD", balance_updated_at: "2026-11-30T10:00:00Z", ...over });
const text = (p) => (p ? p.text : null);

test("a complete draft has no problem", () => {
  assert.strictEqual(b.balanceProblem(full()), null);
  assert.strictEqual(b.balanceProblem(full({ unit: "credits", value: "0", paid: "0.5", currency: "BDT" })), null);
  assert.strictEqual(b.balanceProblem(full({ value: "999999999999.99" })), null);
});

test("each field is needed, in the order they are shown", () => {
  assert.match(text(b.balanceProblem(b.blankBalance())), /Credits or Minutes/);
  assert.match(text(b.balanceProblem(full({ value: "" }))), /how many credits or minutes/);
  assert.match(text(b.balanceProblem(full({ value: "   " }))), /how many credits or minutes/);
  assert.match(text(b.balanceProblem(full({ paid: "" }))), /amount paid/);
  assert.match(text(b.balanceProblem(full({ currency: "" }))), /currency/);
});

test("numbers use digits and at most two decimals, with no sign, comma or exponent", () => {
  for (const bad of ["-1", "1,000", "1.234", "1e3", "abc", ".5", "5.", "1 000", "1000000000000"]) {
    assert.ok(b.balanceProblem(full({ value: bad })), `value ${bad}`);
    assert.ok(b.balanceProblem(full({ paid: bad })), `paid ${bad}`);
  }
  for (const good of ["0", "1", "10.5", "10.50", "123456789012", "0.01"]) {
    assert.strictEqual(b.balanceProblem(full({ value: good, paid: good })), null, good);
  }
});

test("the request body is trimmed and exists only for a complete draft", () => {
  assert.deepStrictEqual(b.balanceBodyOf(full({ value: " 5000 ", paid: " 50.5 " })), { unit: "minutes", value: "5000", amount_paid: "50.5", currency: "USD" });
  assert.strictEqual(b.balanceBodyOf(full({ currency: "" })), null);
  assert.strictEqual(b.balanceBodyOf(b.blankBalance()), null);
});

test("the draft starts from what the provider holds, and is empty for a provider with no balance", () => {
  assert.deepStrictEqual(b.balanceDraftOf(stored()), { unit: "minutes", value: "5000.00", paid: "50.00", currency: "USD" });
  assert.deepStrictEqual(b.balanceDraftOf(stored({ balance_unit: null, balance_value: null, amount_paid: null, amount_currency: null, balance_updated_at: null })), b.blankBalance());
  assert.deepStrictEqual(b.balanceDraftOf(null), b.blankBalance());
  assert.deepStrictEqual(b.balanceDraftOf(undefined), b.blankBalance());
  // a value the form does not know is not shown as if it were valid
  assert.deepStrictEqual(b.balanceDraftOf(stored({ balance_unit: "tokens" })), b.blankBalance());
  assert.deepStrictEqual(b.balanceDraftOf(stored({ amount_currency: "EUR" })), b.blankBalance());
});

test("a change is noticed by meaning, not by spelling", () => {
  assert.strictEqual(b.balanceChanged(stored(), full({ value: "5000.00", paid: "50.0" })), false);
  assert.strictEqual(b.balanceChanged(stored(), full({ value: "5000", paid: "50" })), false);
  assert.strictEqual(b.balanceChanged(stored(), full({ value: "5001" })), true);
  assert.strictEqual(b.balanceChanged(stored(), full({ paid: "51" })), true);
  assert.strictEqual(b.balanceChanged(stored(), full({ unit: "credits" })), true);
  assert.strictEqual(b.balanceChanged(stored(), full({ currency: "INR" })), true);
  assert.strictEqual(b.balanceChanged(stored(), full({ value: "" })), true);
});

test("for a provider with no balance, any typing counts as a change and an empty draft does not", () => {
  const none = { balance_unit: null, balance_value: null, amount_paid: null, amount_currency: null, balance_updated_at: null };
  assert.strictEqual(b.balanceChanged(none, b.blankBalance()), false);
  assert.strictEqual(b.balanceChanged(none, { ...b.blankBalance(), unit: "credits" }), true);
  assert.strictEqual(b.balanceChanged(none, { ...b.blankBalance(), value: "1" }), true);
  assert.strictEqual(b.balanceChanged(null, full()), true);
});

test("the units and currencies match the backend", () => {
  const read = (rel) => fs.readFileSync(path.join(root, "..", "backend", rel), "utf8");
  for (const kind of ["stt", "tts"]) {
    const schema = read(`app/modules/${kind}/schemas.py`);
    assert.ok(schema.includes('BALANCE_UNITS = ("credits", "minutes")'));
    assert.ok(schema.includes('BALANCE_CURRENCIES = ("USD", "INR", "AED", "BDT")'));
  }
  assert.deepStrictEqual(b.BALANCE_UNITS.map((u) => u.value), ["credits", "minutes"]);
  assert.deepStrictEqual([...b.BALANCE_CURRENCIES], ["USD", "INR", "AED", "BDT"]);
});
