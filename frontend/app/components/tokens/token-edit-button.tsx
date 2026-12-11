"use client";

import { Check, Pencil } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";

/** Switches one provider's allocation controls between read-only and editable. */
export function TokenEditButton({
  provider,
  editing,
  disabled,
  onToggle,
  className = "",
}: {
  provider: string;
  editing: boolean;
  disabled: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const t = useT();
  const canEdit = editing && !disabled;
  const text = canEdit ? t("superAdmin.tokens.done", "Done") : t("superAdmin.tokens.enableEdit", "Enable edit");
  const accessibleText = canEdit ? t("superAdmin.tokens.doneEditing", "Done editing") : t("superAdmin.tokens.enableEdit", "Enable edit");

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={`${provider}: ${accessibleText}`}
      onClick={onToggle}
      // Same height, corner radius and shadow as the allocation field it sits beside.
      className={`inline-flex h-10 max-sm:h-10 [@media(pointer:coarse)]:h-11 sm:[@media(pointer:coarse)]:h-[52px] min-w-[108px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 max-sm:px-3 text-[12px] max-sm:text-[13.5px] font-semibold shadow-[0_4px_14px_rgba(41,123,85,0.08)] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-violet-500 disabled:cursor-not-allowed disabled:opacity-50 ${canEdit ? "border-accent-violet-500 bg-accent-violet-500 text-white hover:bg-accent-violet-600" : "border-accent-violet-500/20 bg-accent-violet-100/70 text-accent-violet-700 hover:border-accent-violet-500/40 hover:bg-accent-violet-100"} ${className}`}
    >
      {canEdit ? <Check size={14} aria-hidden="true" /> : <Pencil size={14} aria-hidden="true" />}
      {text}
    </button>
  );
}
