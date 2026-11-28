/**
 * The rules of the Settings > STT screens, as plain functions with no React and no app imports (only types), so a test can run them
 * under Node. The screens call these and only draw the result. Every text comes with an id for translation and an English default.
 *
 * The order is Provider > Version > Models. A provider has the one API key. A version has a name and a code, and the code is the id used
 * when a model is called. Nothing here talks about checking a key, a model or an address with the provider: none of that exists. What
 * is typed is saved as typed.
 */
import type {
  ModelChangeInput,
  SetupInput,
  SetupModelInput,
  SetupResult,
  SetupVersionInput,
  SttAllocation,
  SttModel,
  SttProvider,
  SttVersion,
  VersionChangeInput,
} from "./stt-api";

export type Tone = "success" | "warning" | "muted" | "danger" | "brand";

/** A short text with the id the translation uses and its English default. */
export interface Text {
  id: string;
  text: string;
}

export interface Badge extends Text {
  tone: Tone;
}

/** What is stored when a provider is saved with no model name. The backend uses the same text (NO_MODEL in stt/schemas.py). */
export const NO_MODEL = "no model provided";
/** The version that holds model names typed with no version. The backend uses the same text (NO_VERSION in stt/schemas.py). */
export const NO_VERSION = "no version provided";

/** The same characters the backend allows in a model name. */
export const MODEL_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,149}$/;
/** The same rule as the backend and the database for a version code. */
export const VERSION_CODE_PATTERN = /^[a-z0-9][a-z0-9_-]{1,49}$/;
export const MIN_KEY = 8;
export const MAX_NAME = 100;

/** Lowercase letters and numbers, every other run of characters becomes one "-". Same rule as the backend (service.slugify). */
export const slugify = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** The backend tidies the spaces of a typed name. The screen does the same so both agree on what was typed. */
export const tidyName = (name: string): string => name.split(/\s+/).filter(Boolean).join(" ");

/** A typed version code as the backend reads it: spaces trimmed, lowercase. */
export const normalizeCode = (code: string): string => code.trim().toLowerCase();

/**
 * The code the backend would make for a new version when none is typed: the provider and version names joined, 50 characters at most.
 * It is only a suggestion on screen. The backend makes the real one, and adds a number when that code is taken.
 */
export function suggestVersionCode(providerName: string, versionName: string): string {
  const version = slugify(tidyName(versionName)) || "version";
  const provider = slugify(tidyName(providerName));
  return (provider ? `${provider}-${version}` : version).slice(0, 50).replace(/-+$/, "");
}

/** The provider a typed name points at, if one exists: the same name, spacing and case ignored. The backend refuses a second one. */
export const providerMatching = <T extends Pick<SttProvider, "display_name">>(providers: T[], name: string): T | null => {
  const wanted = tidyName(name).toLowerCase();
  return wanted === "" ? null : (providers.find((p) => tidyName(p.display_name).toLowerCase() === wanted) ?? null);
};

// ------------------------------------------------------------------ providers
export function keyBadge(p: Pick<SttProvider, "has_credential">): Badge {
  return p.has_credential
    ? { tone: "success", id: "superAdmin.stt.key.saved", text: "Key saved" }
    : { tone: "warning", id: "superAdmin.stt.key.none", text: "No key" };
}

/** Why a provider cannot be switched on now, or null when it can. Switching off is always allowed. */
export function switchOnBlock(p: Pick<SttProvider, "has_credential">): Text | null {
  return p.has_credential ? null : { id: "superAdmin.stt.needsKey", text: "Add an API key to switch this provider on." };
}

// --------------------------------------------------------------------- models
/** How a model is shown by name: the placeholder reads as a sentence. */
export const modelLabel = (m: Pick<SttModel, "model_code" | "display_name">): string => (m.model_code === NO_MODEL ? "No model provided" : m.display_name);

/** How a version is shown by name: the automatic one reads as a sentence. */
export const versionLabel = (v: Pick<SttVersion, "display_name">): string => (v.display_name === NO_VERSION ? "No version provided" : v.display_name);

/** Can this model be switched on? Only a deprecated one cannot. */
export function modelSwitchOn(m: Pick<SttModel, "is_deprecated">): { ok: boolean; reason?: Text } {
  return m.is_deprecated ? { ok: false, reason: { id: "superAdmin.stt.model.deprecatedBlock", text: "A deprecated model cannot be switched on." } } : { ok: true };
}

/** Short notes on why a model is not ready for a tenant yet, for Agent Config. Empty when it is ready. */
export function modelNotes(m: Pick<SttModel, "is_active" | "is_deprecated" | "provider_is_active" | "is_globally_available">): Text[] {
  const notes: Text[] = [];
  if (m.is_deprecated) notes.push({ id: "superAdmin.agentStudio.stt.deprecated", text: "Deprecated" });
  if (!m.provider_is_active) notes.push({ id: "superAdmin.agentStudio.stt.providerOff", text: "Provider is off" });
  if (!m.is_active) notes.push({ id: "superAdmin.agentStudio.stt.modelOff", text: "Model is off in Settings" });
  if (notes.length === 0 && !m.is_globally_available) notes.push({ id: "superAdmin.agentStudio.stt.notReady", text: "Not ready" });
  return notes;
}

// ------------------------------------------------------------------- the form
/** One new model-name row of the form. */
export interface NewRow {
  key: string;
  code: string;
}

export const blankRow = (key: string): NewRow => ({ key, code: "" });
const isFilled = (r: NewRow) => r.code.trim() !== "";

/**
 * One card of the Provider versions section. A card with `versionId` belongs to a version that exists and only holds new model names
 * for it. A card with no `versionId` is a new version: its name, its code if one was typed (null while the box is left alone, so the
 * backend makes it), and its new model names. A new card with a blank name holds model names that have no version: they go under the
 * provider's "no version provided" version.
 */
export interface VersionCard {
  key: string;
  versionId: string | null;
  name: string;
  code: string | null;
  rows: NewRow[];
}

export const blankCard = (key: string, rowKey: string): VersionCard => ({ key, versionId: null, name: "", code: null, rows: [blankRow(rowKey)] });
export const cardForVersion = (version: Pick<SttVersion, "id">, key: string, rowKey: string): VersionCard => ({
  key,
  versionId: version.id,
  name: "",
  code: null,
  rows: [blankRow(rowKey)],
});

// ------------------------------------------------- changes to versions that exist
/** What the form shows for a version while its changes wait for Save. */
export interface VersionDraft {
  name: string;
  code: string;
  /** To be deleted, with all its models, when Save is pressed. */
  deleted: boolean;
}

export const versionDraftOf = (v: Pick<SttVersion, "display_name" | "version_code">): VersionDraft => ({ name: v.display_name, code: v.version_code, deleted: false });

/** Did the draft change anything from what is saved? Spaces and case that the backend would fix are not a change. */
export const versionDraftChanged = (v: Pick<SttVersion, "display_name" | "version_code">, d: VersionDraft): boolean =>
  d.deleted || tidyName(d.name) !== v.display_name || normalizeCode(d.code) !== v.version_code;

/** The changes to send: only versions whose draft differs from what is saved, and only the fields that differ. */
export function versionChanges(versions: Pick<SttVersion, "id" | "display_name" | "version_code">[], drafts: Record<string, VersionDraft>): VersionChangeInput[] {
  const out: VersionChangeInput[] = [];
  for (const v of versions) {
    const d = drafts[v.id];
    if (!d || !versionDraftChanged(v, d)) continue;
    if (d.deleted) {
      out.push({ version_id: v.id, delete: true });
      continue;
    }
    out.push({
      version_id: v.id,
      ...(tidyName(d.name) !== v.display_name ? { display_name: tidyName(d.name) } : {}),
      ...(normalizeCode(d.code) !== v.version_code ? { version_code: normalizeCode(d.code) } : {}),
    });
  }
  return out;
}

/** The ids of the versions that are to be deleted. Their models need no changes of their own. */
export const deletedVersionIds = (drafts: Record<string, VersionDraft>): Set<string> =>
  new Set(Object.entries(drafts).filter(([, d]) => d.deleted).map(([id]) => id));

/** What the form shows for a model while its changes wait for Save. */
export interface ModelDraft {
  is_active: boolean;
  is_deprecated: boolean;
  /** To be deleted when Save is pressed. */
  deleted: boolean;
}

export const draftOf = (m: Pick<SttModel, "is_active" | "is_deprecated">): ModelDraft => ({ is_active: m.is_active, is_deprecated: m.is_deprecated, deleted: false });

/** Can the draft switch be turned on? Not while the model is to end up deprecated and is off now: the server refuses that. */
export function draftSwitchOn(saved: Pick<SttModel, "is_active">, draft: ModelDraft): { ok: boolean; reason?: Text } {
  if (draft.is_deprecated && !saved.is_active) return { ok: false, reason: { id: "superAdmin.stt.model.deprecatedBlock", text: "A deprecated model cannot be switched on." } };
  return { ok: true };
}

/** Deprecate or undo it in the draft. A model that is off now and ends up deprecated is also kept off. */
export function draftToggleDeprecated(saved: Pick<SttModel, "is_active">, draft: ModelDraft): ModelDraft {
  const is_deprecated = !draft.is_deprecated;
  return { ...draft, is_deprecated, is_active: is_deprecated && !saved.is_active ? false : draft.is_active };
}

/** Did the draft change anything from what is saved? */
export const draftChanged = (saved: Pick<SttModel, "is_active" | "is_deprecated">, draft: ModelDraft): boolean =>
  draft.deleted || draft.is_active !== saved.is_active || draft.is_deprecated !== saved.is_deprecated;

/**
 * The changes to send: only models whose draft differs from what is saved, and only the fields that differ. Models of a version that is
 * to be deleted are left out: they go with it.
 */
export function modelChanges(
  models: Pick<SttModel, "id" | "version_id" | "is_active" | "is_deprecated">[],
  drafts: Record<string, ModelDraft>,
  goneVersions: Set<string> = new Set(),
): ModelChangeInput[] {
  const out: ModelChangeInput[] = [];
  for (const m of models) {
    const d = drafts[m.id];
    if (!d || goneVersions.has(m.version_id) || !draftChanged(m, d)) continue;
    if (d.deleted) {
      out.push({ model_id: m.id, delete: true });
      continue;
    }
    out.push({
      model_id: m.id,
      ...(d.is_active !== m.is_active ? { is_active: d.is_active } : {}),
      ...(d.is_deprecated !== m.is_deprecated ? { is_deprecated: d.is_deprecated } : {}),
    });
  }
  return out;
}

export interface FormState {
  /** Add: the provider name that was typed. Ignored when `existing` is set. */
  providerName: string;
  /** The provider the form works on, when it already exists (Edit, or Add with a name that matches one). */
  existing: Pick<SttProvider, "has_credential"> | null;
  apiKey: string;
  cards: VersionCard[];
  /** The versions the provider already has, and the edits to them that wait for Save. */
  versions?: Pick<SttVersion, "id" | "display_name" | "version_code">[];
  versionDrafts?: Record<string, VersionDraft>;
  /** The version codes that OTHER providers have, so a code that is taken can be caught before Save. */
  otherVersionCodes?: string[];
  /** Changes to existing models waiting for Save (see modelChanges). Leave out when there are none. */
  changes?: number;
  /** The key is to be removed when Save is pressed. */
  removeKey?: boolean;
}

const BAD_VERSION_CODE: Text = {
  id: "superAdmin.stt.form.badVersionCode",
  text: "A version code uses lowercase letters, numbers, - and _, 2 to 50 characters, and starts with a letter or number.",
};

/** The first thing wrong with the form, or null. The backend checks everything again; this only saves a round trip. */
export function formProblem(f: FormState): Text | null {
  if (!f.existing) {
    const name = tidyName(f.providerName);
    if (!name) return { id: "superAdmin.stt.form.needName", text: "Enter the provider name." };
    if (name.length > MAX_NAME) return { id: "superAdmin.stt.form.longName", text: "The provider name is at most 100 characters." };
  }
  const key = f.apiKey.trim();
  if (!key && !f.existing?.has_credential) return { id: "superAdmin.stt.form.needKey", text: "Enter the API key." };
  if (key && (key.length < MIN_KEY || /\s/.test(key))) return { id: "superAdmin.stt.form.keyShort", text: "A key has at least 8 characters and no spaces." };

  // Versions that exist, as they will be after Save.
  const drafts = f.versionDrafts ?? {};
  const names: string[] = [];
  const codes: string[] = [];
  for (const v of f.versions ?? []) {
    const d = drafts[v.id];
    if (d?.deleted) continue;
    const name = tidyName(d?.name ?? v.display_name);
    const code = normalizeCode(d?.code ?? v.version_code);
    if (!name) return { id: "superAdmin.stt.form.needVersionName", text: "Enter the version name." };
    if (name.length > MAX_NAME) return { id: "superAdmin.stt.form.longVersionName", text: "A version name is at most 100 characters." };
    if (!VERSION_CODE_PATTERN.test(code)) return BAD_VERSION_CODE;
    names.push(name.toLowerCase());
    codes.push(code);
  }
  // New versions of the form.
  for (const card of f.cards) {
    if (card.versionId !== null) continue;
    const name = tidyName(card.name);
    const typed = card.code === null ? "" : normalizeCode(card.code);
    if (!name) {
      if (typed !== "") return { id: "superAdmin.stt.form.codeNeedsName", text: "A version code needs a version name. Enter the name, or clear the code." };
      continue;
    }
    if (name.length > MAX_NAME) return { id: "superAdmin.stt.form.longVersionName", text: "A version name is at most 100 characters." };
    names.push(name.toLowerCase());
    if (typed !== "") {
      if (!VERSION_CODE_PATTERN.test(typed)) return BAD_VERSION_CODE;
      codes.push(typed);
    }
  }
  if (new Set(names).size !== names.length) return { id: "superAdmin.stt.form.dupVersionNames", text: "The same version name is listed twice." };
  if (new Set(codes).size !== codes.length) return { id: "superAdmin.stt.form.dupVersionCodes", text: "The same version code is listed twice." };
  const others = new Set(f.otherVersionCodes ?? []);
  if (codes.some((c) => others.has(c))) return { id: "superAdmin.stt.form.versionCodeTaken", text: "Another provider already has this version code. Version codes are unique." };

  // Model names, in every card that stays.
  const gone = deletedVersionIds(drafts);
  const filled = f.cards.filter((c) => c.versionId === null || !gone.has(c.versionId)).flatMap((c) => c.rows.filter(isFilled).map((r) => r.code.trim()));
  if (filled.some((c) => !MODEL_CODE_PATTERN.test(c))) {
    return { id: "superAdmin.stt.form.badModelCode", text: "A model name uses letters, numbers and . _ : / @ + - only, with no spaces." };
  }
  if (new Set(filled).size !== filled.length) return { id: "superAdmin.stt.form.dupModels", text: "The same model name is listed twice." };

  // A provider that exists needs something to save: a key, a model name, a new version, or a change to a version, a model or the key.
  const newVersions = f.cards.some((c) => c.versionId === null && tidyName(c.name) !== "");
  const versionEdits = versionChanges(f.versions ?? [], drafts).length > 0;
  if (f.existing && !key && filled.length === 0 && !newVersions && !versionEdits && !f.changes && !f.removeKey) {
    return { id: "superAdmin.stt.form.nothing", text: "There is nothing to save. Change something first." };
  }
  return null;
}

/** What to send to the save call. */
export function buildSetupInput(args: {
  providerId?: string;
  providerName?: string;
  apiKey: string;
  cards: VersionCard[];
  versions?: Pick<SttVersion, "id" | "display_name" | "version_code">[];
  versionDrafts?: Record<string, VersionDraft>;
  modelChanges?: ModelChangeInput[];
  removeKey?: boolean;
}): SetupInput {
  const drafts = args.versionDrafts ?? {};
  const gone = deletedVersionIds(drafts);
  const loose: SetupModelInput[] = [];
  const versions: SetupVersionInput[] = [];
  for (const card of args.cards) {
    const models: SetupModelInput[] = card.rows.filter(isFilled).map((r) => ({ model_code: r.code.trim() }));
    if (card.versionId !== null) {
      if (!gone.has(card.versionId) && models.length > 0) versions.push({ version_id: card.versionId, models });
      continue;
    }
    const name = tidyName(card.name);
    if (!name) {
      loose.push(...models);
      continue;
    }
    const code = card.code === null ? "" : normalizeCode(card.code);
    versions.push({ version_name: name, ...(code ? { version_code: code } : {}), models });
  }
  const versionEdits = versionChanges(args.versions ?? [], drafts);
  const key = args.apiKey.trim();
  return {
    ...(args.providerId ? { provider_id: args.providerId } : { provider_name: tidyName(args.providerName ?? "") }),
    ...(key ? { api_key: key } : {}),
    models: loose,
    ...(versions.length > 0 ? { versions } : {}),
    ...(versionEdits.length > 0 ? { version_changes: versionEdits } : {}),
    ...(args.modelChanges && args.modelChanges.length > 0 ? { model_changes: args.modelChanges } : {}),
    ...(args.removeKey && !key ? { remove_key: true } : {}),
  };
}

export interface SetupReading {
  /** Close the form: something was saved and every model name was taken. */
  closeable: boolean;
  /** Model name -> why it was not added. */
  reasons: Record<string, string>;
  detail: string;
}

export function readSetupResult(result: SetupResult): SetupReading {
  const reasons: Record<string, string> = {};
  for (const r of result.rejected) reasons[r.model_code] = r.reason;
  return { closeable: result.saved && result.rejected.length === 0, reasons, detail: result.detail };
}

// ---------------------------------------------------------- one tenant (Agent Config)
/** A model as the tenant card shows it: the model, this tenant's switch for it, and whether the tenant can use it right now. */
export interface TenantSttModel {
  model: SttModel;
  enabled: boolean;
  usable: boolean;
}

/**
 * The models to show for one tenant. Every model that can be given is shown. A deprecated model is hidden, unless this tenant still has
 * it switched on, so the Super Admin can see it and switch it off.
 */
export function tenantSttModels(models: SttModel[], allocations: Pick<SttAllocation, "model_id" | "is_enabled" | "is_usable">[]): TenantSttModel[] {
  const byModel = new Map(allocations.map((a) => [a.model_id, a]));
  const out: TenantSttModel[] = [];
  for (const model of models) {
    const allocation = byModel.get(model.id);
    const enabled = allocation?.is_enabled ?? false;
    if (model.is_deprecated && !enabled) continue;
    out.push({ model, enabled, usable: allocation?.is_usable ?? false });
  }
  return out;
}

/** The saved state of a tenant as a map of model id to on or off. */
export const sttSavedMap = (list: TenantSttModel[]): Record<string, boolean> => Object.fromEntries(list.map((x) => [x.model.id, x.enabled]));

/** The models whose draft differs from what is saved. A model missing from the draft counts as off. */
export const sttChangedIds = (saved: Record<string, boolean>, draft: Record<string, boolean>): string[] =>
  Object.keys(saved).filter((id) => (draft[id] ?? false) !== saved[id]);
