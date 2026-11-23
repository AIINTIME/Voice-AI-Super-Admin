"use client";

import { Check, Pencil } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";

/** Switches one provider's allocation controls between read-only and editable. */
export function TokenEditButton({
  provider,
  editing,
  disabled,
  onToggle,
}: {
  provider: string;
  editing: boolean;
  disabled: boolean;
  onToggle: () => void;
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
      className={`inline-flex min-w-[88px] items-center justify-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-violet-500 disabled:cursor-not-allowed disabled:opacity-50 ${canEdit ? "border-accent-violet-500/25 bg-accent-violet-50 text-accent-violet-700" : "border-ink/10 bg-white/80 text-ink-muted hover:border-accent-violet-500/40 hover:text-accent-violet-700"}`}
    >
      {canEdit ? <Check size={12} aria-hidden="true" /> : <Pencil size={12} aria-hidden="true" />}
      {text}
    </button>
  );
}
