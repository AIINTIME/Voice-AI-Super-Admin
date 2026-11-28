"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { BlueButton } from "@/app/components/ui/blue-button";
import { LlmDeleteDialog } from "@/app/components/settings/llm-delete-dialog";
import { ttsDeleteApi, listTtsProviders, type TtsProvider } from "@/app/components/settings/tts-api";
import { TtsFormModal } from "@/app/components/settings/tts-form-modal";
import { TTS_LIST_COLUMNS, TtsProviderRow } from "@/app/components/settings/tts-provider-row";
import { KIND_COPY } from "@/app/components/settings/provider-kinds";
import { StatusToast, type ToastMessage } from "@/app/components/ui/status-toast";

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * Settings > TTS: the text to speech providers, live from the server. Per provider: switch it on or off, and add, edit or delete it
 * with its key and models. Everything here is platform wide, not per tenant. Which tenant may use which model is set in
 * Agent Config.
 *
 * The key is write only: it is saved as typed, encrypted by the server, and never shown again. Nothing is checked with the provider.
 */
export function TtsSettingsTab() {
  const t = useT();
  const copy = KIND_COPY.tts;
  const [providers, setProviders] = useState<TtsProvider[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [form, setForm] = useState<{ mode: "add" } | { mode: "edit"; provider: TtsProvider } | null>(null);
  const [deleting, setDeleting] = useState<TtsProvider | null>(null);

  useEffect(() => {
    let cancelled = false;
    listTtsProviders()
      .then((list) => !cancelled && setProviders(list))
      .catch((e) => !cancelled && setError(messageOf(e, t("superAdmin.llms.loadFailed", "Could not load the providers."))));
    return () => {
      cancelled = true;
    };
  }, [t]);

  useEffect(() => {
    if (toast?.tone !== "success") return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  /** Reload the list after the form or a dialog changed something, so the rows show the real state. */
  const reload = () =>
    listTtsProviders()
      .then((list) => {
        setProviders(list);
        setError(null);
      })
      .catch((e) => setError(messageOf(e, t("superAdmin.llms.loadFailed", "Could not load the providers."))));

  const replace = (next: TtsProvider) => setProviders((list) => (list ?? []).map((p) => (p.id === next.id ? next : p)));

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="rounded-2xl border border-status-danger/30 bg-status-danger-bg px-4 py-3 text-[13px] text-status-danger-text">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <BlueButton onClick={() => setForm({ mode: "add" })} className="h-10 px-4" disabled={providers === null}>
          <Plus size={16} aria-hidden="true" />
          {t("superAdmin.llms.add.tts", copy.addLabel)}
        </BlueButton>
      </div>
      {providers === null ? (
        !error && <p className="py-12 text-center text-sm text-ink-muted">{t("superAdmin.modules.loading", "Loading...")}</p>
      ) : providers.length === 0 ? (
        <p className="py-12 text-center text-sm text-ink-muted">{t("superAdmin.llms.none.tts", copy.empty)}</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-white bg-white/70 shadow-[0_6px_18px_rgba(41,123,85,0.07)]">
          {/* Column labels. Shown on a wide screen only; on a narrow one each row labels itself. */}
          <div aria-hidden="true" className={cn("hidden border-b border-ink/10 bg-white/50 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted", TTS_LIST_COLUMNS)}>
            <span>{t("superAdmin.llms.col.provider", "Provider")}</span>
            <span>{t("superAdmin.tts.col.versions", "Versions")}</span>
            <span>{t("superAdmin.llms.col.models", "Models")}</span>
            <span>{t("superAdmin.llms.col.key", "API key")}</span>
            <span>{t("superAdmin.llms.col.enabled", "Enabled")}</span>
            <span className="text-right">{t("superAdmin.llms.col.action", "Actions")}</span>
          </div>
          <ul aria-label={t("superAdmin.llms.list.tts", copy.listLabel)} className="divide-y divide-ink/10">
            {providers.map((provider) => (
              <TtsProviderRow
                key={provider.id}
                provider={provider}
                onChanged={replace}
                onNotify={setToast}
                onEdit={() => setForm({ mode: "edit", provider })}
                onDelete={() => setDeleting(provider)}
              />
            ))}
          </ul>
        </div>
      )}
      {form && providers && (
        <TtsFormModal
          key={form.mode === "edit" ? form.provider.id : "add"}
          mode={form.mode}
          provider={form.mode === "edit" ? form.provider : undefined}
          providers={providers}
          onClose={() => setForm(null)}
          onSaved={() => void reload()}
          onNotify={setToast}
        />
      )}
      {deleting && (
        <LlmDeleteDialog
          api={ttsDeleteApi}
          provider={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={(result) => {
            const name = deleting.display_name;
            setDeleting(null);
            void reload();
            setToast({ tone: "success", text: `${name} ${t("superAdmin.tts.deleted", "deleted, with its key and")} ${result.models_deleted} ${t("superAdmin.tts.deletedModels", "models.")}` });
          }}
        />
      )}
      <StatusToast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
