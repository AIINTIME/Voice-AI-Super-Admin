"use client";

import { useEffect, useState } from "react";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Tag, ToggleSwitch } from "@/app/components/agent-studio/controls";
import { ProviderMark } from "@/app/components/agent-studio/provider-icon";
import { Modal } from "@/app/components/modal";
import { BlueButton } from "@/app/components/ui/blue-button";
import {
  CONCURRENT_CALLS_MAX,
  TELEPHONY_FIELD_SPECS,
  getTelephonyCredentials,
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
  const empty = () => Object.fromEntries(specs.map((f) => [f.name, ""]));
  const [values, setValues] = useState<Record<string, string>>(empty);
  // What was saved when the form opened. A field is sent on Save only if it is filled in and differs from this.
  const [saved, setSaved] = useState<Record<string, string>>(empty);
  // True while the saved values are being fetched. A carrier with nothing saved has nothing to fetch.
  const [loading, setLoading] = useState(provider.configured_fields.length > 0);
  const [label, setLabel] = useState(provider.credential_label ?? "");
  // Shown as saved (it is not a secret). Cleared means "keep the saved number".
  const [concurrent, setConcurrent] = useState(String(provider.concurrent_calls));
  // Secret fields are dots until the eye is pressed. The eye shows only what is typed now: a saved secret is never sent back.
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);

  // The saved values are fetched when the form opens, never with the list. The server records each view in the audit log.
  useEffect(() => {
    if (provider.configured_fields.length === 0) return;
    let cancelled = false;
    getTelephonyCredentials(provider.id)
      .then(({ fields }) => {
        if (cancelled) return;
        const filled = { ...empty(), ...fields };
        setValues(filled);
        setSaved(filled);
      })
      .catch((e) => !cancelled && onNotify({ tone: "error", text: messageOf(e, t("superAdmin.telephony.loadValuesFailed", "Could not load the saved values.")) }))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider.id]);

  const save = async () => {
    const fields = Object.fromEntries(Object.entries(values).filter(([name, v]) => v.trim() !== "" && v !== saved[name]));
    const typed = concurrent.trim();
    const calls = typed === "" ? undefined : Number(typed);
    if (calls !== undefined && (!Number.isInteger(calls) || calls < 1 || calls > CONCURRENT_CALLS_MAX)) {
      onNotify({ tone: "error", text: t("superAdmin.telephony.concurrentInvalid", "Concurrent Calls must be a whole number, 1 or more.") });
      return;
    }
    const callsChanged = calls !== undefined && calls !== provider.concurrent_calls;
    if (Object.keys(fields).length === 0 && !callsChanged) {
      onNotify({ tone: "error", text: t("superAdmin.telephony.nothingTyped", "Type at least one field.") });
      return;
    }
    setSaving(true);
    try {
      const next = await setTelephonyCredentials(provider.id, fields, label, callsChanged ? calls : undefined);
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
        "The saved values are shown. Change a field to update it, or leave it blank to keep the saved value. Nothing here is checked with the carrier."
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
          <BlueButton onClick={() => void save()} disabled={saving || removing || loading}>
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
            <span className="relative block">
              <input
                type={field.secret && !revealed[field.name] ? "password" : "text"}
                // new-password stops the browser from filling in a saved login. Plain "off" is ignored for login-like fields.
                autoComplete={field.secret ? "new-password" : "off"}
                name={`telephony-${provider.provider_key}-${field.name}`}
                data-autofocus={field === specs[0] ? true : undefined}
                value={values[field.name]}
                disabled={loading}
                onChange={(e) => setValues((v) => ({ ...v, [field.name]: e.target.value }))}
                placeholder={loading ? t("superAdmin.telephony.loadingValues", "Loading…") : ""}
                className={`h-10 w-full rounded-xl border border-ink/15 bg-white/80 px-3 text-[13.5px] text-ink outline-none focus:border-accent-violet-500 disabled:opacity-60 ${field.secret ? "pr-11" : ""}`}
              />
              {field.secret && (
                <button
                  type="button"
                  onClick={() => setRevealed((r) => ({ ...r, [field.name]: !r[field.name] }))}
                  aria-label={`${revealed[field.name] ? t("superAdmin.telephony.hide", "Hide") : t("superAdmin.telephony.show", "Show")} ${field.label}`}
                  aria-pressed={!!revealed[field.name]}
                  className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent-violet-500"
                >
                  {revealed[field.name] ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              )}
            </span>
          </label>
        ))}
        <label className="flex flex-col gap-1.5 text-[13px]">
          <span className="font-semibold text-ink">{t("superAdmin.telephony.concurrentCalls", "Concurrent Calls")}</span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={concurrent}
            onChange={(e) => setConcurrent(e.target.value.replace(/\D/g, ""))}
            placeholder="3"
            className="h-10 rounded-xl border border-ink/15 bg-white/80 px-3 text-[13.5px] tabular-nums text-ink outline-none focus:border-accent-violet-500"
          />
          <span className="text-[11.5px] text-ink-muted">
            {t("superAdmin.telephony.concurrentHint", "How many calls this carrier can run at once. Blank keeps the saved number. The default is 3.")}
          </span>
        </label>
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
