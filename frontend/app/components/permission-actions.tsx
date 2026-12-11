"use client";

import { Check, RotateCcw, Save } from "lucide-react";
import { BlueButton } from "@/app/components/ui/blue-button";
import { useT } from "@/app/common/lib/i18n/language-provider";

/** Reset to defaults and Save changes, with a short status. They sit on the right of every permissions page's header, so
 *  they stay in view while the cards scroll. */
export function PermissionActions({
  dirty,
  atDefaults,
  savedThisSession,
  onReset,
  onSave,
  disabled = false,
  resetLabel,
  resetHint,
}: {
  /** Edits not saved yet. */
  dirty: boolean;
  /** Already equal to the platform defaults, so Reset has nothing to do. */
  atDefaults: boolean;
  savedThisSession: boolean;
  onReset: () => void;
  onSave: () => void;
  /** Locks both actions while a tenant is inactive or no tenant is selected. */
  disabled?: boolean;
  /** For pages with no platform default to go back to: the words on the reset button and its hint. */
  resetLabel?: string;
  resetHint?: string;
}) {
  const t = useT();
  return (
    <div className="flex w-full flex-wrap items-center justify-end gap-2.5 max-sm:grid max-sm:grid-cols-2 max-sm:gap-2 sm:w-auto">
      <span aria-live="polite" className="flex items-center gap-1.5 text-[12.5px] text-ink-muted max-sm:col-span-2 empty:hidden">
        {dirty ? (
          <>
            <span className="h-2 w-2 rounded-full bg-status-warning" />
            {t("superAdmin.permissions.unsaved", "Unsaved changes")}
          </>
        ) : savedThisSession ? (
          <>
            <Check size={14} className="text-status-success-text" />
            {t("superAdmin.permissions.saved", "Saved")}
          </>
        ) : null}
      </span>
      <BlueButton
        variant="outline"
        className="h-[52px] rounded-2xl px-5 max-sm:rounded-xl max-sm:min-w-0 max-sm:justify-center max-sm:gap-1.5 max-sm:whitespace-nowrap max-sm:px-2 max-sm:text-[12.5px]"
        onClick={onReset}
        disabled={disabled || atDefaults}
        title={resetHint ?? t("superAdmin.permissions.resetHint", "Put every setting back to the platform default")}
      >
        <RotateCcw size={15} className="shrink-0 max-[359px]:hidden" />
        {resetLabel ?? t("superAdmin.permissions.reset", "Reset to defaults")}
      </BlueButton>
      <BlueButton onClick={onSave} disabled={disabled || !dirty} className="h-[52px] rounded-2xl px-5 max-sm:rounded-xl max-sm:min-w-0 max-sm:justify-center max-sm:gap-1.5 max-sm:whitespace-nowrap max-sm:px-2 max-sm:text-[12.5px]">
        <Save size={15} className="shrink-0 max-[359px]:hidden" />
        {t("superAdmin.permissions.save", "Save changes")}
      </BlueButton>
    </div>
  );
}
