"use client";

import { useEffect, useState } from "react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { listTelephonyProviders, type TelephonyProvider } from "@/app/components/settings/telephony-api";
import { TelephonyProviderRow } from "@/app/components/settings/telephony-provider-row";
import { StatusToast, type ToastMessage } from "@/app/components/ui/status-toast";

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * Settings > Telephony: the phone carriers (Twilio, Vobiz, AVOXI, Telnyx) "Buy Phone Numbers" in the tenant app can use,
 * live from the server. Unlike LLM/STT/TTS this is a fixed list of 4 (one row per carrier the tenant app has an
 * adapter for) with no versions, no models, no per-tenant allocation — every tenant shares whichever carriers are
 * switched on here. Per carrier: which of its own fields are set, and the on/off switch.
 */
export function TelephonySettingsTab() {
  const t = useT();
  const [providers, setProviders] = useState<TelephonyProvider[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    let cancelled = false;
    listTelephonyProviders()
      .then((list) => !cancelled && setProviders(list))
      .catch((e) => !cancelled && setError(messageOf(e, t("superAdmin.telephony.loadFailed", "Could not load the carriers."))));
    return () => {
      cancelled = true;
    };
  }, [t]);

  useEffect(() => {
    if (toast?.tone !== "success") return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const replace = (next: TelephonyProvider) => setProviders((list) => (list ?? []).map((p) => (p.id === next.id ? next : p)));

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="rounded-2xl border border-status-danger/30 bg-status-danger-bg px-4 py-3 text-[13px] text-status-danger-text">
          {error}
        </p>
      )}
      {providers === null ? (
        !error && <p className="py-12 text-center text-sm text-ink-muted">{t("superAdmin.modules.loading", "Loading...")}</p>
      ) : (
        <div className="flex flex-col overflow-hidden rounded-2xl border border-white bg-white/70 shadow-[0_6px_18px_rgba(41,123,85,0.07)]">
          <ul aria-label={t("superAdmin.telephony.listLabel", "Telephony carriers")} className="divide-y divide-ink/10">
            {providers.map((provider) => (
              <TelephonyProviderRow key={provider.id} provider={provider} onChanged={replace} onNotify={setToast} />
            ))}
          </ul>
        </div>
      )}
      <StatusToast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
