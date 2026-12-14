"use client";

import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";

export interface ToastMessage {
  tone: "success" | "error";
  text: string;
}

/** The small popup in the bottom right corner. The page owns when it closes. */
export function StatusToast({ toast, onClose }: { toast: ToastMessage | null; onClose: () => void }) {
  const t = useT();
  if (!toast) return null;
  const error = toast.tone === "error";
  return (
    <div
      role={error ? "alert" : "status"}
      className={`fixed bottom-6 right-6 z-50 flex max-w-sm animate-dropdown-in items-start gap-3 rounded-2xl border px-4 py-3.5 text-[13.5px] leading-snug shadow-glass-lg motion-reduce:animate-none ${
        error ? "border-status-danger/30 bg-status-danger-bg text-status-danger-text" : "border-status-success/30 bg-white text-ink"
      }`}
    >
      {error ? (
        <AlertTriangle size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
      ) : (
        <CheckCircle2 size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-status-success-text" />
      )}
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{error ? t("common.notSaved", "Not saved") : t("common.saved", "Saved")}</span>
        <span className="block">{toast.text}</span>
      </span>
      <button type="button" onClick={onClose} aria-label={t("common.dismiss", "Dismiss")} className="shrink-0 rounded-full p-1 opacity-70 max-sm:text-[#dc2626] max-sm:opacity-100 transition-opacity hover:opacity-100">
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
