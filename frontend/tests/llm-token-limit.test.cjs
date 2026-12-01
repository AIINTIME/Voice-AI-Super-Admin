// Tests of the Token limit field of the Add and Edit LLM form (app/components/settings/llm-token-limit.ts). Run with: npm test
// The TypeScript is compiled on the fly. The file under test has no imports.
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { test } = require("node:test");
const Module = require("module");

const root = path.join(__dirname, "..");
const ts = require(path.join(root, "node_modules", "typescript"));
const file = path.join(root, "app/components/settings/llm-token-limit.ts");
const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const loaded = new Module(file);
loaded.filename = file;
loaded.paths = Module._nodeModulePaths(path.dirname(file));
loaded._compile(compiled, file);
const v = loaded.exports;

test("what is typed becomes a whole number; commas and spaces are ignored", () => {
  assert.deepStrictEqual(v.parseTokenLimit("10000000"), { ok: true, value: 10_000_000 });
  assert.deepStrictEqual(v.parseTokenLimit(" 10,000,000 "), { ok: true, value: 10_000_000 });
  assert.deepStrictEqual(v.parseTokenLimit("1 000 000"), { ok: true, value: 1_000_000 });
  assert.deepStrictEqual(v.parseTokenLimit("0"), { ok: true, value: 0 });
  assert.deepStrictEqual(v.parseTokenLimit("007"), { ok: true, value: 7 });
});

test("empty, a decimal, a sign, letters and a huge number are told apart", () => {
  assert.deepStrictEqual(v.parseTokenLimit(""), { ok: false, problem: "empty" });
  assert.deepStrictEqual(v.parseTokenLimit("  , "), { ok: false, problem: "empty" });
  for (const text of ["1.5", "10.", "-5", "+5", "1e6", "ten", "5 tokens", "0x10"]) assert.deepStrictEqual(v.parseTokenLimit(text), { ok: false, problem: "format" }, text);
  assert.deepStrictEqual(v.parseTokenLimit("9007199254740993"), { ok: false, problem: "big" });
  assert.deepStrictEqual(v.parseTokenLimit("9007199254740991"), { ok: true, value: Number.MAX_SAFE_INTEGER });
});

test("a new provider needs the limit; an existing one may leave the box empty", () => {
  assert.strictEqual(v.tokenLimitProblem("", true), "empty");
  assert.strictEqual(v.tokenLimitProblem("", false), null);
  assert.strictEqual(v.tokenLimitProblem("5000", true), null);
  assert.strictEqual(v.tokenLimitProblem("5.5", false), "format");
  assert.strictEqual(v.tokenLimitProblem("99999999999999999999", false), "big");
});

test("adding sends the number, or nothing when the box is empty or wrong", () => {
  assert.strictEqual(v.tokenLimitForNew("10,000"), 10_000);
  assert.strictEqual(v.tokenLimitForNew(""), undefined);
  assert.strictEqual(v.tokenLimitForNew("x"), undefined);
  assert.strictEqual(v.tokenLimitForNew("0"), 0);
});

test("editing sends the number only when it differs from the saved one", () => {
  assert.strictEqual(v.tokenLimitForEdit("20000", 10_000), 20_000);
  assert.strictEqual(v.tokenLimitForEdit("10,000", 10_000), undefined); // the same number, typed with a comma
  assert.strictEqual(v.tokenLimitForEdit("", 10_000), undefined);
  assert.strictEqual(v.tokenLimitForEdit("5", null), 5);
  assert.strictEqual(v.tokenLimitForEdit("0", 10_000), 0); // zero is a real number
  assert.strictEqual(v.tokenLimitForEdit("abc", 10_000), undefined);
});

test("a saved limit fills the box as a plain number, and nothing saved leaves it empty", () => {
  assert.strictEqual(v.limitText(10_000_000), "10000000");
  assert.strictEqual(v.limitText(0), "0");
  assert.strictEqual(v.limitText(null), "");
  assert.strictEqual(v.limitText(undefined), "");
  assert.strictEqual(v.formatLimit(10_000_000, "en-IN"), "1,00,00,000");
});

test("the request fields match what the backend accepts", () => {
  // The files can have Windows line endings.
  const schema = fs.readFileSync(path.join(root, "..", "backend", "app", "modules", "llm_registry", "schemas.py"), "utf8").replace(/\r\n/g, "\n");
  const api = fs.readFileSync(path.join(root, "app", "components", "settings", "llm-providers-api.ts"), "utf8").replace(/\r\n/g, "\n");
  for (const klass of ["SetupNewProvider", "SetupProviderEdit"]) {
    const body = new RegExp(`class ${klass}\\(BaseModel\\):[\\s\\S]*?\\n\\n\\n`).exec(schema)[0];
    assert.ok(body.includes("token_limit: int | None"), klass);
  }
  assert.ok(/provider\?: \{[^}]*token_limit\?: number/.test(api));
  assert.ok(/provider_edit\?: \{[^}]*token_limit\?: number/.test(api));
  assert.ok(/token_limit: number \| null;/.test(api)); // the provider reply
});
