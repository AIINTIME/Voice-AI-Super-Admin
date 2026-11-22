"use client";

import { useId, useMemo, useState } from "react";
import { Check, Circle, Copy, Eye, EyeOff, RefreshCw } from "lucide-react";
import type { AdminAccount } from "@/super-admin/components/agent-studio/types";
import { BlueButton } from "@/super-admin/components/ui/blue-button";
import { Modal } from "@/super-admin/components/modal";
import { useT } from "@/super-admin/lib/i18n/language-provider";
import { cn } from "@/super-admin/lib/utils";
import { generatePassword, passwordChecks, passwordIsStrong } from "@/super-admin/components/tenants/password";

const FIELD =
  "glass-pill h-10 w-full rounded-xl px-3 text-[13px] text-ink outline-none transition-shadow placeholder:text-ink-muted focus-visible:border-accent-violet-500 focus-visible:shadow-[0_0_0_4px_rgba(41,123,85,0.1)] aria-[invalid=true]:border-status-danger";

/** The generated password is longer than the minimum of 8, so it is stronger than the rule asks. */
const GENERATED_LENGTH = 12;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface Values {
  billingId: string;
  billingEmail: string;
  tenantName: string;
  taxId: string;
}

const EMPTY: Values = { billingId: "", billingEmail: "", tenantName: "", taxId: "" };

/** What the form hands back. There is no password in it on purpose: this frontend never keeps one. A real server call would receive it separately, over TLS. */
export type NewTenant = Omit<AdminAccount, "id">;

function Field({
  label,
  required,
  error,
  htmlFor,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  const t = useT();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-[12.5px] font-medium text-ink">
        {label}
        {required ? <span className="ml-1 font-normal text-ink-muted">({t("superAdmin.tenants.form.required", "required")})</span> : null}
      </label>
      {children}
      {/* A fixed slot for the error, empty or not, so the dialog keeps one size when an error appears. */}
      <div className="h-4">
        {error ? (
          <p id={`${htmlFor}-error`} role="alert" title={error} className="truncate text-[12px] font-medium leading-4 text-status-danger-text">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * New tenant: a billing ID, a billing email, the tenant name, a GSTIN or trade licence (all required), and a password the form generates. The
 * password follows the rules (8 or more characters, upper and lower case, a number, a symbol). It is shown here once and
 * then dropped: the tenant record never holds it. Frontend only, nothing is sent anywhere.
 */
export function TenantFormDialog({
  open,
  tenants,
  onClose,
  onCreate,
}: {
  open: boolean;
  /** The tenants that exist now, to keep names and billing IDs unique. */
  tenants: AdminAccount[];
  onClose: () => void;
  onCreate: (tenant: NewTenant) => void;
}) {
  const t = useT();
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const [values, setValues] = useState<Values>(EMPTY);
  const [password, setPassword] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [showPassword, setShowPassword] = useState(true);
  const [copied, setCopied] = useState(false);

  // A fresh password every time the dialog opens. Not in the initial state, so the server and the browser never disagree.
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setPassword(generatePassword(GENERATED_LENGTH));
  }

  const set = <K extends keyof Values>(key: K, value: Values[K]) => setValues((v) => ({ ...v, [key]: value }));

  const errors = useMemo(() => {
    const e: Partial<Record<keyof Values, string>> = {};
    const billing = values.billingId.trim().toLowerCase();
    if (!billing) e.billingId = t("superAdmin.tenants.form.errBillingId", "Enter the billing ID.");
    else if (tenants.some((x) => (x.billingId ?? "").trim().toLowerCase() === billing)) e.billingId = t("superAdmin.tenants.form.errBillingIdTaken", "This billing ID already belongs to a tenant.");
    const billingEmail = values.billingEmail.trim();
    if (!billingEmail) e.billingEmail = t("superAdmin.tenants.form.errBillingEmail", "Enter the billing email.");
    else if (!EMAIL.test(billingEmail)) e.billingEmail = t("superAdmin.tenants.form.errEmailFormat", "Enter a valid email address.");
    const name = values.tenantName.trim().toLowerCase();
    if (!name) e.tenantName = t("superAdmin.tenants.form.errName", "Enter the tenant name.");
    else if (tenants.some((x) => x.workspace.trim().toLowerCase() === name)) e.tenantName = t("superAdmin.tenants.form.errNameTaken", "A tenant with this name already exists.");
    if (!values.taxId.trim()) e.taxId = t("superAdmin.tenants.form.errTaxId", "Enter the GSTIN or trade licence.");
    return e;
  }, [values, tenants, t]);

  // Errors show only after Create tenant is clicked. They then clear as each field is fixed.
  const shown = (key: keyof Values) => (submitted ? errors[key] : undefined);
  const aria = (key: keyof Values) => ({
    "aria-invalid": shown(key) ? true : undefined,
    "aria-describedby": shown(key) ? `${id(key)}-error` : undefined,
  });

  const checks = passwordChecks(password);

  const reset = () => {
    setValues(EMPTY);
    setPassword("");
    setSubmitted(false);
    setShowPassword(true);
    setCopied(false);
  };
  const close = () => {
    reset();
    onClose();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const firstBad = (Object.keys(EMPTY) as (keyof Values)[]).find((k) => errors[k]);
    if (firstBad) {
      document.getElementById(id(firstBad))?.focus();
      return;
    }
    if (!passwordIsStrong(password)) return; // Cannot happen with a generated password. Kept as a guard.
    const tenantName = values.tenantName.trim();
    onCreate({
      name: tenantName,
      workspace: tenantName,
      billingId: values.billingId.trim(),
      billingEmail: values.billingEmail.trim(),
      taxId: values.taxId.trim(),
      status: "trial",
      agentCount: 0,
      createdAt: new Date().toISOString().slice(0, 10),
    });
    reset();
  };

  const regenerate = () => {
    setPassword(generatePassword(GENERATED_LENGTH));
    setCopied(false);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the password is visible, so it can still be copied by hand */
    }
  };

  const inlineBtn =
    "flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-accent-violet-500/10 hover:text-accent-violet-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink-muted";

  return (
    <Modal
      open={open}
      onClose={close}
      dismissOnOverlay={false}
      width="max-w-[780px]"
      title={t("superAdmin.tenants.form.title", "New tenant")}
      description={t("superAdmin.tenants.form.description2", "Enter the tenant's billing and tax details. A password is generated for it.")}
      footer={
        <>
          <p className="mr-auto min-w-0 flex-1 text-[12px] leading-snug text-ink-muted sm:flex-none">
            {t("superAdmin.tenants.form.passwordNote2", "Copy the password before you create the tenant. It is not saved.")}
          </p>
          <BlueButton variant="outline" onClick={close}>
            {t("superAdmin.tenants.form.cancel", "Cancel")}
          </BlueButton>
          <button
            type="submit"
            form={id("form")}
            disabled={!password}
            className="flex items-center gap-2 rounded-[14px] border border-white/35 bg-gradient-accent px-4 py-2.5 text-[13.5px] font-semibold text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] transition-all duration-200 hover:-translate-y-px hover:brightness-105 active:translate-y-0 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
          >
            {t("superAdmin.tenants.form.create", "Create tenant")}
          </button>
        </>
      }
    >
      <form id={id("form")} onSubmit={submit} noValidate className="grid items-start gap-x-4 gap-y-1 sm:grid-cols-2">
        <Field label={t("superAdmin.tenants.form.billingId", "Billing ID")} required htmlFor={id("billingId")} error={shown("billingId")}>
          <input
            id={id("billingId")}
            data-autofocus
            value={values.billingId}
            onChange={(e) => set("billingId", e.target.value)}
            autoComplete="off"
            spellCheck={false}
            className={FIELD}
            {...aria("billingId")}
          />
        </Field>

        <Field label={t("superAdmin.tenants.form.billingEmail", "Billing email")} required htmlFor={id("billingEmail")} error={shown("billingEmail")}>
          <input
            id={id("billingEmail")}
            type="email"
            value={values.billingEmail}
            onChange={(e) => set("billingEmail", e.target.value)}
            autoComplete="off"
            className={FIELD}
            {...aria("billingEmail")}
          />
        </Field>

        <Field label={t("superAdmin.tenants.form.tenantName", "Tenant name")} required htmlFor={id("tenantName")} error={shown("tenantName")}>
          <input
            id={id("tenantName")}
            value={values.tenantName}
            onChange={(e) => set("tenantName", e.target.value)}
            autoComplete="organization"
            className={FIELD}
            {...aria("tenantName")}
          />
        </Field>

        <Field label={t("superAdmin.tenants.form.taxId", "GSTIN or trade licence")} required htmlFor={id("taxId")} error={shown("taxId")}>
          <input
            id={id("taxId")}
            value={values.taxId}
            onChange={(e) => set("taxId", e.target.value)}
            autoComplete="off"
            spellCheck={false}
            className={FIELD}
            {...aria("taxId")}
          />
        </Field>

        <div className="flex flex-col gap-2.5 rounded-2xl border border-white bg-white/60 p-3.5 mt-2 sm:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={id("password")} className="text-[12.5px] font-medium text-ink">
              {t("superAdmin.tenants.form.password", "Password")}
              <span className="ml-1 font-normal text-ink-muted">({t("superAdmin.tenants.form.autoGenerated", "auto generated")})</span>
            </label>
            <button
              type="button"
              onClick={regenerate}
              className="flex shrink-0 items-center gap-1 rounded-md text-[12px] font-medium text-accent-violet-600 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-violet-500"
            >
              <RefreshCw size={12} aria-hidden="true" />
              {t("superAdmin.tenants.form.generateNew", "Generate new")}
            </button>
          </div>

          <div className="relative">
            <input
              id={id("password")}
              type={showPassword ? "text" : "password"}
              value={password}
              readOnly
              spellCheck={false}
              autoComplete="off"
              className={cn(FIELD, "pr-[76px] font-mono tracking-wide")}
            />
            <span className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? t("superAdmin.tenants.form.hidePassword", "Hide password") : t("superAdmin.tenants.form.showPassword", "Show password")}
                aria-pressed={showPassword}
                className={inlineBtn}
              >
                {showPassword ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
              </button>
              <button type="button" onClick={copy} disabled={!password} aria-label={t("superAdmin.tenants.form.copyPassword", "Copy password")} className={inlineBtn}>
                {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              </button>
            </span>
          </div>
          <span aria-live="polite" className="sr-only">
            {copied ? t("superAdmin.tenants.form.copied", "Password copied") : ""}
          </span>

          <ul aria-label={t("superAdmin.tenants.form.rules", "Password rules")} className="grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-4">
            {checks.map((c) => (
              <li key={c.id} className={cn("flex items-center gap-1.5 text-[12px]", c.ok ? "text-status-success-text" : "text-ink-muted")}>
                {c.ok ? <Check size={13} aria-hidden="true" /> : <Circle size={13} aria-hidden="true" />}
                <span>{c.label}</span>
                <span className="sr-only">{c.ok ? t("superAdmin.tenants.form.met", "met") : t("superAdmin.tenants.form.notMet", "not met yet")}</span>
              </li>
            ))}
          </ul>
        </div>
      </form>
    </Modal>
  );
}
