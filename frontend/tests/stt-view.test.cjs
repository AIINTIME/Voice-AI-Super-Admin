// Tests of the Settings > STT rules (app/components/settings/stt-view.ts). Run with: npm test
// The TypeScript is compiled on the fly. The file under test imports only types, so nothing else is needed.
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { test } = require("node:test");
const Module = require("module");

const root = path.join(__dirname, "..");
const ts = require(path.join(root, "node_modules", "typescript"));
const file = path.join(root, "app/components/settings/stt-view.ts");
const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const loaded = new Module(file);
loaded.filename = file;
loaded.paths = Module._nodeModulePaths(path.dirname(file));
loaded._compile(compiled, file);
const v = loaded.exports;

const backend = path.join(root, "..", "backend");
const read = (rel) => fs.readFileSync(path.join(backend, rel), "utf8");

const KEY = "k".repeat(20);
const row = (code = "", key = "r") => ({ key, code });
const card = (over = {}) => ({ key: "c", versionId: null, name: "", code: null, rows: [row()], ...over });
const provider = (over = {}) => ({ id: "p1", display_name: "Deepgram", is_active: true, has_credential: true, ...over });
const version = (id, over = {}) => ({ id, display_name: `Version ${id}`, version_code: `code-${id}`, ...over });
const state = (over = {}) => ({ providerName: "", existing: null, apiKey: "", cards: [card()], ...over });
const problem = (over) => v.formProblem(state(over));
const text = (p) => (p ? p.text : null);
const draft = (over = {}) => ({ is_active: false, is_deprecated: false, deleted: false, ...over });

// ---------------------------------------------------------------- what the backend defines
test("the placeholder texts, the patterns and the key length are the backend's", () => {
  const schemas = read("app/modules/stt/schemas.py");
  assert.strictEqual(schemas.match(/NO_MODEL = "([^"]+)"/)[1], v.NO_MODEL);
  assert.strictEqual(schemas.match(/NO_VERSION = "([^"]+)"/)[1], v.NO_VERSION);
  assert.strictEqual(schemas.match(/MODEL_CODE_PATTERN = r"([^"]+)"/)[1], v.MODEL_CODE_PATTERN.source);
  assert.strictEqual(schemas.match(/VERSION_CODE_PATTERN = r"([^"]+)"/)[1], v.VERSION_CODE_PATTERN.source);
  assert.strictEqual(v.NO_MODEL, "no model provided");
  assert.strictEqual(v.NO_VERSION, "no version provided");
  assert.strictEqual(v.MIN_KEY, 8);
});

test("a name becomes the same slug as in the backend (shared examples)", () => {
  const vectors = JSON.parse(fs.readFileSync(path.join(__dirname, "provider-name-vectors.json"), "utf8"));
  assert.ok(vectors.length >= 10);
  for (const { name, slug } of vectors) assert.strictEqual(v.slugify(v.tidyName(name)), slug, JSON.stringify(name));
});

test("a suggested version code joins the provider and version names, 50 characters at most", () => {
  assert.strictEqual(v.suggestVersionCode("OpenAI", "GPT-4o Transcribe"), "openai-gpt-4o-transcribe");
  assert.strictEqual(v.suggestVersionCode("  Open   AI ", " GPT Transcribe "), "open-ai-gpt-transcribe");
  assert.strictEqual(v.suggestVersionCode("!!", "Turbo"), "turbo", "a provider name with nothing to make a code of leaves the version alone");
  assert.strictEqual(v.suggestVersionCode("OpenAI", "!!"), "openai-version");
  const long = v.suggestVersionCode("x".repeat(40), "y".repeat(40));
  assert.ok(long.length <= 50 && v.VERSION_CODE_PATTERN.test(long), long);
});

// ----------------------------------------------------------------------- badges
test("a provider shows only whether a key is saved, never whether it works", () => {
  assert.deepStrictEqual([v.keyBadge({ has_credential: true }).tone, v.keyBadge({ has_credential: true }).text], ["success", "Key saved"]);
  assert.deepStrictEqual([v.keyBadge({ has_credential: false }).tone, v.keyBadge({ has_credential: false }).text], ["warning", "No key"]);
  for (const b of [v.keyBadge({ has_credential: true }), v.keyBadge({ has_credential: false })]) assert.ok(!/valid|verified|rejected|credit/i.test(b.text), b.text);
});

test("a provider can be switched on only with a key", () => {
  assert.strictEqual(v.switchOnBlock({ has_credential: true }), null);
  assert.match(v.switchOnBlock({ has_credential: false }).text, /API key/);
});

// ------------------------------------------------------------------------ models
test("the placeholders read as sentences, other names as they are", () => {
  assert.strictEqual(v.modelLabel({ model_code: "no model provided", display_name: "no model provided" }), "No model provided");
  assert.strictEqual(v.modelLabel({ model_code: "nova-3", display_name: "Nova 3" }), "Nova 3");
  assert.strictEqual(v.versionLabel({ display_name: "no version provided" }), "No version provided");
  assert.strictEqual(v.versionLabel({ display_name: "GPT Transcribe" }), "GPT Transcribe");
});

test("only a deprecated model cannot be switched on", () => {
  assert.strictEqual(v.modelSwitchOn({ is_deprecated: false }).ok, true);
  const refused = v.modelSwitchOn({ is_deprecated: true });
  assert.ok(!refused.ok && /deprecated/.test(refused.reason.text));
});

test("notes on a model that is not ready", () => {
  const model = (over) => ({ is_active: true, is_deprecated: false, provider_is_active: true, is_globally_available: true, ...over });
  const notes = (over) => v.modelNotes(model(over)).map((n) => n.text);
  assert.deepStrictEqual(notes({}), []);
  assert.deepStrictEqual(notes({ provider_is_active: false }), ["Provider is off"]);
  assert.deepStrictEqual(notes({ is_deprecated: true }), ["Deprecated"]);
  assert.deepStrictEqual(notes({ is_active: false }), ["Model is off in Settings"]);
  assert.deepStrictEqual(notes({ is_globally_available: false }), ["Not ready"]);
  assert.deepStrictEqual(notes({ provider_is_active: false, is_deprecated: true, is_active: false }), ["Deprecated", "Provider is off", "Model is off in Settings"]);
});

// ------------------------------------------------------------------------- the form
test("Add: a new provider needs a name and a key, and versions and model names are optional", () => {
  assert.match(text(problem({ apiKey: KEY })), /provider name/);
  assert.match(text(problem({ providerName: "OpenAI" })), /Enter the API key/);
  assert.strictEqual(problem({ providerName: "OpenAI", apiKey: KEY }), null, "no version and no model name is fine");
  assert.strictEqual(problem({ providerName: "OpenAI", apiKey: KEY, cards: [card({ rows: [row("whisper-1")] })] }), null);
  assert.strictEqual(problem({ providerName: "OpenAI", apiKey: KEY, cards: [card({ rows: [row("  ")] })] }), null, "a blank row is not a model");
});

test("a provider name needs something in it and at most 100 characters, but no letters in particular", () => {
  assert.match(text(problem({ providerName: "   ", apiKey: KEY })), /provider name/);
  assert.match(text(problem({ providerName: "x".repeat(101), apiKey: KEY })), /at most 100/);
  for (const ok of ["x".repeat(100), "A", "!!", "Ñandú"]) assert.strictEqual(problem({ providerName: ok, apiKey: KEY }), null, ok);
});

test("the key must look like a key, but is never tested", () => {
  for (const bad of ["short", "has a space in it", "1234567"]) assert.match(text(problem({ providerName: "P1", apiKey: bad })), /8 characters/, bad);
  assert.strictEqual(problem({ providerName: "P1", apiKey: "12345678" }), null);
  assert.strictEqual(problem({ providerName: "P1", apiKey: `  ${KEY}  ` }), null, "outer spaces are trimmed");
  assert.strictEqual(problem({ providerName: "P1", apiKey: "definitely-not-a-real-key" }), null, "a made-up key is accepted: nothing checks it");
});

test("model names use the allowed characters only", () => {
  const ok = ["whisper-1", "nova-3", "saaras:v4", "ft:gpt/x@1", "a", "inworld/inworld-stt-1", "Model_A.1"];
  for (const good of ok) assert.strictEqual(problem({ providerName: "P1", apiKey: KEY, cards: [card({ rows: [row(good)] })] }), null, good);
  for (const bad of ["has space", "-leading", 'q"uote', "semi;colon", "x".repeat(151), "emoji☃", "no model provided"]) {
    assert.match(text(problem({ providerName: "P1", apiKey: KEY, cards: [card({ rows: [row(bad)] })] })), /A model name uses/, bad);
  }
});

test("the same model name twice is a problem, even across two versions; another case is not", () => {
  const dup = [card({ key: "a", name: "A", rows: [row("m", "1")] }), card({ key: "b", name: "B", rows: [row("m", "2")] })];
  assert.match(text(problem({ providerName: "P1", apiKey: KEY, cards: dup })), /twice/);
  const cases = [card({ key: "a", name: "A", rows: [row("m", "1")] }), card({ key: "b", name: "B", rows: [row("M", "2")] })];
  assert.strictEqual(problem({ providerName: "P1", apiKey: KEY, cards: cases }), null);
});

test("an existing provider with a key needs something to save", () => {
  const existing = provider();
  assert.match(text(problem({ existing })), /nothing to save/);
  assert.strictEqual(problem({ existing, cards: [card({ rows: [row("nova-3")] })] }), null);
  assert.strictEqual(problem({ existing, apiKey: KEY }), null);
  assert.strictEqual(problem({ existing, apiKey: KEY, providerName: "ignored" }), null, "the typed name is ignored for an existing provider");
});

test("a staged change or a staged key removal counts as something to save", () => {
  const existing = provider();
  assert.strictEqual(problem({ existing, changes: 1 }), null);
  assert.strictEqual(problem({ existing, removeKey: true }), null);
  assert.match(text(problem({ existing, changes: 0, removeKey: false })), /nothing to save/);
});

test("an existing provider with no key needs one", () => {
  assert.match(text(problem({ existing: provider({ has_credential: false }), cards: [card({ rows: [row("nova-3")] })] })), /Enter the API key/);
  assert.strictEqual(problem({ existing: provider({ has_credential: false }), apiKey: KEY }), null);
});

// -------------------------------------------------------------- provider versions
test("a new version needs a name when it has a code, and a new version alone is something to save", () => {
  const existing = provider();
  assert.match(text(problem({ existing, cards: [card({ code: "my-code" })] })), /needs a version name/);
  assert.match(text(problem({ existing, cards: [card({ code: "  " })] })), /nothing to save/, "a blank code is no code");
  assert.strictEqual(problem({ existing, cards: [card({ name: "GPT-4o Transcribe" })] }), null, "a version with no models is fine");
});

test("version names: at most 100 characters, and unique in the form, case ignored", () => {
  const existing = provider();
  assert.match(text(problem({ existing, cards: [card({ name: "x".repeat(101) })] })), /at most 100/);
  const two = [card({ key: "a", name: "Turbo" }), card({ key: "b", name: "  TURBO " })];
  assert.match(text(problem({ existing, cards: two })), /version name is listed twice/);
  const withExisting = { existing, versions: [version("v1", { display_name: "Turbo" })], cards: [card({ name: "turbo" })] };
  assert.match(text(problem(withExisting)), /version name is listed twice/, "a new version cannot reuse the name of one that stays");
});

test("a version that is deleted frees its name and its code", () => {
  const existing = provider();
  const versions = [version("v1", { display_name: "Turbo", version_code: "turbo-code" })];
  const cards = [card({ name: "Turbo", code: "turbo-code" })];
  assert.match(text(problem({ existing, versions, cards })), /listed twice/);
  assert.strictEqual(problem({ existing, versions, cards, versionDrafts: { v1: { name: "Turbo", code: "turbo-code", deleted: true } } }), null);
});

test("version codes: the allowed characters, unique in the form, and not taken by another provider", () => {
  const existing = provider();
  for (const bad of ["a", "-lead", "_lead", "has space", "semi;colon", "x".repeat(51), "ünï"]) {
    assert.match(text(problem({ existing, cards: [card({ name: "V", code: bad })] })), /A version code uses/, bad);
  }
  for (const good of ["ab", "openai-gpt-4o", "smallest_ai", "x".repeat(50), "A1"]) assert.strictEqual(problem({ existing, cards: [card({ name: "V", code: good })] }), null, good);
  const same = [card({ key: "a", name: "A", code: "same" }), card({ key: "b", name: "B", code: "SAME" })];
  assert.match(text(problem({ existing, cards: same })), /version code is listed twice/);
  assert.match(text(problem({ existing, cards: [card({ name: "A", code: "taken" })], otherVersionCodes: ["taken"] })), /Another provider already has this version code/);
  assert.match(text(problem({ existing, cards: [card({ name: "A", code: "TAKEN" })], otherVersionCodes: ["taken"] })), /Another provider/, "case does not make it different");
});

test("an existing version can be renamed or recoded, and a bad edit is caught", () => {
  const existing = provider();
  const versions = [version("v1"), version("v2")];
  const edit = (id, over) => ({ [id]: { name: versions.find((x) => x.id === id).display_name, code: versions.find((x) => x.id === id).version_code, deleted: false, ...over } });
  assert.strictEqual(problem({ existing, versions, cards: [card()], versionDrafts: edit("v1", { name: "Renamed" }) }), null, "a rename alone is something to save");
  assert.match(text(problem({ existing, versions, cards: [card()], versionDrafts: edit("v1", { name: "   " }) })), /Enter the version name/);
  assert.match(text(problem({ existing, versions, cards: [card()], versionDrafts: edit("v1", { code: "Bad Code!" }) })), /A version code uses/);
  assert.match(text(problem({ existing, versions, cards: [card()], versionDrafts: edit("v1", { name: "version v2" }) })), /version name is listed twice/);
  assert.match(text(problem({ existing, versions, cards: [card()], versionDrafts: edit("v1", { code: "code-v2" }) })), /version code is listed twice/);
  assert.match(text(problem({ existing, versions, cards: [card()], versionDrafts: edit("v1", { code: "elsewhere" }), otherVersionCodes: ["elsewhere"] })), /Another provider/);
  assert.match(text(problem({ existing, versions, cards: [card()], versionDrafts: edit("v1", {}) })), /nothing to save/, "an untouched draft is no change");
});

// --------------------------------------------------------------- what is sent
test("what is sent for a new provider: loose models, and versions with or without a typed code", () => {
  const cards = [
    card({ key: "a", name: "", rows: [row(" loose-1 ", "1"), row("", "2")] }),
    card({ key: "b", name: "  GPT-4o   Transcribe ", code: null, rows: [row("gpt-4o-transcribe", "3")] }),
    card({ key: "c", name: "GPT Transcribe", code: " Acme-GPT ", rows: [row("gpt-transcribe", "4"), row("gpt-transcribe-2", "5")] }),
    card({ key: "d", name: "Empty One", rows: [row()] }),
  ];
  assert.deepStrictEqual(v.buildSetupInput({ providerName: "  Open   AI ", apiKey: `  ${KEY} `, cards }), {
    provider_name: "Open AI",
    api_key: KEY,
    models: [{ model_code: "loose-1" }],
    versions: [
      { version_name: "GPT-4o Transcribe", models: [{ model_code: "gpt-4o-transcribe" }] },
      { version_name: "GPT Transcribe", version_code: "acme-gpt", models: [{ model_code: "gpt-transcribe" }, { model_code: "gpt-transcribe-2" }] },
      { version_name: "Empty One", models: [] },
    ],
  });
});

test("what is sent for an existing provider: more models for a version, edits, deletes, model changes", () => {
  const versions = [version("v1", { display_name: "One", version_code: "one" }), version("v2", { display_name: "Two", version_code: "two" }), version("v3")];
  const cards = [
    card({ key: "e1", versionId: "v1", rows: [row("new-in-one", "1")] }),
    card({ key: "e2", versionId: "v2", rows: [row("", "2")] }),
    card({ key: "e3", versionId: "v3", rows: [row("goes-with-version", "3")] }),
  ];
  const versionDrafts = {
    v1: { name: "One renamed", code: "one", deleted: false },
    v2: { name: "Two", code: "two-new", deleted: false },
    v3: { name: "x", code: "x", deleted: true },
  };
  const modelChanges = [{ model_id: "m1", is_active: true }];
  assert.deepStrictEqual(v.buildSetupInput({ providerId: "p1", apiKey: "", cards, versions, versionDrafts, modelChanges, removeKey: true }), {
    provider_id: "p1",
    models: [],
    versions: [{ version_id: "v1", models: [{ model_code: "new-in-one" }] }],
    version_changes: [
      { version_id: "v1", display_name: "One renamed" },
      { version_id: "v2", version_code: "two-new" },
      { version_id: "v3", delete: true },
    ],
    model_changes: modelChanges,
    remove_key: true,
  });
});

test("only what exists is sent: no empty lists, and no removed field", () => {
  const sent = v.buildSetupInput({ providerName: "P1", apiKey: KEY, cards: [card()] });
  assert.deepStrictEqual(sent, { provider_name: "P1", api_key: KEY, models: [] });
  for (const gone of ["provider_code", "api_base_url", "live_test", "credentials", "accept_unverified", "api_version", "supports_streaming"]) assert.ok(!(gone in sent), gone);
  const withKey = v.buildSetupInput({ providerId: "p1", apiKey: KEY, cards: [card()], removeKey: true });
  assert.ok(!("remove_key" in withKey) && withKey.api_key === KEY, "a typed key wins over a removal, the server refuses both");
});

// ---------------------------------------------------------- changes that wait for Save
test("version changes: only what differs, nothing for an untouched draft or one that only differs by spacing or case", () => {
  const versions = [version("a", { display_name: "Alpha", version_code: "alpha" }), version("b"), version("c")];
  assert.deepStrictEqual(v.versionChanges(versions, {}), []);
  assert.deepStrictEqual(v.versionChanges(versions, { a: v.versionDraftOf(versions[0]) }), []);
  assert.deepStrictEqual(v.versionChanges(versions, { a: { name: "  Alpha ", code: " ALPHA ", deleted: false } }), []);
  assert.deepStrictEqual(v.versionChanges(versions, { a: { name: "Beta", code: "alpha", deleted: false }, b: { name: "x", code: "x", deleted: true } }), [
    { version_id: "a", display_name: "Beta" },
    { version_id: "b", delete: true },
  ]);
  assert.deepStrictEqual([...v.deletedVersionIds({ a: { name: "", code: "", deleted: false }, b: { name: "", code: "", deleted: true } })], ["b"]);
});

const saved = (id, over = {}) => ({ id, version_id: "v1", is_active: false, is_deprecated: false, ...over });

test("a model with no draft has no change, and a draft equal to the saved state has none either", () => {
  const models = [saved("a"), saved("b", { is_active: true })];
  assert.deepStrictEqual(v.modelChanges(models, {}), []);
  assert.deepStrictEqual(v.modelChanges(models, { a: v.draftOf(models[0]), b: v.draftOf(models[1]) }), []);
});

test("only the fields that differ are sent, per model", () => {
  const models = [saved("a"), saved("b", { is_active: true }), saved("c", { is_deprecated: true })];
  const drafts = {
    a: { is_active: true, is_deprecated: false, deleted: false },
    b: { is_active: true, is_deprecated: true, deleted: false },
    c: { is_active: false, is_deprecated: false, deleted: false },
  };
  assert.deepStrictEqual(v.modelChanges(models, drafts), [
    { model_id: "a", is_active: true },
    { model_id: "b", is_deprecated: true },
    { model_id: "c", is_deprecated: false },
  ]);
});

test("a delete is sent alone, whatever else was changed on that model", () => {
  assert.deepStrictEqual(v.modelChanges([saved("a", { is_active: true })], { a: { is_active: false, is_deprecated: true, deleted: true } }), [{ model_id: "a", delete: true }]);
});

test("the models of a version that is to be deleted are left out: they go with it", () => {
  const models = [saved("a", { version_id: "v1" }), saved("b", { version_id: "v2" })];
  const drafts = { a: draft({ is_active: true }), b: draft({ is_active: true }) };
  assert.deepStrictEqual(v.modelChanges(models, drafts, new Set(["v1"])), [{ model_id: "b", is_active: true }]);
});

test("a draft for a model that is not in the list is ignored", () => {
  assert.deepStrictEqual(v.modelChanges([saved("a")], { gone: { is_active: true, is_deprecated: false, deleted: true } }), []);
});

test("a model that ends up deprecated cannot be switched on from off, but one that is on can stay on", () => {
  const off = saved("a");
  const on = saved("b", { is_active: true });
  assert.strictEqual(v.draftSwitchOn(off, draft()).ok, true);
  assert.strictEqual(v.draftSwitchOn(off, draft({ is_deprecated: true })).ok, false);
  assert.strictEqual(v.draftSwitchOn(on, draft({ is_deprecated: true })).ok, true, "it was on, so it may be switched back on");
});

test("deprecating a model that is off now also keeps it off in the draft", () => {
  const off = saved("a");
  const d = v.draftToggleDeprecated(off, draft({ is_active: true }));
  assert.deepStrictEqual(d, { is_active: false, is_deprecated: true, deleted: false });
  assert.deepStrictEqual(v.draftToggleDeprecated(off, d), { is_active: false, is_deprecated: false, deleted: false });
  const on = saved("b", { is_active: true });
  assert.deepStrictEqual(v.draftToggleDeprecated(on, draft({ is_active: true })), { is_active: true, is_deprecated: true, deleted: false });
});

// -------------------------------------------------------------------- matching
test("a typed provider name points at the provider with the same name, spacing and case ignored", () => {
  const list = [provider({ display_name: "OpenAI" }), provider({ id: "p2", display_name: "Smallest AI" })];
  assert.strictEqual(v.providerMatching(list, "openai").display_name, "OpenAI");
  assert.strictEqual(v.providerMatching(list, "  SMALLEST   ai ").display_name, "Smallest AI");
  assert.strictEqual(v.providerMatching(list, "Smallest"), null);
  assert.strictEqual(v.providerMatching(list, "Smallest-AI"), null, "a different spelling is a different name");
  assert.strictEqual(v.providerMatching(list, "   "), null);
  assert.strictEqual(v.providerMatching([], "OpenAI"), null);
});

// ------------------------------------------------------------------------ the result
const result = (over = {}) => ({ saved: true, detail: "Provider added.", provider: provider(), models: [], versions: [], saved_model_codes: [], rejected: [], placeholder_created: false, ...over });

test("a clean save can close the form", () => {
  const r = v.readSetupResult(result());
  assert.strictEqual(r.closeable, true);
  assert.deepStrictEqual(r.reasons, {});
});

test("a name that was not added keeps the form open with its reason", () => {
  const r = v.readSetupResult(result({ rejected: [{ model_code: "nova-3", reason: "This provider already has this model" }] }));
  assert.strictEqual(r.closeable, false);
  assert.deepStrictEqual(r.reasons, { "nova-3": "This provider already has this model" });
});

test("nothing saved never closes the form", () => {
  assert.strictEqual(v.readSetupResult(result({ saved: false, detail: "Nothing changed." })).closeable, false);
});

// ------------------------------------------------------- one tenant (Agent Config)
const mdl = (id, over = {}) => ({ id, model_code: id, display_name: id, provider_name: "P", version_name: "V", provider_is_active: true, is_active: true, is_deprecated: false, is_globally_available: true, ...over });
const alloc = (model_id, over = {}) => ({ model_id, is_enabled: true, is_usable: true, ...over });

test("the tenant card shows every model that can be given, with this tenant's own switch", () => {
  const list = v.tenantSttModels([mdl("a"), mdl("b"), mdl("c")], [alloc("a"), alloc("c", { is_enabled: false })]);
  assert.deepStrictEqual(list.map((x) => [x.model.id, x.enabled, x.usable]), [["a", true, true], ["b", false, false], ["c", false, true]]);
});

test("a deprecated model is hidden unless the tenant has it on", () => {
  const dep = mdl("dep", { is_deprecated: true });
  assert.deepStrictEqual(v.tenantSttModels([dep], []).map((x) => x.model.id), []);
  assert.deepStrictEqual(v.tenantSttModels([dep], [alloc("dep", { is_enabled: false })]).length, 0);
  const shown = v.tenantSttModels([dep], [alloc("dep", { is_usable: false })]);
  assert.ok(shown.length === 1 && shown[0].enabled && !shown[0].usable, "so it can be switched off");
});

test("the placeholder model is shown like any other model", () => {
  const list = v.tenantSttModels([mdl("p", { model_code: "no model provided", display_name: "no model provided" })], []);
  assert.strictEqual(list.length, 1);
  assert.strictEqual(v.modelLabel(list[0].model), "No model provided");
});

test("models of another tenant's allocation list do not leak in, and order is kept", () => {
  const models = [mdl("z"), mdl("a"), mdl("m")];
  assert.deepStrictEqual(v.tenantSttModels(models, [alloc("not-a-model")]).map((x) => [x.model.id, x.enabled]), [["z", false], ["a", false], ["m", false]]);
});

test("changed models are exactly the ones whose draft differs from the saved state", () => {
  const list = v.tenantSttModels([mdl("a"), mdl("b"), mdl("c")], [alloc("a"), alloc("b", { is_enabled: false })]);
  const savedMap = v.sttSavedMap(list);
  assert.deepStrictEqual(savedMap, { a: true, b: false, c: false });
  assert.deepStrictEqual(v.sttChangedIds(savedMap, { ...savedMap }), []);
  assert.deepStrictEqual(v.sttChangedIds(savedMap, { a: false, b: false, c: false }), ["a"]);
  assert.deepStrictEqual(v.sttChangedIds(savedMap, { b: true }).sort(), ["a", "b"], "a model missing from the draft counts as off");
  assert.deepStrictEqual(v.sttChangedIds({}, { a: true }), [], "nothing is saved for a model that is not listed");
});
