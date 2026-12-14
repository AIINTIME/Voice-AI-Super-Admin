"use client";

import { useState } from "react";
import { Eye, EyeClosed, KeyRound, Trash2 } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Tag, ToggleSwitch } from "@/app/components/agent-studio/controls";
import { ProviderMark } from "@/app/components/agent-studio/provider-icon";
import { Modal } from "@/app/components/modal";
import { BlueButton } from "@/app/components/ui/blue-button";
import type { CreditStatus, LlmProvider, ProviderSettingsApi } from "@/app/components/settings/llm-providers-api";
import type { ToastMessage } from "@/app/components/ui/status-toast";

/** The columns of the list. The header row in the tab uses the same one, so the labels line up with the cells. The seven columns need about 1400px of window; below that each row stacks and labels itself (same switch in provider-settings-tab.tsx). */
export const LLM_LIST_COLUMNS = "min-[1400px]:grid min-[1400px]:grid-cols-[minmax(0,1.5fr)_64px_172px_150px_minmax(0,1fr)_84px_196px] min-[1400px]:items-center min-[1400px]:gap-x-4";

const CREDIT_TONE = { available: "success", exhausted: "warning", unknown: "muted" } as const;

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : null);

/**
 * One provider as a row of a Settings list (LLMs, STT or TTS): its state, the on/off switch, and Edit and Delete buttons.
 * Edit opens the form where the provider, its models and its API key are changed, checked and removed. Delete opens the hard
 * delete dialog (the provider, its key, its models and every tenant's access to them, for good).
 *
 * The rules:
 * - A provider can be switched on only while it has a key. The first key added switches it on by itself.
 * - It can always be switched off by hand, and the key stays.
 * - Removing the key (in Edit) switches it off.
 */
export function LlmProviderRow({
  api,
  provider,
  modelCount,
  onChanged,
  onNotify,
  onView,
  onDelete,
}: {
  /** The server this list talks to: the real one for LLMs, a sample one for speech. */
  api: ProviderSettingsApi;
  provider: LlmProvider;
  modelCount: number;
  onChanged: (next: LlmProvider) => void;
  onNotify: (toast: ToastMessage) => void;
  /** Opens the View panel for this provider. Edit is inside it. */
  onView: () => void;
  /** Opens the hard delete dialog for this provider. */
  onDelete: () => void;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);

  const name = provider.display_name;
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
  const needsKey = !provider.has_credential && !provider.is_active;

  const setStatus = async (on: boolean) => {
    setBusy(true);
    try {
      const next = await api.setStatus(provider.id, on);
      onChanged(next);
      onNotify({ tone: "success", text: `${name} ${on ? t("superAdmin.llms.switchedOn", "switched on.") : t("superAdmin.llms.switchedOff", "switched off.")}` });
    } catch (e) {
      onNotify({ tone: "error", text: messageOf(e, t("superAdmin.llms.failed", "That did not work. Try again.")) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="px-3 py-3.5 sm:px-4">
      <div className={`relative flex flex-wrap items-center gap-x-4 gap-y-2.5 ${LLM_LIST_COLUMNS}`}>
        {/* Provider */}
        <div className="flex min-w-0 items-center gap-3 max-[1399px]:basis-full max-[1399px]:pr-14">
          <ProviderMark name={name} faded={!provider.is_active} />
          <div className="min-w-0">
            <p className="truncate text-[14.5px] max-sm:text-[15.5px] font-semibold text-ink">{name}</p>
            <p className="truncate text-[12px] max-sm:text-[13.5px] text-ink-muted" title={provider.model_urls.join(", ")}>
              {provider.model_urls.length === 0
                ? t("superAdmin.llms.noUrlYet", "No URL yet")
                : provider.model_urls.length === 1
                  ? provider.model_urls[0]
                  : `${provider.model_urls[0]} +${provider.model_urls.length - 1} ${t("superAdmin.llms.moreUrls", "more")}`}
            </p>
          </div>
        </div>

        {/* Models */}
        <p className="text-center text-[13px] max-sm:text-[14.5px] text-ink">
          <span className="min-[1400px]:hidden text-ink-muted">{t("superAdmin.llms.col.models", "Models")}: </span>
          {modelCount}
        </p>

        {/* Key */}
        <div className="text-center">
          <Tag tone={keyTone}>
            <KeyRound size={11} className="mr-1" aria-hidden="true" />
            {keyLabel}
          </Tag>
        </div>

        {/* Credit */}
        <div className="text-center">
          <Tag tone={CREDIT_TONE[credit]}>{creditLabel}</Tag>
        </div>

        {/* Last checked */}
        <p className="min-w-0 truncate text-[12.5px] max-sm:text-[14px] text-ink-muted max-sm:basis-full">
          {provider.has_credential
            ? provider.last_validated_at
              ? `${t("superAdmin.llms.validatedAt", "Last checked")} ${when(provider.last_validated_at)}`
              : t("superAdmin.llms.neverValidated", "Not checked yet")
            : "-"}
        </p>

        {/* On or off. Needs a key to go on. Off is always allowed. */}
        {/* Stacked layout: the switch sits in the top-right corner of the card, level with the provider name. */}
        <div className="flex items-center justify-center max-[1399px]:absolute max-[1399px]:right-0 max-[1399px]:top-1.5">
          <ToggleSwitch
            checked={provider.is_active}
            onChange={(next) => (next ? void setStatus(true) : setConfirmOff(true))}
            label={`${name} ${t("superAdmin.llms.provider", "provider")}`}
            disabled={busy || needsKey}
            title={needsKey ? t("superAdmin.llms.needsKey", "Add an API key to switch this provider on.") : undefined}
          />
        </div>

        {/* Edit the provider, its models and its key */}
        <div className="flex flex-wrap items-center justify-end gap-2 max-[1399px]:ml-auto max-sm:ml-0 max-sm:grid max-sm:basis-full max-sm:grid-cols-2 max-sm:border-t max-sm:border-ink/10 max-sm:pt-3">
          <button
            type="button"
            onClick={onView}
            aria-label={`${t("superAdmin.tenants.view", "View")} ${name}`}
            className="group flex h-9 items-center gap-2 max-sm:justify-center [@media(pointer:coarse)]:h-11 rounded-xl border border-accent-violet-500/25 bg-white/60 px-3.5 max-sm:px-3 text-[13px] max-sm:text-[14.5px] font-semibold text-[#345746] transition-all duration-200 hover:-translate-y-px hover:border-accent-violet-500 focus-visible:-translate-y-px"
          >
            {/* Eye stays closed until the pointer or keyboard focus reaches the button. */}
            <span className="relative h-4 w-4 shrink-0" aria-hidden="true">
              <EyeClosed size={16} className="absolute inset-0 transition-opacity duration-200 group-hover:opacity-0 group-focus-visible:opacity-0 max-sm:hidden [@media(pointer:coarse)]:hidden" />
              <Eye size={16} className="absolute inset-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 max-sm:opacity-100 [@media(pointer:coarse)]:opacity-100" />
            </span>
            {t("superAdmin.tenants.view", "View")}
          </button>
          <BlueButton variant="danger" onClick={onDelete} className="h-9 px-3.5 text-[13px] max-sm:text-[14.5px] max-sm:justify-center max-sm:px-3 [@media(pointer:coarse)]:h-11" title={t("superAdmin.llms.deleteHint", "Delete the provider, its key and its models for good")}>
            <Trash2 size={14} aria-hidden="true" />
            {t("superAdmin.llms.deleteButton", "Delete")}
          </BlueButton>
        </div>
      </div>

      <Modal
        open={confirmOff}
        onClose={() => setConfirmOff(false)}
        width="max-w-[480px]"
        title={t("superAdmin.llms.offTitle", "Switch this provider off?")}
        footer={
          <>
            <BlueButton variant="outline" onClick={() => setConfirmOff(false)}>
              {t("common.cancel", "Cancel")}
            </BlueButton>
            <BlueButton
              variant="danger"
              onClick={() => {
                setConfirmOff(false);
                void setStatus(false);
              }}
            >
              {t("superAdmin.llms.offConfirm", "Switch off")}
            </BlueButton>
          </>
        }
      >
        <p className="text-[13.5px] max-sm:text-[15px] leading-snug text-ink">
          {t("superAdmin.llms.offBody", "Every model of this provider becomes unavailable to every tenant at once. The key, the models and the tenant choices are kept, and come back when you switch it on again.")}
        </p>
      </Modal>
    </li>
  );
}
