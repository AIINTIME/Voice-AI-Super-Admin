// The Telephony credentials form: an eye on secret fields only, and a Concurrent Calls field (default 3, any whole number from 1 up).
// Source-text checks, like the other tests here. Run with: npm test
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { test } = require("node:test");

const root = path.join(__dirname, "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const row = () => read("app/components/settings/telephony-provider-row.tsx");

test("secret fields get a show and hide eye, plain fields do not", () => {
  const src = row();
  assert.match(src, /import \{ Eye, EyeOff, KeyRound \} from "lucide-react"/);
  assert.match(src, /field\.secret && !revealed\[field\.name\] \? "password" : "text"/);
  assert.match(src, /\{field\.secret && \(\s*<button/);
  assert.match(src, /aria-pressed=\{!!revealed\[field\.name\]\}/);
  assert.match(src, /<EyeOff size=\{16\}/);
  assert.match(src, /<Eye size=\{16\}/);
});

test("the eye never shows a saved secret: values start empty", () => {
  const src = row();
  assert.match(src, /Object\.fromEntries\(specs\.map\(\(f\) => \[f\.name, ""\]\)\)/);
});

test("Concurrent Calls sits between the carrier fields and the Note, with the label and the default of 3", () => {
  const src = row();
  const fields = src.indexOf("specs.map((field)");
  const calls = src.indexOf('"Concurrent Calls"');
  const note = src.indexOf('"Note (optional)"');
  assert.ok(fields > 0 && calls > fields && note > calls);
  assert.match(src, /placeholder="3"/);
  assert.match(src, /replace\(\/\\D\/g, ""\)/);
});

test("a blank number keeps the saved one and a bad number is refused before sending", () => {
  const src = row();
  assert.match(src, /typed === "" \? undefined : Number\(typed\)/);
  assert.match(src, /calls < 1 \|\| calls > CONCURRENT_CALLS_MAX/);
  assert.match(src, /callsChanged \? calls : undefined/);
});

test("the API sends concurrent_calls and the provider type carries it", () => {
  const api = read("app/components/settings/telephony-api.ts");
  assert.match(api, /concurrent_calls: number;/);
  assert.match(api, /concurrent_calls: concurrentCalls/);
  assert.match(api, /CONCURRENT_CALLS_DEFAULT = 3/);
});

test("the numbers match the backend rules", () => {
  const backend = read("..", "backend", "app", "modules", "telephony", "schemas.py");
  assert.match(backend, /CONCURRENT_CALLS_DEFAULT = 3/);
  assert.match(backend, /CONCURRENT_CALLS_MAX = 2_147_483_647/);
  assert.match(backend, /strict=True, ge=1, le=CONCURRENT_CALLS_MAX/);
});
