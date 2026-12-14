"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Building2, CheckCircle2, KeyRound, Plus, Settings, Trash2, Undo2, Volume2 } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Tag, ToggleSwitch } from "@/app/components/agent-studio/controls";
import { ProviderMark } from "@/app/components/agent-studio/provider-icon";
import { Drawer } from "@/app/components/ui/drawer";
import { canAutoFocus, scrollWithinPanel } from "@/app/components/settings/scroll-in-panel";
import { DeleteIconButton } from "@/app/components/ui/delete-icon-button";
import { FormCard } from "@/app/components/settings/form-card";
import { FormFooter } from "@/app/components/settings/form-footer";
import { BlueButton } from "@/app/components/ui/blue-button";
import { listTtsModels, listTtsVersions, setupTts, type TtsModel, type TtsProvider, type TtsVersion } from "@/app/components/settings/tts-api";
import {
  NO_MODEL,
  NO_VERSION,
  blankCard,
  blankRow,
  buildSetupInput,
  deletedVersionIds,
  draftChanged,
  draftOf,
  draftSwitchOn,
  draftToggleDeprecated,
  formProblem,
  keyBadge,
  modelChanges,
  modelLabel,
  normalizeCode,
  providerMatching,
  readSetupResult,
  suggestVersionCode,
  tidyName,
  versionChanges,
  versionDraftChanged,
  versionDraftOf,
  type ModelDraft,
  type NewRow,
  type VersionCard,
  type VersionDraft,
} from "@/app/components/settings/tts-view";
import { balanceBodyOf, balanceChanged, balanceDraftOf, balanceProblem, type BalanceDraft } from "@/app/components/settings/provider-balance";
import { BalanceFields } from "@/app/components/settings/provider-balance-fields";

const INPUT = "glass-pill h-10 max-sm:h-12 w-full rounded-xl px-3 text-[13px] max-sm:text-[17px] text-ink outline-none disabled:opacity-60";

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** A visible label above a field, with an optional one-line hint below it. */
function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[12.5px] max-sm:text-[16px] font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="text-[12px] max-sm:text-[15.5px] leading-snug text-ink-muted">{hint}</span>}
    </label>
  );
}

let counter = 0;
const nextKey = (prefix: string) => `${prefix}-${++counter}`;
const newRow = () => blankRow(nextKey("row"));
const newCard = () => blankCard(nextKey("card"), nextKey("row"));

/**
 * Add TTS and Edit, one form. The order is Provider > Version > Models. A provider has the one API key. A version has a name and a code,
 * and the code is the id used when a model is called. Each version has its own models.
 *
 * Nothing is saved until Save is pressed, and Cancel throws everything away. That covers every change in the form: a new key, removing
 * the key, adding, renaming, recoding or deleting a version, switching a model, deprecating it, deleting it and new model names. Save
 * sends all of it in one request, so all of it is saved or none of it is.
 *
 * Everything is saved exactly as typed. Nothing is checked with the provider, so a wrong key or a mistyped model name is saved without
 * a warning. Model names typed with no version name go under "no version provided". With no model name at all, "no model provided" is
 * saved, so the provider can still be given to a tenant.
 *
 * The key is write only: it is never shown again. When a key is saved, Update key replaces it.
 */
export function TtsFormModal({
  mode,
  provider,
  providers,
  onClose,
  onSaved,
  onNotify,
}: {
  mode: "add" | "edit";
  /** The provider being edited. */
  provider?: TtsProvider;
  /** Every provider the list shows. Add uses it to notice a name that already exists. */
  providers: TtsProvider[];
  onClose: () => void;
  /** Called after Save went through, so the list reloads. */
  onSaved: () => void;
  onNotify: (toast: { tone: "success" | "error"; text: string }) => void;
}) {
  const t = useT();
  const editing = mode === "edit" && !!provider;

  // The provider this form works on once it exists. In Add it stays empty until the first save (or until the typed name matches one).
  const [saved, setSaved] = useState<TtsProvider | null>(editing ? provider : null);
  const [name, setName] = useState("");
  const matched = useMemo(() => (saved || editing ? null : providerMatching(providers, name)), [providers, name, saved, editing]);
  const existing = saved ?? matched;

  const [apiKey, setApiKey] = useState("");
  /** New versions of the form. A card with a blank name holds model names that have no version. */
  // Edit of a provider that has versions starts with none: the Super Admin adds one with Add version.
  const [newCards, setNewCards] = useState<VersionCard[]>(() => (editing && (provider?.version_count ?? 0) > 0 ? [] : [newCard()]));
  /** New model-name rows for versions that exist, by version id. */
  const [existingRows, setExistingRows] = useState<Record<string, NewRow[]>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const [modelList, setModels] = useState<TtsModel[]>([]);
  /** Every version of every provider: the ones of this provider are shown, the codes of the others are kept so a clash is caught. */
  const [versionList, setVersionList] = useState<TtsVersion[]>([]);
  /** The provider the lists were loaded for. Loading is derived from it, so no state is set inside the effect. */
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [versionsReady, setVersionsReady] = useState(false);

  // Changes waiting for Save.
  const [drafts, setDrafts] = useState<Record<string, ModelDraft>>({});
  const [versionDrafts, setVersionDrafts] = useState<Record<string, VersionDraft>>({});
  const [updatingKey, setUpdatingKey] = useState(false);
  const [removeKeyDraft, setRemoveKeyDraft] = useState(false);
  /** The balance the Super Admin typed. Null until then: the form shows the provider's saved balance. */
  const [balanceEdit, setBalanceEdit] = useState<BalanceDraft | null>(null);

  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<{ ok: boolean; text: string } | null>(null);
  /** Something was saved while the form stayed open (a name was refused). Cancel then reads Done. */
  const [dirty, setDirty] = useState(false);

  const existingId = existing?.id ?? null;
  const balance = balanceEdit ?? balanceDraftOf(existing);
  const loadingModels = existingId !== null && loadedFor !== existingId;
  const models = useMemo(() => (existingId !== null && loadedFor === existingId ? modelList : []), [existingId, loadedFor, modelList]);
  const versions = useMemo(() => versionList.filter((v) => v.provider_id === existingId), [versionList, existingId]);
  const otherVersionCodes = useMemo(() => versionList.filter((v) => v.provider_id !== existingId).map((v) => v.version_code), [versionList, existingId]);
  const gone = useMemo(() => deletedVersionIds(versionDrafts), [versionDrafts]);
  const changes = useMemo(() => modelChanges(models, drafts, gone), [models, drafts, gone]);
  const versionEdits = useMemo(() => versionChanges(versions, versionDrafts), [versions, versionDrafts]);
  const providerName = existing?.display_name ?? tidyName(name);

  /** The cards the save reads: one for every version that exists (new model names for it), then the new versions. */
  const cards = useMemo<VersionCard[]>(
    () => [
      ...versions.map((v) => ({ key: `existing-${v.id}`, versionId: v.id, name: "", code: null, rows: existingRows[v.id] ?? [blankRow(`first-${v.id}`)] })),
      ...newCards,
    ],
    [versions, existingRows, newCards]
  );

  const draftFor = useCallback((m: TtsModel) => drafts[m.id] ?? draftOf(m), [drafts]);
  const setDraft = (m: TtsModel, next: ModelDraft) => setDrafts((all) => ({ ...all, [m.id]: next }));
  const versionDraftFor = (v: TtsVersion) => versionDrafts[v.id] ?? versionDraftOf(v);
  const setVersionDraft = (v: TtsVersion, next: VersionDraft) => setVersionDrafts((all) => ({ ...all, [v.id]: next }));

  // Every version of every provider, once, so a version code another provider has is caught before Save.
  useEffect(() => {
    let cancelled = false;
    listTtsVersions()
      .then((list) => {
        if (cancelled) return;
        setVersionList(list);
        setVersionsReady(true);
      })
      .catch((e) => {
        if (cancelled) return;
        setProblem(messageOf(e, t("superAdmin.tts.form.loadVersionsFailed", "Could not load the versions.")));
        setVersionsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  // Load the provider's models whenever the form works on a provider that exists.
  useEffect(() => {
    if (!existingId) return;
    let cancelled = false;
    listTtsModels(existingId)
      .then((list) => {
        if (cancelled) return;
        setModels(list);
        setLoadedFor(existingId);
      })
      .catch((e) => {
        if (cancelled) return;
        setProblem(messageOf(e, t("superAdmin.llms.form.loadFailed", "Could not load the models.")));
        setLoadedFor(existingId);
      });
    return () => {
      cancelled = true;
    };
  }, [existingId, t]);

  // ------------------------------------------------------------------ rows and cards
  const updateRows = (card: VersionCard, change: (rows: NewRow[]) => NewRow[]) => {
    if (card.versionId) {
      const id = card.versionId;
      setExistingRows((all) => ({ ...all, [id]: change(all[id] ?? [blankRow(`first-${id}`)]) }));
    } else {
      setNewCards((all) => all.map((c) => (c.key === card.key ? { ...c, rows: change(c.rows) } : c)));
    }
  };
  const setRow = (card: VersionCard, rowKey: string, code: string) => {
    updateRows(card, (rows) => rows.map((r) => (r.key === rowKey ? { ...r, code } : r)));
    setReasons({});
  };
  // After Add model or Add version, bring the new block to the top of the panel and put the cursor in it.
  const scrollTarget = useRef<string | null>(null);
  useEffect(() => {
    const key = scrollTarget.current;
    if (!key) return;
    scrollTarget.current = null;
    const el = document.querySelector<HTMLElement>(`[data-scroll-key="${key}"]`);
    if (!el) return;
    scrollWithinPanel(el);
    if (canAutoFocus()) el.querySelector<HTMLElement>("input")?.focus({ preventScroll: true });
  });

  const addRow = (card: VersionCard) => {
    const row = newRow();
    scrollTarget.current = row.key;
    updateRows(card, (rows) => [...rows, row]);
  };
  const addCard = () => {
    const card = newCard();
    scrollTarget.current = card.key;
    setNewCards((all) => [...all, card]);
  };
  const removeRow = (card: VersionCard, rowKey: string) => updateRows(card, (rows) => rows.filter((r) => r.key !== rowKey));
  const editNewCard = (key: string, change: Partial<VersionCard>) => setNewCards((all) => all.map((c) => (c.key === key ? { ...c, ...change } : c)));

  // ------------------------------------------------------------------ the key
  const startUpdateKey = () => {
    setRemoveKeyDraft(false);
    setUpdatingKey(true);
  };
  const cancelUpdateKey = () => {
    setUpdatingKey(false);
    setApiKey("");
  };
  const toggleRemoveKey = () => {
    if (removeKeyDraft) return setRemoveKeyDraft(false);
    setRemoveKeyDraft(true);
    cancelUpdateKey();
  };

  // ------------------------------------------------------------------ save
  const submit = async () => {
    setProblem(null);
    setOutcome(null);
    const wrong = formProblem({
      providerName: name,
      existing,
      apiKey,
      cards,
      versions,
      versionDrafts,
      otherVersionCodes,
      changes: changes.length + (balanceChanged(existing, balance) ? 1 : 0),
      removeKey: removeKeyDraft,
    });
    const wrongNow = wrong ?? balanceProblem(balance);
    if (wrongNow) return setProblem(t(wrongNow.id, wrongNow.text));

    setBusy(true);
    try {
      const result = await setupTts({
        ...buildSetupInput({ providerId: existing?.id, providerName: name, apiKey, cards, versions, versionDrafts, modelChanges: changes, removeKey: removeKeyDraft }),
        balance: balanceBodyOf(balance) ?? undefined,
      });
      const reading = readSetupResult(result);
      // Names the server did not take stay in the form, under the version they were typed for, each with its reason.
      const byName = (n: string) => result.versions.find((v) => v.display_name.toLowerCase() === n.toLowerCase());
      const keep: Record<string, NewRow[]> = {};
      for (const card of cards) {
        const rejected = card.rows.filter((r) => r.code.trim() && reading.reasons[r.code.trim()] !== undefined);
        if (rejected.length === 0) continue;
        const target = card.versionId ?? (tidyName(card.name) ? byName(tidyName(card.name))?.id : byName(NO_VERSION)?.id);
        if (target) keep[target] = [...(keep[target] ?? []), ...rejected];
      }
      setSaved(result.provider);
      setModels(result.models);
      setVersionList((all) => [...all.filter((v) => v.provider_id !== result.provider.id), ...result.versions]);
      setLoadedFor(result.provider.id);
      setApiKey("");
      setUpdatingKey(false);
      setRemoveKeyDraft(false);
      setBalanceEdit(null);
      setDrafts({});
      setVersionDrafts({});
      setNewCards(result.versions.length > 0 ? [] : [newCard()]);
      setExistingRows(keep);
      setReasons(Object.fromEntries(Object.values(keep).flat().map((r) => [r.key, reading.reasons[r.code.trim()]])));
      setDirty(true);
      onSaved();
      if (reading.closeable) {
        onNotify({ tone: "success", text: `${result.provider.display_name}: ${reading.detail}` });
        return onClose();
      }
      setOutcome({ ok: result.saved, text: reading.detail });
    } catch (e) {
      // Nothing was saved: the form keeps everything that was typed or changed, so Save can be pressed again.
      setProblem(messageOf(e, t("superAdmin.llms.failed", "That did not work. Try again.")));
    } finally {
      setBusy(false);
    }
  };

  const adding = !existing;
  const title = mode === "add" && !dirty ? t("superAdmin.llms.form.addTitle.tts", "Add TTS") : `${t("superAdmin.llms.form.editTitle", "Edit")} ${existing?.display_name ?? name}`;
  const close = () => (busy ? undefined : onClose());

  // Unsaved changes: anything typed or switched that Save would send. Reset puts it all back.
  const typedNewRows = Object.values(existingRows).some((rs) => rs.some((r) => r.code.trim()));
  const typedCards = newCards.some((c) => c.name.trim() || c.rows.some((r) => r.code.trim()));
  const unsaved =
    apiKey.trim() !== "" ||
    removeKeyDraft ||
    changes.length > 0 ||
    versionEdits.length > 0 ||
    balanceChanged(existing, balance) ||
    typedNewRows ||
    typedCards ||
    (!existing && name.trim() !== "");
  const reset = () => {
    if (!existing) setName("");
    setApiKey("");
    setUpdatingKey(false);
    setRemoveKeyDraft(false);
    setBalanceEdit(null);
    setDrafts({});
    setVersionDrafts({});
    setExistingRows({});
    setNewCards(versions.length > 0 ? [] : [newCard()]);
    setReasons({});
    setProblem(null);
    setOutcome(null);
  };
  const badge = existing ? keyBadge(existing) : null;
  const hasKey = !!existing?.has_credential;
  const pending = changes.length + versionEdits.length;

  // ------------------------------------------------------------------ pieces
  const renderRows = (card: VersionCard, first: boolean, hint?: string) => {
    // New rows are numbered after the models the version already has.
    const offset = card.versionId ? models.filter((m) => m.version_id === card.versionId).length : 0;
    return (
    <>
      <ul className="flex flex-col gap-4">
        {card.rows.map((row, index) => (
          <li key={row.key} data-scroll-key={row.key} className="flex scroll-mt-3 flex-col overflow-hidden rounded-2xl border border-[#cfe6d9] bg-white/70 shadow-[0_8px_20px_-14px_rgba(41,123,85,0.45)] transition-shadow focus-within:shadow-[0_10px_26px_-14px_rgba(41,123,85,0.6)]">
            <div className="flex items-center justify-between gap-3 border-b border-[#dcefe4] bg-[linear-gradient(180deg,#f7fcf9_0%,#e9f6ef_100%)] px-3.5 py-2.5 max-sm:py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span aria-hidden="true" className="flex h-7 w-7 max-sm:h-8 max-sm:w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-accent text-white shadow-[0_4px_10px_rgba(41,123,85,0.3)]"><Volume2 size={15} strokeWidth={2.2} /></span>
                <h4 className="font-display text-[14px] max-sm:text-[17px] font-bold tracking-tight text-ink">{t("superAdmin.llms.form.modelN", "Model")} {offset + index + 1}</h4>
                <span className="rounded-full bg-[#dff4e8] px-2 py-0.5 text-[11px] max-sm:text-[13px] font-bold leading-none text-[#1B7A47]">{t("superAdmin.llms.form.newBadge", "New")}</span>
              </div>
              {card.rows.length > 1 && (
                <DeleteIconButton onClick={() => removeRow(card, row.key)} label={t("superAdmin.llms.form.removeRow", "Remove this row")} />
              )}
            </div>
            <div className="min-w-0 p-3.5">
              <Field
                label={index === 0 ? t("superAdmin.tts.form.modelName", "Model name (optional)") : t("superAdmin.tts.form.modelNameMore", "Another model name")}
                hint={index === 0 && first ? hint : undefined}
              >
                <input
                  className={`${INPUT} font-mono ${reasons[row.key] ? "!border-status-danger" : ""}`}
                  value={row.code}
                  maxLength={150}
                  aria-invalid={reasons[row.key] ? true : undefined}
                  placeholder="e.g. gpt-4o-mini-tts"
                  onChange={(e) => setRow(card, row.key, e.target.value)}
                />
              </Field>
              {reasons[row.key] && (
                <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-[12px] max-sm:text-[15.5px] leading-snug text-status-danger-text">
                  <AlertTriangle size={13} aria-hidden="true" className="mt-0.5 shrink-0" />
                  <span>{reasons[row.key]}</span>
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
      <div>
        <BlueButton variant="outline" onClick={() => addRow(card)} className="h-9 px-3.5 text-[13px] max-sm:text-[17px] max-sm:h-10 max-sm:w-full max-sm:justify-center">
          <Plus size={14} aria-hidden="true" />
          {t("superAdmin.llms.form.addModel", "Add model")}
        </BlueButton>
      </div>
    </>
    );
  };

  const renderModel = (m: TtsModel, versionGone: boolean, n?: number) => {
    const d = draftFor(m);
    const on = draftSwitchOn(m, d);
    const changed = !versionGone && draftChanged(m, d);
    const struck = d.deleted || versionGone;
    return (
      <li key={m.id} className={`flex flex-col overflow-hidden rounded-2xl border border-[#cfe6d9] bg-white/70 shadow-[0_8px_20px_-14px_rgba(41,123,85,0.45)] transition-shadow focus-within:shadow-[0_10px_26px_-14px_rgba(41,123,85,0.6)] ${changed ? "!border-status-warning/60" : ""}`}>
        <div className="flex items-center justify-between gap-3 border-b border-[#dcefe4] bg-[linear-gradient(180deg,#f7fcf9_0%,#e9f6ef_100%)] px-3.5 py-2.5 max-sm:py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
            {n !== undefined && (
              <>
                <span aria-hidden="true" className="flex h-7 w-7 max-sm:h-8 max-sm:w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-accent text-white shadow-[0_4px_10px_rgba(41,123,85,0.3)]"><Volume2 size={15} strokeWidth={2.2} /></span>
                <h4 className="font-display text-[14px] max-sm:text-[17px] font-bold tracking-tight text-ink">{t("superAdmin.llms.form.modelN", "Model")} {n}</h4>
              </>
            )}
            {d.deleted && !versionGone ? (
            <Tag tone="warning">{t("superAdmin.tts.form.willDelete", "Will be deleted on Save")}</Tag>
          ) : (
            <>
              {d.is_deprecated && <Tag tone="muted">{t("superAdmin.tts.model.deprecated", "Deprecated")}</Tag>}
              {changed && <Tag tone="warning">{t("superAdmin.tts.form.notSaved", "Not saved yet")}</Tag>}
            </>
          )}
          </div>
          <span className="flex shrink-0 items-center gap-2.5">
            <span className={`text-[12.5px] max-sm:text-[15.5px] font-semibold ${d.is_active ? "text-[#1B7A47]" : "text-ink-muted"}`}>
              {d.is_active ? t("superAdmin.llms.form.enabledLabel", "Enabled") : t("superAdmin.llms.form.disabledLabel", "Disabled")}
            </span>
            <ToggleSwitch
              checked={d.is_active}
              onChange={(next) => setDraft(m, { ...d, is_active: next })}
              label={`${modelLabel(m)} ${t("superAdmin.llms.form.modelOn", "enabled")}`}
              disabled={busy || struck || (!d.is_active && !on.ok)}
              title={!d.is_active && !on.ok && on.reason ? t(on.reason.id, on.reason.text) : undefined}
            />
          </span>
        </div>
        <div className="flex flex-col gap-3 p-3.5">
          <span className={`text-[13px] max-sm:text-[17px] font-semibold text-ink ${m.model_code === NO_MODEL ? "" : "font-mono"} ${struck ? "line-through opacity-60" : ""}`}>{modelLabel(m)}</span>
        {!versionGone && (
          <div className="flex flex-wrap items-center gap-2 max-sm:grid max-sm:grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))]">
            {d.deleted ? (
              <BlueButton variant="outline" onClick={() => setDraft(m, { ...d, deleted: false })} disabled={busy} className="h-8 px-3 text-[12.5px] max-sm:text-[16px] max-sm:h-10 max-sm:justify-center max-sm:whitespace-nowrap">
                <Undo2 size={13} aria-hidden="true" />
                {t("superAdmin.tts.form.undoDelete", "Keep this model")}
              </BlueButton>
            ) : (
              <>
                <BlueButton variant="outline" onClick={() => setDraft(m, draftToggleDeprecated(m, d))} disabled={busy} className="h-8 px-3 text-[12.5px] max-sm:text-[16px] max-sm:h-10 max-sm:justify-center max-sm:whitespace-nowrap">
                  {d.is_deprecated ? t("superAdmin.tts.form.undeprecate", "Undo deprecate") : t("superAdmin.tts.form.deprecate", "Deprecate")}
                </BlueButton>
                <BlueButton variant="danger" onClick={() => setDraft(m, { ...d, deleted: true })} disabled={busy} className="h-8 px-3 text-[12.5px] max-sm:text-[16px] max-sm:h-10 max-sm:justify-center max-sm:whitespace-nowrap">
                  <Trash2 size={13} aria-hidden="true" />
                  {t("superAdmin.llms.deleteButton", "Delete")}
                </BlueButton>
              </>
            )}
          </div>
        )}
        </div>
      </li>
    );
  };

  const renderExistingVersion = (v: TtsVersion, index: number) => {
    const d = versionDraftFor(v);
    const changed = versionDraftChanged(v, d);
    const own = models.filter((m) => m.version_id === v.id);
    const card = cards.find((c) => c.versionId === v.id)!;
    const codeChanges = normalizeCode(d.code) !== v.version_code;
    return (
      <li key={v.id} className={`flex flex-col gap-4 rounded-2xl border p-4 ${d.deleted ? "border-status-warning/50 bg-white/30" : changed ? "border-status-warning/50 bg-white/40" : "border-white bg-white/40"}`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12.5px] max-sm:text-[16px] font-semibold text-ink">
            {t("superAdmin.tts.form.versionN", "Version")} {index + 1}
          </span>
          {d.deleted ? <Tag tone="warning">{t("superAdmin.tts.form.versionWillDelete", "Will be deleted on Save, with its models")}</Tag> : changed && <Tag tone="warning">{t("superAdmin.tts.form.notSaved", "Not saved yet")}</Tag>}
          <span className="ml-auto">
            {d.deleted ? (
              <BlueButton variant="outline" onClick={() => setVersionDraft(v, { ...d, deleted: false })} disabled={busy} className="h-8 px-3 text-[12.5px] max-sm:text-[16px] max-sm:h-10 max-sm:justify-center max-sm:whitespace-nowrap">
                <Undo2 size={13} aria-hidden="true" />
                {t("superAdmin.tts.form.keepVersion", "Keep this version")}
              </BlueButton>
            ) : (
              <BlueButton variant="danger" onClick={() => setVersionDraft(v, { ...d, deleted: true })} disabled={busy} className="h-8 px-3 text-[12.5px] max-sm:text-[16px] max-sm:h-10 max-sm:justify-center max-sm:whitespace-nowrap">
                <Trash2 size={13} aria-hidden="true" />
                {t("superAdmin.tts.form.deleteVersion", "Delete version")}
              </BlueButton>
            )}
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("superAdmin.tts.form.versionName", "Version name")}>
            <input className={INPUT} value={d.name} maxLength={100} disabled={busy || d.deleted} onChange={(e) => setVersionDraft(v, { ...d, name: e.target.value })} />
          </Field>
          <Field label={t("superAdmin.tts.form.versionCode", "Version code")}>
            <input
              className={`${INPUT} font-mono`}
              value={d.code}
              maxLength={50}
              spellCheck={false}
              autoComplete="off"
              disabled={busy || d.deleted}
              onChange={(e) => setVersionDraft(v, { ...d, code: e.target.value })}
            />
          </Field>
        </div>
        {codeChanges && !d.deleted && (
          <p role="status" className="rounded-xl bg-status-warning-bg/70 px-3 py-2 text-[12.5px] max-sm:text-[16px] leading-snug text-ink">
            {t("superAdmin.tts.form.codeWillChange", "The code changes from")} <span className="font-mono font-semibold">{v.version_code}</span> {t("superAdmin.tts.form.codeTo", "to")}{" "}
            <span className="font-mono font-semibold">{normalizeCode(d.code)}</span> {t("superAdmin.tts.form.codeOnSave", "when you press Save.")}{" "}
            {t("superAdmin.tts.form.codeWarn", "Anything that calls a model by the old code must be told.")}
          </p>
        )}
        {d.deleted ? (
          <p className="text-[12.5px] max-sm:text-[16px] leading-snug text-ink-muted">
            {own.length} {own.length === 1 ? t("superAdmin.agentStudio.providers.model", "model") : t("superAdmin.agentStudio.providers.models", "models")}{" "}
            {t("superAdmin.tts.form.goWithVersion", "of this version are deleted with it. A model that a tenant has blocks the delete.")}
          </p>
        ) : (
          <>
            {own.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-[12.5px] max-sm:text-[16px] font-medium text-ink">{t("superAdmin.tts.form.modelsOfVersion", "Models of this version")}</p>
                <ul className="flex flex-col gap-3">{own.map((m, i) => renderModel(m, false, i + 1))}</ul>
              </div>
            )}
            <fieldset className="flex flex-col gap-3" disabled={busy}>
              {renderRows(card, false)}
            </fieldset>
          </>
        )}
      </li>
    );
  };

  const renderNewCard = (card: VersionCard) => {
    const typedName = tidyName(card.name);
    const suggested = typedName ? suggestVersionCode(providerName, typedName) : "";
    return (
      <li key={card.key} data-scroll-key={card.key} className="flex scroll-mt-3 flex-col gap-4 rounded-2xl border border-white bg-white/40 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12.5px] max-sm:text-[16px] font-semibold text-ink">{typedName ? t("superAdmin.tts.form.newVersion", "New version") : t("superAdmin.tts.form.noVersionCard", "Models with no version")}</span>
          <span className="ml-auto"><DeleteIconButton onClick={() => setNewCards((all) => all.filter((c) => c.key !== card.key))} label={t("superAdmin.tts.form.removeVersionCard", "Remove this version")} /></span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label={t("superAdmin.tts.form.versionNameOptional", "Version name (optional)")}
            hint={t("superAdmin.tts.form.versionHint", "For example GPT-4o mini TTS. Leave it empty and the models go under \"no version provided\".")}
          >
            <input
              className={INPUT}
              value={card.name}
              maxLength={100}
              placeholder="e.g. GPT-4o mini TTS"
              disabled={busy}
              onChange={(e) => editNewCard(card.key, { name: e.target.value })}
            />
          </Field>
          <Field
            label={t("superAdmin.tts.form.versionCode", "Version code")}
            hint={t("superAdmin.tts.form.versionCodeHint", "The id used when a model is called. Made from the names until you type your own. Unique across all providers.")}
          >
            <input
              className={`${INPUT} font-mono`}
              value={card.code ?? suggested}
              maxLength={50}
              spellCheck={false}
              autoComplete="off"
              placeholder="e.g. openai-gpt-4o-mini-tts"
              disabled={busy || !typedName}
              // Clearing the box goes back to the code made from the names.
              onChange={(e) => editNewCard(card.key, { code: e.target.value === "" ? null : e.target.value })}
            />
          </Field>
        </div>
        <fieldset className="flex flex-col gap-3" disabled={busy}>
          {renderRows(
            card,
            true,
            adding && !typedName
              ? t("superAdmin.tts.form.modelHint", "Leave it empty if you have no model name. \"no model provided\" is then saved for this provider, so it can still be given to a tenant.")
              : undefined
          )}
        </fieldset>
      </li>
    );
  };

  return (
    <Drawer
      open
      glass
      icon={<Settings size={22} strokeWidth={2} aria-hidden="true" />}
      onClose={close}
      width="w-[640px] max-w-full"
      title={title}
      subtitle={
        mode === "add" && !saved
          ? t("superAdmin.tts.form.hint", "Type the provider name, paste its API key, then add its versions and their model names. It is saved exactly as typed. Nothing is checked with the provider.")
          : t("superAdmin.tts.form.hintEdit", "Change the key, add or change versions, or switch, deprecate or delete models. Nothing is saved until you press Save. Nothing is checked with the provider.")
      }
      footer={
        <FormFooter
          unsaved={unsaved}
          busy={busy}
          cancelLabel={dirty ? t("superAdmin.llms.form.done", "Done") : t("common.cancel", "Cancel")}
          saveLabel={busy ? t("superAdmin.tts.form.saving", "Saving...") : t("superAdmin.tts.form.save", "Save")}
          onCancel={close}
          onReset={reset}
          onSave={() => void submit()}
          saveDisabled={loadingModels || !versionsReady}
        />
      }
    >
      <div className="flex flex-col gap-5 px-6 py-5">
        {/* Provider */}
        <FormCard icon={<Building2 size={16} strokeWidth={2.2} />} title={t("superAdmin.llms.form.providerCard", "Provider details")} disabled={busy}>
          {!(mode === "add" && !saved) && <legend className="mb-1 text-[13px] max-sm:text-[17px] font-semibold text-ink">{t("superAdmin.llms.form.provider", "Provider")}</legend>}
          {mode === "add" && !saved ? (
            <Field label={t("superAdmin.llms.form.name", "Provider name")} hint={t("superAdmin.tts.form.nameHint", "Shown on screen, for example in Settings and Studio Controls.")}>
              <input className={INPUT} value={name} maxLength={100} placeholder="e.g. OpenAI" onChange={(e) => setName(e.target.value)} data-autofocus />
            </Field>
          ) : (
            <div className="flex items-center gap-3">
              <ProviderMark name={existing?.display_name ?? name} faded={!existing?.is_active} />
              <p className="text-[14.5px] max-sm:text-[17.5px] font-semibold text-ink">{existing?.display_name ?? name}</p>
              {badge && <Tag tone={badge.tone}>{t(badge.id, badge.text)}</Tag>}
            </div>
          )}
          {matched && (
            <p role="status" className="rounded-xl bg-status-warning-bg/70 px-3 py-2 text-[12.5px] max-sm:text-[16px] leading-snug text-ink">
              <span className="font-semibold">{matched.display_name}</span>{" "}
              {t("superAdmin.tts.form.matched", "already exists. Saving adds the key, the versions and the model names to it.")}
            </p>
          )}
        </FormCard>

        {/* API key */}
        <FormCard icon={<KeyRound size={16} strokeWidth={2.2} />} title={t("superAdmin.llms.form.keyCard", "API key")} disabled={busy}>
          {hasKey && <legend className="mb-1 text-[13px] max-sm:text-[17px] font-semibold text-ink">{t("superAdmin.tts.form.credential", "API key")}</legend>}
          {!hasKey ? (
            <Field
              label={t("superAdmin.llms.form.keyField", "API key")}
              hint={t("superAdmin.tts.form.keyHint", "Paste the key from the provider's console. It is hidden as you type, saved as typed and never shown again. One key serves every version of this provider.")}
            >
              <input
                type="password"
                className={`${INPUT} font-mono tracking-wide`}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                autoComplete="new-password"
                spellCheck={false}
                maxLength={4096}
                placeholder={t("superAdmin.llms.pasteKey", "Paste the key here")}
              />
            </Field>
          ) : (
            <>
              <p className="flex items-start gap-2 text-[12.5px] max-sm:text-[16px] leading-snug text-ink-muted">
                <KeyRound size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
                {t("superAdmin.tts.form.keyKept", "A key is saved. It is never shown again. Use Update key to replace it.")}
              </p>
              {removeKeyDraft ? (
                <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl bg-status-warning-bg/70 px-3 py-2 text-[12.5px] max-sm:text-[16px] leading-snug text-ink">
                  <span className="min-w-0 flex-1">
                    {t("superAdmin.tts.form.willRemoveKey", "The key will be deleted and the provider switched off when you press Save. Its models stop working for tenants.")}
                  </span>
                  <BlueButton variant="outline" onClick={toggleRemoveKey} disabled={busy} className="h-9 px-3.5 text-[13px] max-sm:text-[17px] max-sm:h-10 max-sm:justify-center max-sm:whitespace-nowrap">
                    <Undo2 size={14} aria-hidden="true" />
                    {t("superAdmin.tts.form.keepKey", "Keep the key")}
                  </BlueButton>
                </div>
              ) : updatingKey ? (
                <div className="flex flex-col gap-2.5">
                  <Field label={t("superAdmin.tts.form.newKey", "New API key")} hint={t("superAdmin.tts.form.newKeyHint", "It replaces the saved key when you press Save.")}>
                    <input
                      type="password"
                      className={`${INPUT} font-mono tracking-wide`}
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      autoComplete="new-password"
                      spellCheck={false}
                      maxLength={4096}
                      placeholder={t("superAdmin.llms.pasteKey", "Paste the key here")}
                      data-autofocus
                    />
                  </Field>
                  <div>
                    <BlueButton variant="outline" onClick={cancelUpdateKey} disabled={busy} className="h-9 px-3.5 text-[13px] max-sm:text-[17px] max-sm:h-10 max-sm:w-full max-sm:justify-center">
                      {t("superAdmin.tts.form.keepSavedKey", "Do not change the key")}
                    </BlueButton>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2.5 max-sm:grid max-sm:grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))]">
                  <BlueButton variant="outline" onClick={startUpdateKey} disabled={busy} className="h-9 px-3.5 text-[13px] max-sm:text-[17px] max-sm:h-10 max-sm:justify-center max-sm:whitespace-nowrap">
                    <KeyRound size={14} aria-hidden="true" />
                    {t("superAdmin.tts.form.updateKey", "Update key")}
                  </BlueButton>
                  <BlueButton variant="danger" onClick={toggleRemoveKey} disabled={busy} className="h-9 px-3.5 text-[13px] max-sm:text-[17px] max-sm:h-10 max-sm:justify-center max-sm:whitespace-nowrap">
                    <Trash2 size={14} aria-hidden="true" />
                    {t("superAdmin.llms.removeKey", "Remove key")}
                  </BlueButton>
                </div>
              )}
            </>
          )}
        </FormCard>

        {/* Account balance: credits or minutes, how many, what was paid */}
        <BalanceFields value={balance} onChange={setBalanceEdit} updatedAt={existing?.balance_updated_at ?? null} disabled={busy} />

        {/* Provider versions, each with its models */}
        <fieldset className="flex flex-col gap-3" disabled={busy}>
          <legend className="mb-1 text-[13px] max-sm:text-[17px] font-semibold text-ink">{t("superAdmin.tts.form.versions", "Provider versions")}</legend>
          <p className="text-[12px] max-sm:text-[15.5px] leading-snug text-ink-muted">
            {t("superAdmin.tts.form.versionsHint", "A provider can have many versions, for example GPT-4o mini TTS. Each version has its own models. The version code is the id used when a model is called.")}
          </p>
          {loadingModels || !versionsReady ? (
            <p className="py-4 text-center text-sm max-sm:text-[17px] text-ink-muted">{t("superAdmin.llms.form.loading", "Loading models...")}</p>
          ) : (
            <>
              {versions.length > 0 && <ul className="flex flex-col gap-4">{versions.map((v, i) => renderExistingVersion(v, i))}</ul>}
              <ul className="flex flex-col gap-4">{newCards.map((c) => renderNewCard(c))}</ul>
              <div>
                <BlueButton variant="outline" onClick={addCard} className="h-9 px-3.5 text-[13px] max-sm:text-[17px] max-sm:h-10 max-sm:w-full max-sm:justify-center">
                  <Plus size={14} aria-hidden="true" />
                  {t("superAdmin.tts.form.addVersion", "Add version")}
                </BlueButton>
              </div>
              <p className="text-[12px] max-sm:text-[15.5px] leading-snug text-ink-muted">
                {pending > 0
                  ? `${pending} ${t("superAdmin.tts.form.pending", "change(s) to existing versions and models will be saved when you press Save. Cancel throws them away.")}`
                  : versions.length > 0
                    ? t("superAdmin.tts.form.pendingNone", "Changes to these versions and models are saved when you press Save.")
                    : ""}
              </p>
            </>
          )}
        </fieldset>

        {outcome && (
          <p
            role="status"
            className={`flex items-start gap-2 rounded-xl px-3 py-2 text-[12.5px] max-sm:text-[16px] leading-snug ${outcome.ok ? "bg-status-success-bg text-status-success-text" : "bg-status-warning-bg/70 text-ink"}`}
          >
            {outcome.ok ? <CheckCircle2 size={15} aria-hidden="true" className="mt-0.5 shrink-0" /> : <AlertTriangle size={15} aria-hidden="true" className="mt-0.5 shrink-0" />}
            <span>{outcome.text}</span>
          </p>
        )}
        {problem && (
          <p role="alert" className="rounded-xl bg-status-danger-bg px-3 py-2 text-[12.5px] max-sm:text-[16px] leading-snug text-status-danger-text">
            {problem}
          </p>
        )}
      </div>
    </Drawer>
  );
}
