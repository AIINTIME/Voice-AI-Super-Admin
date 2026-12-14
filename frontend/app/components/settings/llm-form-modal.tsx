"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Building2, CheckCircle2, Cpu, KeyRound, Plus, Settings, ShieldCheck, Trash2, XCircle } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { FieldSelect, ToggleSwitch } from "@/app/components/agent-studio/controls";
import { Drawer } from "@/app/components/ui/drawer";
import { canAutoFocus, scrollWithinPanel } from "@/app/components/settings/scroll-in-panel";
import { DeleteIconButton } from "@/app/components/ui/delete-icon-button";
import { FormCard } from "@/app/components/settings/form-card";
import { FormFooter } from "@/app/components/settings/form-footer";
import { BlueButton } from "@/app/components/ui/blue-button";
import type { KeyCheck, LlmProvider, ProviderSettingsApi, SetupInput } from "@/app/components/settings/llm-providers-api";
import { KIND_COPY, type SettingsKind } from "@/app/components/settings/provider-kinds";
import { formatLimit, limitText, tokenLimitForEdit, tokenLimitForNew, tokenLimitProblem, type TokenLimitProblem } from "@/app/components/settings/llm-token-limit";

const INPUT = "glass-pill h-10 max-sm:h-12 w-full rounded-xl px-3 text-[13px] max-sm:text-[17px] text-ink outline-none disabled:opacity-60";
const CODE_PATTERN = /^[a-z0-9][a-z0-9_-]{1,49}$/;
const MIN_KEY = 8;
const ADD_URL = "__add_url__";

/** One model row of the form. `modelId` is set for a model that is already in the registry. */
interface Row {
  key: string;
  modelId?: string;
  code: string;
  name: string;
  /** The URL this model is called at. */
  url: string;
  /** The URL box is showing as a text box (a new URL), not as the list of known URLs. */
  typingUrl: boolean;
  active: boolean;
  /** The code and URL the model had when the form opened. A different one is checked against its URL again. */
  originalCode?: string;
  originalUrl?: string;
  /** Why the last save did not take this row. */
  reason?: string;
}

let rowCounter = 0;
const blankRow = (url = ""): Row => ({ key: `row-${++rowCounter}`, code: "", name: "", url, typingUrl: url === "", active: true });

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);

/** A visible label above a field, with an optional one-line hint below it. Every input in the form uses it, so no box is unlabelled. */
function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[12.5px] max-sm:text-[16px] font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="text-[12px] max-sm:text-[15.5px] leading-snug text-ink-muted">{hint}</span>}
    </label>
  );
}

/** A URL that is complete enough to offer to the other rows. */
const looksLikeUrl = (value: string) => /^https:\/\/[^\s/]+\.[^\s/]+/i.test(value.trim());
const cleanUrl = (value: string) => value.trim().replace(/\/+$/, "");

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * Add LLM and Edit, one form. A provider, its API key and its models are saved together.
 *
 * The URL belongs to each model. A provider has ONE key, and its models can be at several URLs (DeepSeek has one address for the
 * OpenAI style and another for the Anthropic style). In a model row you pick a URL already used by this provider, or add a new one.
 *
 * On save the server asks every URL, with the key, for its real model list, and saves only the models their own URL lists. The ones
 * a URL does not list are skipped and shown here with the reason, so they can be fixed and saved again. Any error (the key is
 * rejected, a URL does not answer, no credit) saves nothing.
 *
 * Add always creates a NEW provider. To add models to one that exists, use Edit. The key is write only and starts empty.
 */
export function LlmFormModal({
  api,
  kind,
  mode,
  provider,
  onClose,
  onSaved,
  onNotify,
}: {
  /** The server this form talks to: the real one for LLMs, a sample one for speech. */
  api: ProviderSettingsApi;
  kind: SettingsKind;
  mode: "add" | "edit";
  /** The provider being edited. */
  provider?: LlmProvider;
  onClose: () => void;
  /** Called after anything was saved, checked or removed, so the list can reload. */
  onSaved: () => void;
  onNotify: (toast: { tone: "success" | "error"; text: string }) => void;
}) {
  const t = useT();
  const startsEditing = mode === "edit" && !!provider;

  // The provider this form works on. In Add it is empty until the first save creates it, and then the form behaves as Edit.
  const [target, setTarget] = useState<LlmProvider | null>(startsEditing ? provider : null);
  const editing = target !== null;
  const [hasKey, setHasKey] = useState(startsEditing ? provider.has_credential : false);

  const [name, setName] = useState(startsEditing ? provider.display_name : "");
  const [code, setCode] = useState("");
  /** The token limit as typed: one total for the provider, shared by all its models and by all tenants together. */
  const [limitInput, setLimitInput] = useState(startsEditing ? limitText(provider.token_limit) : "");
  const codeTouched = useRef(false);
  const [apiKey, setApiKey] = useState("");
  const [label, setLabel] = useState("");
  /** The result of "Check key now", and the two-step Remove key. */
  const [keyCheck, setKeyCheck] = useState<KeyCheck | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [initialRows] = useState<Row[]>(() => (startsEditing ? [] : [blankRow()]));
  const [rows, setRows] = useState<Row[]>(initialRows);
  /** The rows as they are saved. "Unsaved changes" and Reset compare with them. */
  const [savedRows, setSavedRows] = useState<Row[]>(initialRows);
  const [loadingRows, setLoadingRows] = useState(startsEditing);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** The result of the last save, to explain what was and was not saved. */
  const [outcome, setOutcome] = useState<{ saved: boolean; detail: string } | null>(null);
  /** True once something was saved, so closing the form reloads the list. */
  const [dirty, setDirty] = useState(false);

  // Edit: load the provider's models into the rows.
  const editId = startsEditing ? provider.id : null;
  useEffect(() => {
    if (!editId) return;
    let cancelled = false;
    api
      .listModels(editId)
      .then((models) => {
        if (cancelled) return;
        const loaded: Row[] = models.map((m) => ({
          key: `row-${++rowCounter}`,
          modelId: m.id,
          code: m.model_code,
          name: m.display_name,
          url: m.api_base_url,
          typingUrl: false,
          active: m.is_active,
          originalCode: m.model_code,
          originalUrl: m.api_base_url,
        }));
        setRows(loaded);
        setSavedRows(loaded);
      })
      .catch((e) => !cancelled && setProblem(messageOf(e, t("superAdmin.llms.form.loadFailed", "Could not load the models."))))
      .finally(() => !cancelled && setLoadingRows(false));
    return () => {
      cancelled = true;
    };
  }, [api, editId, t]);

  const limitMessage = (problem: TokenLimitProblem): string =>
    problem === "empty"
      ? t("superAdmin.llms.form.limitEmpty", "Enter the token limit. It is the total for this provider that all its tenants share.")
      : problem === "big"
        ? t("superAdmin.llms.form.limitBig", "That token limit is too large.")
        : t("superAdmin.llms.form.limitFormat", "The token limit is a whole number, for example 10000000.");

  const keyRequired = !hasKey;
  const changedRows = rows.filter((r) => r.modelId && ((r.originalCode && r.code.trim() !== r.originalCode) || (r.originalUrl && cleanUrl(r.url) !== r.originalUrl)));

  /** Every complete URL in the form, in order. The dropdown of each row offers these. */
  const knownUrls = useMemo(() => {
    const seen: string[] = [];
    for (const r of rows) {
      const u = cleanUrl(r.url);
      if (looksLikeUrl(u) && !seen.includes(u)) seen.push(u);
    }
    return seen;
  }, [rows]);

  const setRow = (key: string, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch, reason: undefined } : r)));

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

  const addRow = () => {
    const row = blankRow(knownUrls.length > 0 ? knownUrls[knownUrls.length - 1] : "");
    scrollTarget.current = row.key;
    setRows((all) => [...all, row]);
  };

  const submit = async () => {
    setProblem(null);
    const filled = rows.filter((r) => r.modelId || r.code.trim() || r.name.trim() || r.url.trim());
    const key = apiKey.trim();
    if (!editing) {
      if (!name.trim()) return setProblem(t("superAdmin.llms.form.needName", "Enter the provider name."));
      if (!CODE_PATTERN.test(code.trim())) return setProblem(t("superAdmin.llms.form.badCode", "The provider code uses lower case letters, numbers, - and _ (2 to 50 characters)."));
      if (filled.length === 0) return setProblem(t("superAdmin.llms.form.needModel", "Add at least one model. Its URL is used to check the key."));
    }
    const limitProblem = tokenLimitProblem(limitInput, !editing);
    if (limitProblem) return setProblem(limitMessage(limitProblem));
    if (keyRequired && !key) return setProblem(t("superAdmin.llms.form.needKey", "Enter the API key. A provider needs one so its models can be checked."));
    if (key && (key.length < MIN_KEY || /\s/.test(key))) return setProblem(t("superAdmin.llms.keyShort", "A key has at least 8 characters and no spaces."));
    if (filled.some((r) => !r.code.trim() || /\s/.test(r.code.trim()))) return setProblem(t("superAdmin.llms.form.badModelCode", "Each model needs a code with no spaces."));
    if (filled.some((r) => !looksLikeUrl(r.url))) return setProblem(t("superAdmin.llms.form.badUrl", "Each model needs an API URL that starts with https://"));
    const pairs = filled.map((r) => `${r.code.trim()}\n${cleanUrl(r.url)}`);
    if (new Set(pairs).size !== pairs.length) return setProblem(t("superAdmin.llms.form.dupModels", "The same model can appear once for each URL."));

    const models = filled.map((r) => ({
      ...(r.modelId ? { model_id: r.modelId, is_active: r.active } : {}),
      model_code: r.code.trim(),
      display_name: r.name.trim() || r.code.trim(),
      api_base_url: cleanUrl(r.url),
    }));
    const input: SetupInput = { models, ...(key ? { api_key: key, ...(label.trim() ? { credential_name: label.trim() } : {}) } : {}) };
    if (target) {
      input.provider_id = target.id;
      const edit: { display_name?: string; token_limit?: number } = {};
      if (name.trim() && name.trim() !== target.display_name) edit.display_name = name.trim();
      const newLimit = tokenLimitForEdit(limitInput, target.token_limit);
      if (newLimit !== undefined) edit.token_limit = newLimit;
      if (Object.keys(edit).length > 0) input.provider_edit = edit;
    } else {
      const newLimit = tokenLimitForNew(limitInput);
      input.provider = { provider_code: code.trim(), display_name: name.trim(), ...(newLimit !== undefined ? { token_limit: newLimit } : {}) };
    }

    setBusy(true);
    try {
      const result = await api.setup(input);
      // The server's reason for a model is keyed by its code and URL, so two rows with one code get their own.
      const reasons = new Map(result.rejected.map((r) => [r.model_code, r.reason]));
      setOutcome({ saved: result.saved, detail: result.detail });
      if (!result.saved) {
        // Nothing was written. Keep everything as typed, key included, so it can be retried, and say why next to each model.
        setRows((all) => all.map((r) => (reasons.has(r.code.trim()) ? { ...r, reason: reasons.get(r.code.trim()) } : r)));
        return;
      }

      setApiKey("");
      setLabel("");
      setKeyCheck(null);
      setDirty(true);
      onSaved();
      if (result.provider) {
        setTarget(result.provider);
        setHasKey(result.provider.has_credential);
        setName(result.provider.display_name);
        setLimitInput(limitText(result.provider.token_limit));
      }
      const refused = filled.filter((r) => reasons.has(r.code.trim()));
      if (refused.length === 0) {
        onNotify({ tone: "success", text: `${result.provider?.display_name ?? name}: ${result.detail}.` });
        return onClose();
      }
      // Some models were refused. Show the models that exist now, and the refused rows with the reason, to fix and save again.
      // A refused change to an existing model keeps that model's row, with the code and URL as typed.
      const refusedExisting = new Map(refused.filter((r) => r.modelId).map((r) => [r.modelId as string, r]));
      const stored: Row[] = result.models.map((m) => {
        const typed = refusedExisting.get(m.id);
        return {
          key: typed?.key ?? `row-${++rowCounter}`,
          modelId: m.id,
          code: typed ? typed.code : m.model_code,
          name: typed ? typed.name : m.display_name,
          url: typed ? typed.url : m.api_base_url,
          typingUrl: false,
          active: typed ? typed.active : m.is_active,
          originalCode: m.model_code,
          originalUrl: m.api_base_url,
          reason: typed ? reasons.get(typed.code.trim()) : undefined,
        };
      });
      const fresh = refused.filter((r) => !r.modelId).map((r) => ({ ...r, reason: reasons.get(r.code.trim()) }));
      setRows([...stored, ...fresh]);
      // What is saved now is what the server holds: the stored models with their server values.
      setSavedRows(
        stored.map((r) => {
          const m = result.models.find((x) => x.id === r.modelId);
          return m ? { ...r, code: m.model_code, name: m.display_name, url: m.api_base_url, active: m.is_active, reason: undefined } : r;
        })
      );
    } catch (e) {
      setProblem(messageOf(e, t("superAdmin.llms.failed", "That did not work. Try again.")));
    } finally {
      setBusy(false);
    }
  };

  /** Check the stored key now, with one read-only call at a model's URL. The row behind this form updates too. */
  const checkKey = async () => {
    if (!target) return;
    setBusy(true);
    setProblem(null);
    try {
      setKeyCheck(await api.checkKey(target.id));
      onSaved();
    } catch (e) {
      setProblem(messageOf(e, t("superAdmin.llms.failed", "That did not work. Try again.")));
    } finally {
      setBusy(false);
    }
  };

  /** Delete the stored key. The backend also switches the provider off, because a provider cannot be on without a key. */
  const removeKey = async () => {
    if (!target) return;
    setBusy(true);
    setProblem(null);
    setConfirmRemove(false);
    try {
      const next = await api.removeKey(target.id);
      setHasKey(next.has_credential);
      setKeyCheck(null);
      setDirty(true);
      onSaved();
      onNotify({ tone: "success", text: `${next.display_name} ${t("superAdmin.llms.keyRemoved", "key removed and the provider is switched off. Its models are unavailable until a new key is added.")}` });
    } catch (e) {
      setProblem(messageOf(e, t("superAdmin.llms.failed", "That did not work. Try again.")));
    } finally {
      setBusy(false);
    }
  };

  const title = editing ? `${t("superAdmin.llms.form.editTitle", "Edit")} ${target.display_name}` : t("superAdmin.llms.form.addTitle." + kind, KIND_COPY[kind].addLabel);
  const rejectedCount = rows.filter((r) => r.reason).length;
  const close = () => (busy ? undefined : onClose());

  // Unsaved changes: anything in the form that differs from what is saved. Reset puts it all back.
  const rowSig = (r: Row) => `${r.modelId ?? ""}|${r.code.trim()}|${r.name.trim()}|${cleanUrl(r.url)}|${r.active}`;
  const unsaved =
    !loadingRows &&
    (apiKey.trim() !== "" ||
      label.trim() !== "" ||
      (target ? name.trim() !== target.display_name || limitInput.trim() !== limitText(target.token_limit) : name.trim() !== "" || code.trim() !== "" || limitInput.trim() !== "") ||
      rows.length !== savedRows.length ||
      rows.some((r, i) => rowSig(r) !== rowSig(savedRows[i])));
  const reset = () => {
    setName(target ? target.display_name : "");
    setCode("");
    codeTouched.current = false;
    setLimitInput(target ? limitText(target.token_limit) : "");
    setApiKey("");
    setLabel("");
    setKeyCheck(null);
    setConfirmRemove(false);
    setRows(savedRows.map((r) => ({ ...r, reason: undefined })));
    setProblem(null);
    setOutcome(null);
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
        editing
          ? t("superAdmin.llms.form.hintEdit", "Every new model or changed URL is checked against that URL's own model list. Only models it lists are saved.")
          : t("superAdmin.llms.form.hintAdd", "Creates a new provider. To add models to a provider that already exists, use Edit on its row. Every model is checked against its own URL.")
      }
      footer={
        <FormFooter
          unsaved={unsaved}
          busy={busy}
          cancelLabel={dirty ? t("superAdmin.llms.form.done", "Done") : t("common.cancel", "Cancel")}
          saveLabel={busy ? t("superAdmin.llms.form.checking", "Checking and saving...") : t("superAdmin.llms.form.save", "Check and save")}
          onCancel={close}
          onReset={reset}
          onSave={() => void submit()}
          saveDisabled={loadingRows}
        />
      }
    >
      <div className="flex flex-col gap-5 px-6 py-5">
        {/* Provider */}
        <FormCard icon={<Building2 size={16} strokeWidth={2.2} />} title={t("superAdmin.llms.form.providerCard", "Provider details")} disabled={busy}>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="flex min-w-0 flex-col gap-1.5">
              <span className="text-[12.5px] max-sm:text-[16px] font-medium text-ink">{t("superAdmin.llms.form.name", "Provider name")}</span>
              <input
                className={INPUT}
                value={name}
                maxLength={100}
                placeholder="e.g. Mistral AI"
                onChange={(e) => {
                  setName(e.target.value);
                  if (!editing && !codeTouched.current) setCode(slug(e.target.value));
                }}
              />
              <span className="text-[12px] max-sm:text-[15.5px] leading-snug text-ink-muted">{t("superAdmin.llms.form.nameHelp", "Shown on screen, for example in Settings and Studio Controls. You can change it later.")}</span>
            </label>
            {!editing && (
              <label className="flex min-w-0 flex-col gap-1.5">
                <span className="text-[12.5px] max-sm:text-[16px] font-medium text-ink">{t("superAdmin.llms.form.code", "Provider code")}</span>
                <input
                  className={INPUT}
                  value={code}
                  maxLength={50}
                  placeholder="e.g. mistral"
                  onChange={(e) => {
                    codeTouched.current = true;
                    setCode(e.target.value.toLowerCase());
                  }}
                />
                <span className="text-[12px] max-sm:text-[15.5px] leading-snug text-ink-muted">
                  {t("superAdmin.llms.form.codeHelp", "A short internal id: lower case letters, numbers, - and _. It cannot be changed later.")}
                </span>
              </label>
            )}
            <Field
              label={t("superAdmin.llms.form.limit", "Token limit")}
              hint={
                editing && target && target.token_limit !== null
                  ? `${t("superAdmin.llms.form.limitSaved", "Saved")}: ${formatLimit(target.token_limit)} ${t("superAdmin.llms.form.limitUnit", "tokens")}. ${t("superAdmin.llms.form.limitHelp", "One total for all this provider's models. All tenants together cannot be given more. It cannot be set below what tenants already hold.")}`
                  : t("superAdmin.llms.form.limitHelpNew", "One total for all this provider's models, for example 10000000. All tenants together cannot be given more. You can change it later.")
              }
            >
              <input
                className={INPUT}
                inputMode="numeric"
                value={limitInput}
                maxLength={20}
                placeholder="e.g. 10000000"
                onChange={(e) => setLimitInput(e.target.value)}
                aria-label={t("superAdmin.llms.form.limit", "Token limit")}
              />
            </Field>
          </div>
        </FormCard>

        {/* Key */}
        <FormCard icon={<KeyRound size={16} strokeWidth={2.2} />} title={t("superAdmin.llms.form.keyCard", "API key")} disabled={busy}>
          <Field
            label={t("superAdmin.llms.form.keyField", "API key")}
            hint={t("superAdmin.llms.form.keyFieldHint", "Create it in the provider's console and paste it here. It is hidden as you type and never shown again.")}
          >
            <input
              type="password"
              className={`${INPUT} font-mono tracking-wide`}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              autoComplete="new-password"
              spellCheck={false}
              maxLength={4096}
              placeholder={hasKey ? t("superAdmin.llms.keepKey", "Leave empty to keep the current key") : t("superAdmin.llms.pasteKey", "Paste the key here")}
            />
          </Field>
          <Field
            label={t("superAdmin.llms.form.labelField", "Key label (optional)")}
            hint={t("superAdmin.llms.form.labelHint", "A name only you see, to tell keys apart, for example Production.")}
          >
            <input className={INPUT} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={100} placeholder={t("superAdmin.llms.labelExample", "e.g. Production")} />
          </Field>
          <p className="text-[12px] max-sm:text-[15.5px] leading-snug text-ink-muted">
            {hasKey
              ? t("superAdmin.llms.form.keyKept", "This provider has one key for all its URLs. It is used to check the models unless you paste a new one.")
              : t("superAdmin.llms.form.keyNew", "One key for all of this provider's URLs. It is encrypted, never shown again, and used now to ask each URL which models it has. The first key switches the provider on.")}
          </p>
          {hasKey && editing && (
            <div className="flex flex-wrap items-center gap-2.5 pt-1 max-sm:grid max-sm:grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))]">
              <BlueButton variant="outline" onClick={() => void checkKey()} disabled={busy} className="h-9 px-3.5 text-[13px] max-sm:text-[17px] max-sm:h-10 max-sm:justify-center max-sm:whitespace-nowrap">
                <ShieldCheck size={14} aria-hidden="true" />
                {t("superAdmin.llms.validate", "Check key now")}
              </BlueButton>
              {confirmRemove ? (
                <span className="flex flex-wrap items-center gap-2 text-[12.5px] max-sm:text-[16px] text-ink max-sm:col-span-full">
                  {t("superAdmin.llms.form.removeAsk", "Delete the key and switch the provider off?")}
                  <BlueButton variant="danger" onClick={() => void removeKey()} disabled={busy} className="h-9 px-3.5 text-[13px] max-sm:text-[17px] max-sm:h-10 max-sm:justify-center max-sm:whitespace-nowrap">
                    {t("superAdmin.llms.removeConfirm", "Remove key")}
                  </BlueButton>
                  <BlueButton variant="outline" onClick={() => setConfirmRemove(false)} disabled={busy} className="h-9 px-3.5 text-[13px] max-sm:text-[17px] max-sm:h-10 max-sm:justify-center max-sm:whitespace-nowrap">
                    {t("superAdmin.llms.form.keep", "Keep")}
                  </BlueButton>
                </span>
              ) : (
                <BlueButton variant="danger" onClick={() => setConfirmRemove(true)} disabled={busy} className="h-9 px-3.5 text-[13px] max-sm:text-[17px] max-sm:h-10 max-sm:justify-center max-sm:whitespace-nowrap">
                  <Trash2 size={14} aria-hidden="true" />
                  {t("superAdmin.llms.removeKey", "Remove key")}
                </BlueButton>
              )}
            </div>
          )}
          {keyCheck && (
            <p
              role="status"
              className={`flex items-start gap-2 rounded-xl px-3 py-2 text-[12.5px] max-sm:text-[16px] leading-snug ${keyCheck.valid ? "bg-status-success-bg text-status-success-text" : "bg-status-danger-bg text-status-danger-text"}`}
            >
              {keyCheck.valid ? <CheckCircle2 size={15} aria-hidden="true" className="mt-0.5 shrink-0" /> : <XCircle size={15} aria-hidden="true" className="mt-0.5 shrink-0" />}
              <span>{keyCheck.detail}</span>
            </p>
          )}
        </FormCard>

        {/* Models */}
        <fieldset className="flex flex-col gap-3" disabled={busy}>
          <legend className="sr-only">{t("superAdmin.llms.form.models", "Models")}</legend>
          {loadingRows ? (
            <p className="py-4 text-center text-sm max-sm:text-[17px] text-ink-muted">{t("superAdmin.llms.form.loading", "Loading models...")}</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {rows.map((row, index) => {
                const own = cleanUrl(row.url);
                // The URLs this row can pick: every complete URL in the form, and its own current one so the box never shows blank.
                const options = [...new Set([...knownUrls, ...(own ? [own] : [])])];
                const showList = !row.typingUrl && options.length > 0;
                return (
                  <li
                    key={row.key}
                    data-scroll-key={row.key}
                    className="flex scroll-mt-3 flex-col overflow-hidden rounded-2xl border border-[#cfe6d9] bg-white/70 shadow-[0_8px_20px_-14px_rgba(41,123,85,0.45)] transition-shadow focus-within:shadow-[0_10px_26px_-14px_rgba(41,123,85,0.6)]"
                  >
                    {/* Header: the number of the model, and its switch (a saved model) or the remove button (a new row) */}
                    <div className="flex items-center justify-between gap-3 border-b border-[#dcefe4] bg-[linear-gradient(180deg,#f7fcf9_0%,#e9f6ef_100%)] px-3.5 py-2.5 max-sm:py-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span aria-hidden="true" className="flex h-7 w-7 max-sm:h-8 max-sm:w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-accent text-white shadow-[0_4px_10px_rgba(41,123,85,0.3)]"><Cpu size={15} strokeWidth={2.2} /></span>
                        <h4 className="font-display text-[14px] max-sm:text-[17px] font-bold tracking-tight text-ink">{t("superAdmin.llms.form.modelN", "Model")} {index + 1}</h4>
                        {!row.modelId && <span className="rounded-full bg-[#dff4e8] px-2 py-0.5 text-[11px] max-sm:text-[13px] font-bold leading-none text-[#1B7A47]">{t("superAdmin.llms.form.newBadge", "New")}</span>}
                      </div>
                      {row.modelId ? (
                        <span className="flex shrink-0 items-center gap-2.5">
                          <span className={`text-[12.5px] max-sm:text-[15.5px] font-semibold ${row.active ? "text-[#1B7A47]" : "text-ink-muted"}`}>
                            {row.active ? t("superAdmin.llms.form.enabledLabel", "Enabled") : t("superAdmin.llms.form.disabledLabel", "Disabled")}
                          </span>
                          <ToggleSwitch checked={row.active} onChange={(next) => setRow(row.key, { active: next })} label={`${row.code} ${t("superAdmin.llms.form.modelOn", "enabled")}`} />
                        </span>
                      ) : (
                        <DeleteIconButton onClick={() => setRows((all) => all.filter((r) => r.key !== row.key))} label={t("superAdmin.llms.form.removeRow", "Remove this row")} />
                      )}
                    </div>

                    <div className="flex flex-col gap-3 p-3.5">
                      <div className="grid gap-3 md:grid-cols-2 md:items-start">
                      <Field label={t("superAdmin.llms.form.modelCodeLabel", "Model code")} hint={t("superAdmin.llms.form.modelCodeHint", "Exactly as the provider names it")}>
                                              <input
                                                className={`${INPUT} font-mono ${row.reason ? "!border-status-danger" : ""}`}
                                                value={row.code}
                                                maxLength={150}
                                                placeholder="e.g. gpt-4o"
                                                aria-invalid={row.reason ? true : undefined}
                                                onChange={(e) => setRow(row.key, { code: e.target.value })}
                                              />
                                            </Field>
                      <Field label={t("superAdmin.llms.form.modelNameLabel", "Display name (optional)")} hint={t("superAdmin.llms.form.modelNameHint", "Shown on screen. Empty uses the model code")}>
                                              <input
                                                className={INPUT}
                                                value={row.name}
                                                maxLength={150}
                                                placeholder="e.g. GPT-4o"
                                                onChange={(e) => setRow(row.key, { name: e.target.value })}
                                              />
                                            </Field>
                      </div>

                {/* The URL of this model */}
                                    <div className="flex flex-col gap-1.5">
                                      <span className="text-[12.5px] max-sm:text-[16px] font-medium text-ink">{t("superAdmin.llms.form.urlLabel", "API URL")}</span>
                                      {showList ? (
                                        <FieldSelect
                                          label={t("superAdmin.llms.form.urlLabel", "API URL")}
                                          value={own}
                                          onChange={(next) => (next === ADD_URL ? setRow(row.key, { typingUrl: true, url: "" }) : setRow(row.key, { url: next }))}
                                          options={[...options.map((u) => ({ value: u, label: u })), { value: ADD_URL, label: t("superAdmin.llms.form.addUrl", "Add new URL...") }]}
                                          className="w-full max-sm:[&_select]:h-12 max-sm:[&_select]:text-[17px]"
                                        />
                                      ) : (
                                        <div className="flex items-center gap-2">
                                          <input
                                            className={`${INPUT} font-mono`}
                                            value={row.url}
                                            maxLength={500}
                                            placeholder="e.g. https://api.openai.com/v1"
                                            aria-label={t("superAdmin.llms.form.urlLabel", "API URL")}
                                            onChange={(e) => setRow(row.key, { url: e.target.value })}
                                          />
                                          {options.length > 0 && (
                                            <button
                                              type="button"
                                              onClick={() => setRow(row.key, { typingUrl: false, url: knownUrls[0] ?? "" })}
                                              className="shrink-0 rounded-full border border-accent-violet-500/25 bg-white/70 px-3 py-1.5 text-xs max-sm:text-[15.5px] font-medium text-[#345746] transition-all duration-200 hover:border-accent-violet-500"
                                            >
                                              {t("superAdmin.llms.form.pickUrl", "Pick a URL")}
                                            </button>
                                          )}
                                        </div>
                                      )}
                                      <span className="text-[12px] max-sm:text-[15.5px] leading-snug text-ink-muted">{t("superAdmin.llms.form.urlHint", "Where this model is called. Starts with https://")}</span>
                                    </div>
                                    {row.reason && (
                                      <p role="alert" className="flex items-start gap-1.5 text-[12px] max-sm:text-[15.5px] leading-snug text-status-danger-text">
                                        <AlertTriangle size={13} aria-hidden="true" className="mt-0.5 shrink-0" />
                                        <span>{row.reason}</span>
                                      </p>
                                    )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <div>
            <BlueButton variant="outline" onClick={addRow} className="h-9 px-3.5 text-[13px] max-sm:text-[17px] max-sm:h-10 max-sm:w-full max-sm:justify-center">
              <Plus size={14} aria-hidden="true" />
              {t("superAdmin.llms.form.addModel", "Add model")}
            </BlueButton>
          </div>
          {changedRows.length > 0 && (
            <p className="rounded-xl bg-status-warning-bg/70 px-3 py-2 text-[12.5px] max-sm:text-[16px] leading-snug text-ink">
              {t(
                "superAdmin.llms.form.codeChange",
                "You are changing the code or URL of an existing model. Tenants keep their allocation, but anything that refers to the old code or URL must use the new one."
              )}
            </p>
          )}
        </fieldset>

        {outcome && (
          <p
            role="status"
            className={`flex items-start gap-2 rounded-xl px-3 py-2 text-[12.5px] max-sm:text-[16px] leading-snug ${outcome.saved && rejectedCount === 0 ? "bg-status-success-bg text-status-success-text" : "bg-status-warning-bg/70 text-ink"}`}
          >
            {outcome.saved && rejectedCount === 0 ? <CheckCircle2 size={15} aria-hidden="true" className="mt-0.5 shrink-0" /> : <AlertTriangle size={15} aria-hidden="true" className="mt-0.5 shrink-0" />}
            <span>
              {outcome.saved
                ? `${outcome.detail}. ${rejectedCount > 0 ? t("superAdmin.llms.form.fixRest", "Fix the models marked in red and save again.") : ""}`
                : `${t("superAdmin.llms.form.notSaved", "Nothing was saved.")} ${outcome.detail}.`}
            </span>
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
