"use client";

import { useState } from "react";
import { Eye, EyeClosed, KeyRound, Trash2 } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Tag, ToggleSwitch } from "@/app/components/agent-studio/controls";
import { ProviderMark } from "@/app/components/agent-studio/provider-icon";
import { Modal } from "@/app/components/modal";
import { BlueButton } from "@/app/components/ui/blue-button";
import { setSttProviderStatus, type SttProvider } from "@/app/components/settings/stt-api";
import { keyBadge, switchOnBlock } from "@/app/components/settings/stt-view";
import type { ToastMessage } from "@/app/components/ui/status-toast";

/** The columns of the list: provider, versions, models, key, on or off, actions. The header row in the tab uses the same one. Only the last column is fixed (Provider keeps at least 160px, so the table needs about 1200px of window and stacks below that, as in the tabs that use it): the others share the spare width, so the numbers, key tag and switch stay spread out and not pushed against the actions. */
export const STT_LIST_COLUMNS = "min-[1200px]:grid min-[1200px]:grid-cols-[minmax(160px,1.8fr)_minmax(76px,0.6fr)_minmax(72px,0.6fr)_minmax(150px,1fr)_minmax(84px,0.6fr)_196px] min-[1200px]:items-center min-[1200px]:gap-x-4";

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * One speech to text provider as a row: its state, the on/off switch, and View and Delete.
 *
 * The rules, which the server enforces too:
 * - A provider can be switched on only while it has an API key. The first key added switches it on by itself.
 * - It can always be switched off by hand. Its models and the tenants' choices are kept and come back when it is switched on again.
 * - Nothing is checked with the provider, so a row shows only whether a key is saved, not whether it works.
 */
export function SttProviderRow({
  provider,
  onChanged,
  onNotify,
  onView,
  onDelete,
}: {
  provider: SttProvider;
  /** Called with the provider as the server returned it after a switch. */
  onChanged: (next: SttProvider) => void;
  onNotify: (toast: ToastMessage) => void;
  /** Opens the View panel for this provider. Edit is inside it. */
  onView: () => void;
  onDelete: () => void;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);

  const name = provider.display_name;
  const key = keyBadge(provider);
  const block = switchOnBlock(provider);
  const blocked = !provider.is_active && block !== null;

  const setStatus = async (on: boolean) => {
    setBusy(true);
    try {
      const next = await setSttProviderStatus(provider.id, on);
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
      <div className={`relative flex flex-wrap items-center gap-x-4 gap-y-2.5 ${STT_LIST_COLUMNS}`}>
        {/* Provider */}
        <div className="flex min-w-0 items-center gap-3 max-[1199px]:basis-full max-[1199px]:pr-14">
          <ProviderMark name={name} faded={!provider.is_active} />
          <div className="min-w-0">
            <p className="truncate text-[14.5px] max-sm:text-[15.5px] font-semibold text-ink">{name}</p>
            {provider.credential_name && <p className="truncate text-[12px] max-sm:text-[13.5px] text-ink-muted">{provider.credential_name}</p>}
          </div>
        </div>

        {/* Versions */}
        <p className="text-center text-[13px] max-sm:text-[14.5px] text-ink">
          <span className="text-ink-muted min-[1200px]:hidden">{t("superAdmin.stt.col.versions", "Versions")}: </span>
          {provider.version_count}
        </p>

        {/* Models */}
        <p className="text-center text-[13px] max-sm:text-[14.5px] text-ink">
          <span className="text-ink-muted min-[1200px]:hidden">{t("superAdmin.llms.col.models", "Models")}: </span>
          {provider.model_count}
        </p>

        {/* Key */}
        <div className="text-center">
          <Tag tone={key.tone}>
            <KeyRound size={11} className="mr-1" aria-hidden="true" />
            {t(key.id, key.text)}
          </Tag>
        </div>

        {/* On or off */}
        {/* Stacked layout: the switch sits in the top-right corner of the card, level with the provider name. */}
        <div className="flex items-center justify-center max-[1199px]:absolute max-[1199px]:right-0 max-[1199px]:top-1.5">
          <ToggleSwitch
            checked={provider.is_active}
            onChange={(next) => (next ? void setStatus(true) : setConfirmOff(true))}
            label={`${name} ${t("superAdmin.llms.provider", "provider")}`}
            disabled={busy || blocked}
            title={blocked && block ? t(block.id, block.text) : undefined}
          />
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 max-[1199px]:ml-auto max-sm:ml-0 max-sm:grid max-sm:basis-full max-sm:grid-cols-2 max-sm:border-t max-sm:border-ink/10 max-sm:pt-3">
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
          {t(
            "superAdmin.stt.offBody",
            "Every model of this provider becomes unavailable to every tenant at once. The key, the models and the tenant choices are kept, and come back when you switch it on again."
          )}
        </p>
      </Modal>
    </li>
  );
}
