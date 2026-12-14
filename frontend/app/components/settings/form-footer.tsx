"use client";

import { RotateCcw } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { BlueButton } from "@/app/components/ui/blue-button";

/**
 * The footer of an Edit form. Cancel stands alone on the left. On the right: a short status ("Unsaved changes" with an amber dot, the same
 * as on the permissions pages), Reset to defaults, which puts every field back to how it was when the panel opened, and Save.
 * On a phone it stacks: the status, then Cancel and Reset side by side, then Save across the full width.
 */
export function FormFooter({
  unsaved,
  busy,
  cancelLabel,
  saveLabel,
  onCancel,
  onReset,
  onSave,
  saveDisabled,
  resetLabel,
}: {
  unsaved: boolean;
  busy: boolean;
  cancelLabel: string;
  saveLabel: string;
  onCancel: () => void;
  onReset: () => void;
  onSave: () => void;
  saveDisabled?: boolean;
  /** Replaces the words on the reset button, for a form where "Discard" is the better word. */
  resetLabel?: string;
}) {
  const t = useT();
  const BTN = "max-sm:h-11 max-sm:px-4 max-sm:text-[16px] max-sm:justify-center max-sm:whitespace-nowrap";
  return (
    <div className="flex w-full items-center justify-between gap-3 max-sm:grid max-sm:grid-cols-2 max-sm:gap-2.5">
      <BlueButton variant="outline" onClick={onCancel} disabled={busy} className={`${BTN} max-sm:order-2`}>
        {cancelLabel}
      </BlueButton>
      <div className="contents sm:flex sm:items-center sm:gap-3">
        <span aria-live="polite" className="flex items-center gap-2 text-[12.5px] max-sm:text-[15px] font-medium text-ink-muted max-sm:order-1 max-sm:col-span-2 empty:hidden">
          {unsaved && (
            <>
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-status-warning shadow-[0_0_0_3px_rgba(245,158,11,0.18)]" />
              {t("superAdmin.permissions.unsaved", "Unsaved changes")}
            </>
          )}
        </span>
        <BlueButton
          variant="outline"
          onClick={onReset}
          disabled={busy || !unsaved}
          title={t("superAdmin.llms.form.resetHint", "Put every field back to how it was when this panel opened")}
          className={`${BTN} max-sm:order-3`}
        >
          <RotateCcw size={15} aria-hidden="true" className="shrink-0" />
          {resetLabel ?? t("superAdmin.permissions.reset", "Reset to defaults")}
        </BlueButton>
        <BlueButton onClick={onSave} disabled={busy || saveDisabled} className={`${BTN} max-sm:order-4 max-sm:col-span-2`}>
          {saveLabel}
        </BlueButton>
      </div>
    </div>
  );
}
