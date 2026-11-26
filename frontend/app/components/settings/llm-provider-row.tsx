"use client";

import { useState } from "react";
import { CheckCircle2, ChevronDown, KeyRound, ShieldCheck, Trash2, XCircle } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { Tag, ToggleSwitch } from "@/app/components/agent-studio/controls";
import { ProviderMark } from "@/app/components/agent-studio/provider-icon";
import { Modal } from "@/app/components/modal";
import { BlueButton } from "@/app/components/ui/blue-button";
import {
  removeLlmProviderKey,
  setLlmProviderKey,
  setLlmProviderStatus,
  validateLlmProviderKey,
  type CreditStatus,
  type KeyCheck,
  type LlmProvider,
} from "@/app/components/settings/llm-providers-api";
import type { ToastMessage } from "@/app/components/ui/status-toast";

/** The columns of the list. The header row in the tab uses the same one, so the labels line up with the cells. */
export const LLM_LIST_COLUMNS = "lg:grid lg:grid-cols-[minmax(0,1.5fr)_64px_128px_150px_minmax(0,1fr)_84px_132px] lg:items-center lg:gap-x-4";

const CREDIT_TONE = { available: "success", exhausted: "warning", unknown: "muted" } as const;
const MIN_KEY = 8;

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : null);

/**
 * One provider as a row of the Settings > LLMs list. The row shows its state and the on/off switch. "Add key" or "Manage key"
 * opens the key form under the row.
 *
 * The rules:
 * - A provider can be switched on only while it has a key. The first key added switches it on by itself.
 * - It can always be switched off by hand, and the key stays.
 * - Removing the key switches it off.
 * - The key is write only: it is encrypted by the server, stored on the provider row (sa_llm_providers) and never comes back,
 *   so the box starts empty every time.
 */
export function LlmProviderRow({
  provider,
  modelCount,
  onChanged,
  onNotify,
}: {
  provider: LlmProvider;
  modelCount: number;
  onChanged: (next: LlmProvider) => void;
  onNotify: (toast: ToastMessage) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState<"save" | "check" | "remove" | "status" | null>(null);
  /** The last check of the key, for this session. The saved fact is last_validated_at. */
  const [check, setCheck] = useState<KeyCheck | null>(null);
  const [confirm, setConfirm] = useState<"remove" | "off" | null>(null);

  const name = provider.display_name;
  const keyOk = apiKey.trim().length >= MIN_KEY && !/\s/.test(apiKey.trim());
  const credit = provider.credit_available_status as CreditStatus;
  const creditLabel = {
    available: t("superAdmin.llms.credit.available", "Credit available"),
    exhausted: t("superAdmin.llms.credit.exhausted", "No credit (429)"),
    unknown: t("superAdmin.llms.credit.unknown", "Credit not checked"),
  }[credit];
  // A stored key is one of three things: not checked yet, valid, or rejected (revoked or wrong). "Configured" alone hid the last.
  const keyTone = !provider.has_credential ? "warning" : provider.key_status === "valid" ? "success" : provider.key_status === "rejected" ? "danger" : "brand";
  const keyLabel = !provider.has_credential
    ? t("superAdmin.llms.keyNotSet", "No key")
    : provider.key_status === "valid"
      ? t("superAdmin.llms.keyValid", "Key valid")
      : provider.key_status === "rejected"
        ? t("superAdmin.llms.keyRejected", "Key rejected")
        : t("superAdmin.llms.keyUnchecked", "Key saved, not checked");
  const formId = `llm-key-${provider.id}`;
  const needsKey = !provider.has_credential && !provider.is_active;

  const run = async <T,>(kind: NonNullable<typeof busy>, work: () => Promise<T>, done: (result: T) => void) => {
    setBusy(kind);
    try {
      done(await work());
    } catch (e) {
      onNotify({ tone: "error", text: messageOf(e, t("superAdmin.llms.failed", "That did not work. Try again.")) });
    } finally {
      setBusy(null);
    }
  };

  const saveKey = () =>
    run(
      "save",
      () => setLlmProviderKey(provider.id, apiKey.trim(), label.trim() || null),
      (next) => {
        const switchedOn = next.is_active && !provider.is_active;
        onChanged(next);
        setApiKey("");
        setLabel("");
        setCheck(null);
        onNotify({
          tone: "success",
          text: `${name} ${switchedOn ? t("superAdmin.llms.keySavedOn", "key saved and the provider is switched on. The key is encrypted and cannot be shown again.") : t("superAdmin.llms.keySaved", "key saved. It is encrypted and cannot be shown again. Check it with Validate.")}`,
        });
      }
    );

  const validate = () =>
    run(
      "check",
      () => validateLlmProviderKey(provider.id),
      (result) => {
        setCheck(result);
        // The check settles the key's status and the provider's credit, so the row shows both without a reload.
        onChanged({
          ...provider,
          key_status: result.key_status,
          last_validated_at: result.last_validated_at,
          credit_available_status: result.credit_available_status,
          credit_status_checked_at: result.credit_status_checked_at,
        });
      }
    );

  const removeKey = () =>
    run(
      "remove",
      () => removeLlmProviderKey(provider.id),
      (next) => {
        onChanged(next);
        setCheck(null);
        onNotify({ tone: "success", text: `${name} ${t("superAdmin.llms.keyRemoved", "key removed and the provider is switched off. Its models are unavailable until a new key is added.")}` });
      }
    );

  const setStatus = (on: boolean) =>
    run(
      "status",
      () => setLlmProviderStatus(provider.id, on),
      (next) => {
        onChanged(next);
        onNotify({ tone: "success", text: `${name} ${on ? t("superAdmin.llms.switchedOn", "switched on.") : t("superAdmin.llms.switchedOff", "switched off.")}` });
      }
    );

  const flip = (next: boolean) => (next ? void setStatus(true) : setConfirm("off"));

  return (
    <li className="px-4 py-3.5">
      <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-2.5", LLM_LIST_COLUMNS)}>
        {/* Provider */}
        <div className="flex min-w-0 items-center gap-3 max-lg:basis-full">
          <ProviderMark name={name} faded={!provider.is_active} />
          <div className="min-w-0">
            <p className="truncate text-[14.5px] font-semibold text-ink">{name}</p>
            {provider.api_base_url && <p className="truncate text-[12px] text-ink-muted">{provider.api_base_url}</p>}
          </div>
        </div>

        {/* Models */}
        <p className="text-[13px] text-ink">
          <span className="lg:hidden text-ink-muted">{t("superAdmin.llms.col.models", "Models")}: </span>
          {modelCount}
        </p>

        {/* Key */}
        <div>
          <Tag tone={keyTone}>
            <KeyRound size={11} className="mr-1" aria-hidden="true" />
            {keyLabel}
          </Tag>
        </div>

        {/* Credit */}
        <div>
          <Tag tone={CREDIT_TONE[credit]}>{creditLabel}</Tag>
        </div>

        {/* Last checked */}
        <p className="min-w-0 truncate text-[12.5px] text-ink-muted">
          {provider.has_credential
            ? provider.last_validated_at
              ? `${t("superAdmin.llms.validatedAt", "Last checked")} ${when(provider.last_validated_at)}`
              : t("superAdmin.llms.neverValidated", "Not checked yet")
            : "-"}
        </p>

        {/* On or off. Needs a key to go on. Off is always allowed. */}
        <div className="flex items-center">
          <ToggleSwitch
            checked={provider.is_active}
            onChange={flip}
            label={`${name} ${t("superAdmin.llms.provider", "provider")}`}
            disabled={busy !== null || needsKey}
            title={needsKey ? t("superAdmin.llms.needsKey", "Add an API key to switch this provider on.") : undefined}
          />
        </div>

        {/* Key form */}
        <div className="flex justify-end max-lg:ml-auto">
          <BlueButton variant="outline" onClick={() => setOpen((o) => !o)} className="h-9 px-3.5 text-[13px]">
            <KeyRound size={14} aria-hidden="true" />
            {provider.has_credential ? t("superAdmin.llms.manageKey", "Manage key") : t("superAdmin.llms.addKeyShort", "Add key")}
            <ChevronDown size={14} aria-hidden="true" className={cn("transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} />
          </BlueButton>
        </div>
      </div>

      {open && (
        <form
          id={formId}
          className="mt-3.5 grid gap-3 rounded-2xl border border-white bg-white/60 p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,220px)]"
          onSubmit={(e) => {
            e.preventDefault();
            if (keyOk && busy === null) void saveKey();
          }}
        >
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-ink">
              {provider.has_credential ? t("superAdmin.llms.replaceKey", "Replace API key") : t("superAdmin.llms.addKey", "API key")}
            </span>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={provider.has_credential ? t("superAdmin.llms.keepKey", "Leave empty to keep the current key") : t("superAdmin.llms.pasteKey", "Paste the key here")}
              autoComplete="new-password"
              spellCheck={false}
              maxLength={4096}
              disabled={busy !== null}
              className="glass-pill h-10 w-full rounded-xl px-3 font-mono text-[13px] tracking-wide text-ink outline-none disabled:opacity-60"
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-ink">{t("superAdmin.llms.label", "Label (optional)")}</span>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={provider.credential_name ?? t("superAdmin.llms.labelExample", "e.g. Production")}
              maxLength={100}
              disabled={busy !== null}
              className="glass-pill h-10 w-full rounded-xl px-3 text-[13px] text-ink outline-none disabled:opacity-60"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2.5 md:col-span-2">
            <BlueButton type="submit" disabled={!keyOk || busy !== null} className="h-10 px-4">
              <KeyRound size={15} />
              {busy === "save" ? t("superAdmin.llms.saving", "Saving...") : t("superAdmin.llms.saveKey", "Save key")}
            </BlueButton>
            {provider.has_credential && (
              <>
                <BlueButton variant="outline" onClick={() => void validate()} disabled={busy !== null} className="h-10 px-4">
                  <ShieldCheck size={15} />
                  {busy === "check" ? t("superAdmin.llms.checking", "Checking...") : t("superAdmin.llms.validate", "Validate")}
                </BlueButton>
                <BlueButton variant="danger" onClick={() => setConfirm("remove")} disabled={busy !== null} className="h-10 px-4">
                  <Trash2 size={15} />
                  {t("superAdmin.llms.removeKey", "Remove key")}
                </BlueButton>
              </>
            )}
            {apiKey.length > 0 && !keyOk && (
              <span className="text-[12px] text-status-danger-text">{t("superAdmin.llms.keyShort", "A key has at least 8 characters and no spaces.")}</span>
            )}
          </div>
          {!provider.has_credential && (
            <p className="text-[12.5px] leading-snug text-ink-muted md:col-span-2">
              {t("superAdmin.llms.firstKeyNote", "Saving the first key also switches this provider on. You can switch it off by hand later; the key stays.")}
            </p>
          )}
          {check && (
            <p
              role="status"
              className={`flex items-start gap-2 rounded-xl px-3 py-2 text-[12.5px] leading-snug md:col-span-2 ${check.valid ? "bg-status-success-bg text-status-success-text" : "bg-status-danger-bg text-status-danger-text"}`}
            >
              {check.valid ? <CheckCircle2 size={15} aria-hidden="true" className="mt-0.5 shrink-0" /> : <XCircle size={15} aria-hidden="true" className="mt-0.5 shrink-0" />}
              <span>{check.detail}</span>
            </p>
          )}
        </form>
      )}

      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        width="max-w-[480px]"
        title={confirm === "remove" ? t("superAdmin.llms.removeTitle", "Remove this key?") : t("superAdmin.llms.offTitle", "Switch this provider off?")}
        footer={
          <>
            <BlueButton variant="outline" onClick={() => setConfirm(null)}>
              {t("common.cancel", "Cancel")}
            </BlueButton>
            <BlueButton
              variant="danger"
              onClick={() => {
                const action = confirm;
                setConfirm(null);
                if (action === "remove") void removeKey();
                else void setStatus(false);
              }}
            >
              {confirm === "remove" ? t("superAdmin.llms.removeConfirm", "Remove key") : t("superAdmin.llms.offConfirm", "Switch off")}
            </BlueButton>
          </>
        }
      >
        <p className="text-[13.5px] leading-snug text-ink">
          {confirm === "remove"
            ? t("superAdmin.llms.removeBody", "The stored key is deleted and cannot be recovered, and the provider is switched off. Every model of this provider becomes unavailable to every tenant until you add a key again.")
            : t("superAdmin.llms.offBody", "Every model of this provider becomes unavailable to every tenant at once. The key, the models and the tenant choices are kept, and come back when you switch it on again.")}
        </p>
      </Modal>
    </li>
  );
}
