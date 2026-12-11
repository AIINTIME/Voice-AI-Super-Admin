"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { FlaskConical } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { useFillHeight } from "@/app/common/lib/use-fill-height";
import { cn } from "@/app/common/lib/utils";
import { LlmDeleteDialog } from "@/app/components/settings/llm-delete-dialog";
import { LlmViewDrawer } from "@/app/components/settings/llm-view-drawer";
import { LlmFormModal } from "@/app/components/settings/llm-form-modal";
import { LLM_LIST_COLUMNS, LlmProviderRow } from "@/app/components/settings/llm-provider-row";
import type { LlmProvider, ProviderSettingsApi } from "@/app/components/settings/llm-providers-api";
import { KIND_COPY, type SettingsKind } from "@/app/components/settings/provider-kinds";
import { StatusToast, type ToastMessage } from "@/app/components/ui/status-toast";

/** Room kept under the list card: the page padding and the shell edge. */
const LIST_BOTTOM_GAP = 32;
const LIST_MIN_HEIGHT = 300;

/**
 * One tab of Settings: the providers of one kind (LLMs, speech to text or text to speech). The same screens serve all three.
 * Per provider: switch it on or off, and add, edit, check or delete it with its API key and models. Everything here is platform
 * wide, not per tenant.
 *
 * The key is write only: it is encrypted by the server, stored on the provider row, and never shown again.
 *
 * `api` is the server this tab talks to. LLMs pass the real one. Speech to text and text to speech pass a sample one in memory
 * until their backend exists, and `sample` shows a notice saying so.
 */
export function ProviderSettingsTab({
  kind,
  api,
  sample = false,
  addOpen = false,
  onAddClose,
}: {
  kind: SettingsKind;
  api: ProviderSettingsApi;
  sample?: boolean;
  /** True while the Add form should be open. The Add button is in the page header, so the page owns this. */
  addOpen?: boolean;
  onAddClose?: () => void;
}) {
  const t = useT();
  const copy = KIND_COPY[kind];
  // The list card reaches the bottom of the window and the rows scroll inside it.
  const { ref: cardRef, height: cardHeight } = useFillHeight<HTMLDivElement>(LIST_BOTTOM_GAP, LIST_MIN_HEIGHT);
  const [providers, setProviders] = useState<LlmProvider[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  /** The Edit form, when open. The Add form is opened from the page header (`addOpen`). */
  const [editing, setEditing] = useState<LlmProvider | null>(null);
  /** The provider whose View panel is open. Its Edit button moves to the form. */
  const [viewing, setViewing] = useState<LlmProvider | null>(null);
  const form: { mode: "add" } | { mode: "edit"; provider: LlmProvider } | null = editing ? { mode: "edit", provider: editing } : addOpen ? { mode: "add" } : null;
  /** The provider whose hard delete dialog is open. */
  const [deleting, setDeleting] = useState<LlmProvider | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.listProviders(), api.countModels()])
      .then(([list, byProvider]) => {
        if (cancelled) return;
        setProviders(list);
        setCounts(byProvider);
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : t("superAdmin.llms.loadFailed", "Could not load the providers.")));
    return () => {
      cancelled = true;
    };
  }, [api, t]);

  useEffect(() => {
    if (toast?.tone !== "success") return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  /** Reload the list after the form saved something, so the rows show the new state. */
  const reload = () =>
    Promise.all([api.listProviders(), api.countModels()])
      .then(([list, byProvider]) => {
        setProviders(list);
        setCounts(byProvider);
      })
      .catch((e) => setError(e instanceof Error ? e.message : t("superAdmin.llms.loadFailed", "Could not load the providers.")));

  const replace = (next: LlmProvider) => setProviders((list) => (list ?? []).map((p) => (p.id === next.id ? next : p)));

  return (
    <div className="flex flex-col gap-4">
      {sample && (
        <p role="note" className="flex items-start gap-2.5 rounded-2xl border border-status-warning/30 bg-status-warning-bg/70 px-4 py-3 text-[13px] max-sm:text-[14.5px] leading-snug text-ink">
          <FlaskConical size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-status-warning-text" />
          <span>
            {t(
              "superAdmin.settings.sampleNotice",
              "This tab shows sample data. There is no server for it yet, so nothing you do here is saved, and a reload brings the sample back. The screens work the way the LLMs tab does."
            )}
          </span>
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-2xl border border-status-danger/30 bg-status-danger-bg px-4 py-3 text-[13px] max-sm:text-[14.5px] text-status-danger-text">
          {error}
        </p>
      )}
      {providers === null ? (
        !error && <p className="py-12 text-center text-sm max-sm:text-[15px] text-ink-muted">{t("superAdmin.modules.loading", "Loading...")}</p>
      ) : providers.length === 0 ? (
        <p className="py-12 text-center text-sm max-sm:text-[15px] text-ink-muted">{t(`superAdmin.llms.none.${kind}`, copy.empty)}</p>
      ) : (
        <div ref={cardRef} style={{ "--card-h": `${cardHeight}px` } as CSSProperties} className="flex flex-col min-[1400px]:h-[var(--card-h)] overflow-hidden rounded-2xl border border-white bg-white/70 shadow-[0_6px_18px_rgba(41,123,85,0.07)]">
          {/* Column labels, above the scroll area so the scrollbar starts below them. Shown from 1400px up (see LLM_LIST_COLUMNS); below that each row labels itself.
              The wrapper has an invisible twin of the list's scrollbar (scrollbar-ghost), so both have the same width for their columns. */}
          <div className="scrollbar-visible scrollbar-ghost hidden shrink-0 overflow-y-scroll overflow-x-hidden border-b border-ink/10 bg-white/50 min-[1400px]:block">
            <div aria-hidden="true" className={cn("px-4 py-2.5 text-[11px] max-sm:text-[12.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted", LLM_LIST_COLUMNS)}>
              <span>{t("superAdmin.llms.col.provider", "Provider")}</span>
              <span className="text-center">{t("superAdmin.llms.col.models", "Models")}</span>
              <span className="text-center">{t("superAdmin.llms.col.key", "API key")}</span>
              <span className="text-center">{t("superAdmin.llms.col.credit", "Credit")}</span>
              <span>{t("superAdmin.llms.col.checked", "Last checked")}</span>
              <span className="text-center">{t("superAdmin.llms.col.enabled", "Enabled")}</span>
              <span className="text-right">{t("superAdmin.llms.col.action", "Actions")}</span>
            </div>
          </div>
          <ul aria-label={t(`superAdmin.llms.list.${kind}`, copy.listLabel)} className="scrollbar-visible min-h-0 flex-1 divide-y divide-ink/10 overflow-x-hidden min-[1400px]:overflow-y-scroll min-[1400px]:overscroll-contain">
            {providers.map((provider) => (
              <LlmProviderRow
                key={provider.id}
                api={api}
                provider={provider}
                modelCount={counts[provider.id] ?? 0}
                onChanged={replace}
                onNotify={setToast}
                onView={() => setViewing(provider)}
                onDelete={() => setDeleting(provider)}
              />
            ))}
          </ul>
        </div>
      )}
      {viewing && !form && (
        <LlmViewDrawer
          api={api}
          provider={providers?.find((p) => p.id === viewing.id) ?? viewing}
          onClose={() => setViewing(null)}
          onEdit={() => {
            setEditing(viewing);
            setViewing(null);
          }}
        />
      )}
      {form && (
        <LlmFormModal
          key={form.mode === "edit" ? form.provider.id : "add"}
          api={api}
          kind={kind}
          mode={form.mode}
          provider={form.mode === "edit" ? form.provider : undefined}
          onClose={() => (editing ? setEditing(null) : onAddClose?.())}
          onSaved={() => void reload()}
          onNotify={setToast}
        />
      )}
      {deleting && (
        <LlmDeleteDialog
          api={api}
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
