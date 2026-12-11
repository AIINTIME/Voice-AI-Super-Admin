"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { useFillHeight } from "@/app/common/lib/use-fill-height";
import { cn } from "@/app/common/lib/utils";
import { LlmDeleteDialog } from "@/app/components/settings/llm-delete-dialog";
import { sttDeleteApi, listSttModels, listSttProviders, listSttVersions, type SttProvider } from "@/app/components/settings/stt-api";
import { SpeechViewDrawer } from "@/app/components/settings/speech-view-drawer";
import { SttFormModal } from "@/app/components/settings/stt-form-modal";
import { STT_LIST_COLUMNS, SttProviderRow } from "@/app/components/settings/stt-provider-row";
import { KIND_COPY } from "@/app/components/settings/provider-kinds";
import { StatusToast, type ToastMessage } from "@/app/components/ui/status-toast";

/** Room kept under the list card: the page padding and the shell edge. */
const LIST_BOTTOM_GAP = 32;
const LIST_MIN_HEIGHT = 300;

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * Settings > STT: the speech to text providers, live from the server. Per provider: switch it on or off, and add, edit or delete it
 * with its key and models. Everything here is platform wide, not per tenant. Which tenant may use which model is set in
 * Agent Config.
 *
 * The key is write only: it is saved as typed, encrypted by the server, and never shown again. Nothing is checked with the provider.
 */
export function SttSettingsTab({
  addOpen = false,
  onAddClose,
}: {
  /** True while the Add form should be open. The Add button is in the page header, so the page owns this. */
  addOpen?: boolean;
  onAddClose?: () => void;
}) {
  const t = useT();
  // The list card reaches the bottom of the window and the rows scroll inside it.
  const { ref: cardRef, height: cardHeight } = useFillHeight<HTMLDivElement>(LIST_BOTTOM_GAP, LIST_MIN_HEIGHT);
  const copy = KIND_COPY.stt;
  const [providers, setProviders] = useState<SttProvider[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  /** The Edit form, when open. The Add form is opened from the page header (`addOpen`). */
  const [editing, setEditing] = useState<SttProvider | null>(null);
  const form: { mode: "add" } | { mode: "edit"; provider: SttProvider } | null = editing ? { mode: "edit", provider: editing } : addOpen ? { mode: "add" } : null;
  /** The provider whose View panel is open. Its Edit button moves to the form. */
  const [viewing, setViewing] = useState<SttProvider | null>(null);
  const [deleting, setDeleting] = useState<SttProvider | null>(null);

  useEffect(() => {
    let cancelled = false;
    listSttProviders()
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
    listSttProviders()
      .then((list) => {
        setProviders(list);
        setError(null);
      })
      .catch((e) => setError(messageOf(e, t("superAdmin.llms.loadFailed", "Could not load the providers."))));

  const replace = (next: SttProvider) => setProviders((list) => (list ?? []).map((p) => (p.id === next.id ? next : p)));

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="rounded-2xl border border-status-danger/30 bg-status-danger-bg px-4 py-3 text-[13px] max-sm:text-[14.5px] text-status-danger-text">
          {error}
        </p>
      )}
      {providers === null ? (
        !error && <p className="py-12 text-center text-sm max-sm:text-[15px] text-ink-muted">{t("superAdmin.modules.loading", "Loading...")}</p>
      ) : providers.length === 0 ? (
        <p className="py-12 text-center text-sm max-sm:text-[15px] text-ink-muted">{t("superAdmin.llms.none.stt", copy.empty)}</p>
      ) : (
        <div ref={cardRef} style={{ "--card-h": `${cardHeight}px` } as CSSProperties} className="flex flex-col min-[1200px]:h-[var(--card-h)] overflow-hidden rounded-2xl border border-white bg-white/70 shadow-[0_6px_18px_rgba(41,123,85,0.07)]">
          {/* Column labels, above the scroll area so the scrollbar starts below them. Shown on a wide screen only; on a narrow one each row labels itself.
              The wrapper has its own invisible scrollbar, so the labels stay lined up with the rows. */}
          <div className="scrollbar-visible scrollbar-ghost hidden shrink-0 overflow-y-scroll overflow-x-hidden border-b border-ink/10 bg-white/50 min-[1200px]:block">
            <div aria-hidden="true" className={cn("px-4 py-2.5 text-[11px] max-sm:text-[12.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted", STT_LIST_COLUMNS)}>
            <span>{t("superAdmin.llms.col.provider", "Provider")}</span>
            <span className="text-center">{t("superAdmin.stt.col.versions", "Versions")}</span>
            <span className="text-center">{t("superAdmin.llms.col.models", "Models")}</span>
            <span className="text-center">{t("superAdmin.llms.col.key", "API key")}</span>
            <span className="text-center">{t("superAdmin.llms.col.enabled", "Enabled")}</span>
            <span className="text-right">{t("superAdmin.llms.col.action", "Actions")}</span>
            </div>
          </div>
          <ul aria-label={t("superAdmin.llms.list.stt", copy.listLabel)} className="scrollbar-visible min-h-0 flex-1 divide-y divide-ink/10 overflow-x-hidden min-[1200px]:overflow-y-scroll min-[1200px]:overscroll-contain">
            {providers.map((provider) => (
              <SttProviderRow
                key={provider.id}
                provider={provider}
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
        <SpeechViewDrawer
          provider={providers?.find((p) => p.id === viewing.id) ?? viewing}
          listVersions={listSttVersions}
          listModels={listSttModels}
          onClose={() => setViewing(null)}
          onEdit={() => {
            setEditing(viewing);
            setViewing(null);
          }}
        />
      )}
      {form && providers && (
        <SttFormModal
          key={form.mode === "edit" ? form.provider.id : "add"}
          mode={form.mode}
          provider={form.mode === "edit" ? form.provider : undefined}
          providers={providers}
          onClose={() => (editing ? setEditing(null) : onAddClose?.())}
          onSaved={() => void reload()}
          onNotify={setToast}
        />
      )}
      {deleting && (
        <LlmDeleteDialog
          api={sttDeleteApi}
          provider={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={(result) => {
            const name = deleting.display_name;
            setDeleting(null);
            void reload();
            setToast({ tone: "success", text: `${name} ${t("superAdmin.stt.deleted", "deleted, with its key and")} ${result.models_deleted} ${t("superAdmin.stt.deletedModels", "models.")}` });
          }}
        />
      )}
      <StatusToast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
