"use client";

import { useState } from "react";
import { KeyRound } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Tag, ToggleSwitch } from "@/app/components/agent-studio/controls";
import { ProviderMark } from "@/app/components/agent-studio/provider-icon";
import { Modal } from "@/app/components/modal";
import { BlueButton } from "@/app/components/ui/blue-button";
import {
  TELEPHONY_FIELD_SPECS,
  removeTelephonyCredentials,
  setTelephonyCredentials,
  setTelephonyProviderStatus,
  type TelephonyProvider,
} from "@/app/components/settings/telephony-api";
import type { ToastMessage } from "@/app/components/ui/status-toast";

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * One phone carrier (Twilio, Vobiz, AVOXI, Telnyx) as a card: its ready/not-ready state, the on/off switch, and an Edit
 * credentials form for its own fields (account_sid/auth_token/... — see TELEPHONY_FIELD_SPECS, which must stay in step
 * with the server's PROVIDER_FIELD_SPECS). Nothing here is checked with the carrier: a field value is saved exactly as
 * typed, and a carrier can only be switched on once every field its own list marks required is set.
 */
export function TelephonyProviderRow({
  provider,
  onChanged,
  onNotify,
}: {
  provider: TelephonyProvider;
  onChanged: (next: TelephonyProvider) => void;
  onNotify: (toast: ToastMessage) => void;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);

  const name = provider.display_name;
  const ready = provider.missing_fields.length === 0;

  const setStatus = async (on: boolean) => {
    setBusy(true);
    try {
      const next = await setTelephonyProviderStatus(provider.id, on);
      onChanged(next);
      onNotify({ tone: "success", text: `${name} ${on ? t("superAdmin.llms.switchedOn", "switched on.") : t("superAdmin.llms.switchedOff", "switched off.")}` });
    } catch (e) {
      onNotify({ tone: "error", text: messageOf(e, t("superAdmin.llms.failed", "That did not work. Try again.")) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="px-4 py-3.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 lg:grid lg:grid-cols-[minmax(0,1.6fr)_200px_84px_160px] lg:items-center">
        <div className="flex min-w-0 items-center gap-3 max-lg:basis-full">
          <ProviderMark name={name} faded={!provider.is_active} />
          <div className="min-w-0">
            <p className="truncate text-[14.5px] font-semibold text-ink">{name}</p>
            {provider.credential_label && <p className="truncate text-[12px] text-ink-muted">{provider.credential_label}</p>}
          </div>
        </div>

        <div>
          <Tag tone={ready ? "success" : "warning"}>
            <KeyRound size={11} className="mr-1" aria-hidden="true" />
            {ready
              ? t("superAdmin.telephony.ready", "Ready")
              : `${t("superAdmin.telephony.missing", "Needs")} ${provider.missing_fields.join(", ")}`}
          </Tag>
        </div>

        <div className="flex items-center">
          <ToggleSwitch
            checked={provider.is_active}
            onChange={(next) => void setStatus(next)}
            label={`${name} ${t("superAdmin.telephony.carrier", "carrier")}`}
            disabled={busy || (!provider.is_active && !ready)}
            title={!ready ? t("superAdmin.telephony.setFirst", "Set its required fields first.") : undefined}
          />
        </div>

        <div className="flex items-center justify-end max-lg:ml-auto">
          <BlueButton variant="outline" onClick={() => setEditing(true)} className="h-9 px-3.5 text-[13px]">
            <KeyRound size={14} aria-hidden="true" />
            {t("superAdmin.telephony.editCredentials", "Edit credentials")}
          </BlueButton>
        </div>
      </div>

      {editing && (
        <CredentialsModal
          provider={provider}
          onClose={() => setEditing(false)}
          onSaved={(next) => {
            onChanged(next);
            setEditing(false);
            onNotify({ tone: "success", text: `${name} ${t("superAdmin.telephony.saved", "credentials saved.")}` });
          }}
          onNotify={onNotify}
        />
      )}
    </li>
  );
}

function CredentialsModal({
  provider,
  onClose,
  onSaved,
  onNotify,
}: {
  provider: TelephonyProvider;
  onClose: () => void;
  onSaved: (next: TelephonyProvider) => void;
  onNotify: (toast: ToastMessage) => void;
}) {
  const t = useT();
  const specs = TELEPHONY_FIELD_SPECS[provider.provider_key] ?? [];
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(specs.map((f) => [f.name, ""])));
  const [label, setLabel] = useState(provider.credential_label ?? "");
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);

  const save = async () => {
    const fields = Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim() !== ""));
    if (Object.keys(fields).length === 0) {
      onNotify({ tone: "error", text: t("superAdmin.telephony.nothingTyped", "Type at least one field.") });
      return;
    }
    setSaving(true);
    try {
      const next = await setTelephonyCredentials(provider.id, fields, label);
      onSaved(next);
    } catch (e) {
      onNotify({ tone: "error", text: messageOf(e, t("superAdmin.llms.failed", "That did not work. Try again.")) });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setRemoving(true);
    try {
      const next = await removeTelephonyCredentials(provider.id);
      onSaved(next);
    } catch (e) {
      onNotify({ tone: "error", text: messageOf(e, t("superAdmin.llms.failed", "That did not work. Try again.")) });
    } finally {
      setRemoving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      dismissOnOverlay={false}
      title={`${provider.display_name} ${t("superAdmin.telephony.credentialsTitle", "credentials")}`}
      description={t(
        "superAdmin.telephony.credentialsHint",
        "Leave a field blank to keep what is already saved. Nothing here is checked with the carrier."
      )}
      footer={
        <>
          {provider.configured_fields.length > 0 && (
            <BlueButton variant="danger" onClick={() => void remove()} disabled={saving || removing} className="mr-auto">
              {removing ? t("superAdmin.telephony.removing", "Removing…") : t("superAdmin.telephony.removeAll", "Remove all credentials")}
            </BlueButton>
          )}
          <BlueButton variant="outline" onClick={onClose} disabled={saving || removing}>
            {t("common.cancel", "Cancel")}
          </BlueButton>
          <BlueButton onClick={() => void save()} disabled={saving || removing}>
            {saving ? t("superAdmin.telephony.saving", "Saving…") : t("common.save", "Save")}
          </BlueButton>
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        {specs.map((field) => (
          <label key={field.name} className="flex flex-col gap-1.5 text-[13px]">
            <span className="font-semibold text-ink">
              {field.label}
              {provider.configured_fields.includes(field.name) && (
                <span className="ml-2 text-[11px] font-normal text-ink-muted">{t("superAdmin.telephony.alreadySet", "already set")}</span>
              )}
            </span>
            <input
              type={field.secret ? "password" : "text"}
              autoComplete="off"
              data-autofocus={field === specs[0] ? true : undefined}
              value={values[field.name]}
              onChange={(e) => setValues((v) => ({ ...v, [field.name]: e.target.value }))}
              placeholder={provider.configured_fields.includes(field.name) ? "••••••••" : ""}
              className="h-10 rounded-xl border border-ink/15 bg-white/80 px-3 text-[13.5px] text-ink outline-none focus:border-accent-violet-500"
            />
          </label>
        ))}
        <label className="flex flex-col gap-1.5 text-[13px]">
          <span className="font-semibold text-ink">{t("superAdmin.telephony.labelField", "Note (optional)")}</span>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={t("superAdmin.telephony.labelPlaceholder", "Which account this is")}
            className="h-10 rounded-xl border border-ink/15 bg-white/80 px-3 text-[13.5px] text-ink outline-none focus:border-accent-violet-500"
          />
        </label>
      </div>
    </Modal>
  );
}
