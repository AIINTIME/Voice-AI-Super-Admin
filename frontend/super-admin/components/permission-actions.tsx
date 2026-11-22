"use client";

import { Check, RotateCcw, Save } from "lucide-react";
import { BlueButton } from "@/super-admin/components/ui/blue-button";
import { useT } from "@/super-admin/lib/i18n/language-provider";

/** Reset to defaults and Save changes, with a short status. They sit on the right of every permissions page's header, so
 *  they stay in view while the cards scroll. */
export function PermissionActions({
  dirty,
  atDefaults,
  savedThisSession,
  onReset,
  onSave,
}: {
  /** Edits not saved yet. */
  dirty: boolean;
  /** Already equal to the platform defaults, so Reset has nothing to do. */
  atDefaults: boolean;
  savedThisSession: boolean;
  onReset: () => void;
  onSave: () => void;
}) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center justify-end gap-2.5">
      <span aria-live="polite" className="flex items-center gap-1.5 text-[12.5px] text-ink-muted">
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
        onClick={onReset}
        disabled={atDefaults}
        title={t("superAdmin.permissions.resetHint", "Put every setting back to the platform default")}
      >
        <RotateCcw size={15} />
        {t("superAdmin.permissions.reset", "Reset to defaults")}
      </BlueButton>
      <BlueButton onClick={onSave} disabled={!dirty}>
        <Save size={15} />
        {t("superAdmin.permissions.save", "Save changes")}
      </BlueButton>
    </div>
  );
}
