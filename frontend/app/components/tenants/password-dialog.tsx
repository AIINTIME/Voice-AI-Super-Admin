"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Eye, EyeOff } from "lucide-react";
import { BlueButton } from "@/app/components/ui/blue-button";
import { Modal } from "@/app/components/modal";
import { useT } from "@/app/common/lib/i18n/language-provider";
import type { IssuedPassword } from "@/app/components/tenants/tenant-api";

const FIELD =
  "glass-pill h-10 w-full rounded-xl px-3 pr-[76px] font-mono text-[13px] tracking-wide text-ink outline-none";
const inlineBtn =
  "flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-accent-violet-500/10 hover:text-accent-violet-600";

/**
 * Shows a password that was just saved, once. It comes from the server in the save response and lives only in the state
 * of the page that opened this dialog. Closing the dialog drops it: it cannot be shown again.
 */
export function PasswordDialog({
  issued,
  tenantName,
  onClose,
}: {
  issued: IssuedPassword | null;
  tenantName: string;
  onClose: () => void;
}) {
  const t = useT();
  const [show, setShow] = useState(true);
  const [copied, setCopied] = useState(false);

  // Start clean each time a password is shown.
  const password = issued?.password;
  useEffect(() => {
    setShow(true);
    setCopied(false);
  }, [password]);

  const copy = async () => {
    if (!issued) return;
    try {
      await navigator.clipboard.writeText(issued.password);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the password is visible, so it can still be copied by hand */
    }
  };

  return (
    <Modal
      open={!!issued}
      onClose={onClose}
      dismissOnOverlay={false}
      width="max-w-[520px]"
      title={issued?.action === "password_regenerated" ? t("superAdmin.tenants.password.resetDone", "Password reset") : t("superAdmin.tenants.password.generated", "Password generated")}
      description={issued ? `${tenantName} · ${issued.admin_email}` : undefined}
      footer={
        <>
          <p className="mr-auto min-w-0 flex-1 text-[12px] leading-snug text-ink-muted sm:flex-none">
            {t("superAdmin.tenants.password.once", "Copy it now. It is shown once and cannot be shown again.")}
          </p>
          <BlueButton onClick={onClose}>{t("superAdmin.tenants.password.done", "Done")}</BlueButton>
        </>
      }
    >
      {issued && (
        <div className="flex flex-col gap-2.5">
          <label htmlFor="issued-password" className="text-[12.5px] font-medium text-ink">
            {t("superAdmin.tenants.form.password", "Password")}
          </label>
          <div className="relative">
            <input id="issued-password" type={show ? "text" : "password"} value={issued.password} readOnly spellCheck={false} autoComplete="off" className={FIELD} />
            <span className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
              <button type="button" onClick={() => setShow((s) => !s)} aria-pressed={show} aria-label={show ? t("superAdmin.tenants.form.hidePassword", "Hide password") : t("superAdmin.tenants.form.showPassword", "Show password")} className={inlineBtn}>
                {show ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
              </button>
              <button type="button" onClick={copy} aria-label={t("superAdmin.tenants.form.copyPassword", "Copy password")} className={inlineBtn}>
                {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              </button>
            </span>
          </div>
          <span aria-live="polite" className="sr-only">
            {copied ? t("superAdmin.tenants.form.copied", "Password copied") : ""}
          </span>
          {issued.email_sent ? (
            <p className="text-[12.5px] text-ink-muted">
              {t("superAdmin.tenants.password.emailed", "The password was emailed to")} <span className="font-medium text-ink">{issued.admin_email}</span>.
            </p>
          ) : (
            <p role="alert" className="text-[12.5px] text-ink-muted">
              {t("superAdmin.tenants.password.emailFailed", "The email could not be sent. Share the password with the tenant admin through a secure channel. Login email:")} <span className="font-medium text-ink">{issued.admin_email}</span>
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
