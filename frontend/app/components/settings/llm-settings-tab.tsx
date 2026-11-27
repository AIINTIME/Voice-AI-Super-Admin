"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { BlueButton } from "@/app/components/ui/blue-button";
import { LlmDeleteDialog } from "@/app/components/settings/llm-delete-dialog";
import { LlmFormModal } from "@/app/components/settings/llm-form-modal";
import { LLM_LIST_COLUMNS, LlmProviderRow } from "@/app/components/settings/llm-provider-row";
import { countModelsByProvider, listLlmProviders, type LlmProvider } from "@/app/components/settings/llm-providers-api";
import { StatusToast, type ToastMessage } from "@/app/components/ui/status-toast";

/**
 * The LLMs tab of Settings. Per provider: switch it on or off, and upload, check or remove its API key.
 * Everything here is platform wide, not per tenant. Which tenant gets which model is set in Agent Config.
 *
 * Changes save at once, one action at a time (a key, a switch). The key is write only: it is encrypted by the server, stored
 * on the provider row (sa_llm_providers), and never shown again.
 */
export function LlmSettingsTab() {
  const t = useT();
  const [providers, setProviders] = useState<LlmProvider[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  /** The Add or Edit form, when open. */
  const [form, setForm] = useState<{ mode: "add" } | { mode: "edit"; provider: LlmProvider } | null>(null);
  /** The provider whose hard delete dialog is open. */
  const [deleting, setDeleting] = useState<LlmProvider | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listLlmProviders(), countModelsByProvider()])
      .then(([list, byProvider]) => {
        if (cancelled) return;
        setProviders(list);
        setCounts(byProvider);
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : t("superAdmin.llms.loadFailed", "Could not load the providers.")));
    return () => {
      cancelled = true;
    };
  }, [t]);

  useEffect(() => {
    if (toast?.tone !== "success") return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  /** Reload the list after the form saved something, so the rows show the new state. */
  const reload = () =>
    Promise.all([listLlmProviders(), countModelsByProvider()])
      .then(([list, byProvider]) => {
        setProviders(list);
        setCounts(byProvider);
      })
      .catch((e) => setError(e instanceof Error ? e.message : t("superAdmin.llms.loadFailed", "Could not load the providers.")));

  const replace = (next: LlmProvider) => setProviders((list) => (list ?? []).map((p) => (p.id === next.id ? next : p)));

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="rounded-2xl border border-status-danger/30 bg-status-danger-bg px-4 py-3 text-[13px] text-status-danger-text">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <BlueButton onClick={() => setForm({ mode: "add" })} className="h-10 px-4">
          <Plus size={16} aria-hidden="true" />
          {t("superAdmin.llms.add", "Add LLM")}
        </BlueButton>
      </div>
      {providers === null ? (
        !error && <p className="py-12 text-center text-sm text-ink-muted">{t("superAdmin.modules.loading", "Loading...")}</p>
      ) : providers.length === 0 ? (
        <p className="py-12 text-center text-sm text-ink-muted">{t("superAdmin.llms.none", "No providers are set up yet.")}</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-white bg-white/70 shadow-[0_6px_18px_rgba(41,123,85,0.07)]">
          {/* Column labels. Shown on a wide screen only; on a narrow one each row labels itself. */}
          <div
            aria-hidden="true"
            className={cn("hidden border-b border-ink/10 bg-white/50 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted", LLM_LIST_COLUMNS)}
          >
            <span>{t("superAdmin.llms.col.provider", "Provider")}</span>
            <span>{t("superAdmin.llms.col.models", "Models")}</span>
            <span>{t("superAdmin.llms.col.key", "API key")}</span>
            <span>{t("superAdmin.llms.col.credit", "Credit")}</span>
            <span>{t("superAdmin.llms.col.checked", "Last checked")}</span>
            <span>{t("superAdmin.llms.col.enabled", "Enabled")}</span>
            <span className="text-right">{t("superAdmin.llms.col.action", "Actions")}</span>
          </div>
          <ul aria-label={t("superAdmin.llms.label2", "LLM providers")} className="divide-y divide-ink/10">
            {providers.map((provider) => (
              <LlmProviderRow key={provider.id} provider={provider} modelCount={counts[provider.id] ?? 0} onChanged={replace} onNotify={setToast} onEdit={() => setForm({ mode: "edit", provider })} onDelete={() => setDeleting(provider)} />
            ))}
          </ul>
        </div>
      )}
      {form && (
        <LlmFormModal
          key={form.mode === "edit" ? form.provider.id : "add"}
          mode={form.mode}
          provider={form.mode === "edit" ? form.provider : undefined}
          onClose={() => setForm(null)}
          onSaved={() => void reload()}
          onNotify={setToast}
        />
      )}
      {deleting && (
        <LlmDeleteDialog
          provider={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={(result) => {
            const name = deleting.display_name;
            setDeleting(null);
            void reload();
            setToast({
              tone: "success",
              text: `${name} ${t("superAdmin.llms.delete.done", "deleted:")} ${result.models_deleted} ${t("superAdmin.llms.delete.modelsAnd", "models, and")} ${result.tenants_affected} ${t("superAdmin.llms.delete.tenantsLost", "tenants lost access.")}`,
            });
          }}
        />
      )}
      <StatusToast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
