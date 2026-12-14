"use client";

import type { ReactNode } from "react";
import { Wallet } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { FormCard } from "@/app/components/settings/form-card";
import { cn } from "@/app/common/lib/utils";
import { BALANCE_CURRENCIES, BALANCE_UNITS, type BalanceCurrency, type BalanceDraft, type BalanceUnit } from "@/app/components/settings/provider-balance";

const BASE = "glass-pill h-10 max-sm:h-12 rounded-xl px-3 text-[13px] max-sm:text-[17px] text-ink outline-none disabled:opacity-60";
const INPUT = `${BASE} w-full`;

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[12.5px] max-sm:text-[16px] font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="text-[12px] max-sm:text-[15.5px] leading-snug text-ink-muted">{hint}</span>}
    </label>
  );
}

const formatDate = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

/**
 * The "Account balance" section of the STT and TTS Add and Edit forms: what was paid into the provider's account and what it bought,
 * credits or minutes. It is typed by hand, never checked with the provider, and nothing is deducted from it. It is part of the form like
 * every other field: nothing is sent until Save, and Cancel throws it away. All four fields are needed.
 */
export function BalanceFields({
  value,
  onChange,
  updatedAt,
  disabled,
}: {
  value: BalanceDraft;
  onChange: (next: BalanceDraft) => void;
  /** When the saved balance was last changed, or null when the provider has none yet. */
  updatedAt: string | null;
  disabled?: boolean;
}) {
  const t = useT();
  const unitWord = value.unit === "minutes" ? t("superAdmin.balance.minutes", "Minutes") : value.unit === "credits" ? t("superAdmin.balance.credits", "Credits") : "";
  return (
    <FormCard icon={<Wallet size={16} strokeWidth={2.2} />} title={t("superAdmin.balance.title", "Account balance")} disabled={disabled}>
      <p className="text-[12px] max-sm:text-[15.5px] leading-snug text-ink-muted">
        {t(
          "superAdmin.balance.hint",
          "What you added to this provider's account and what it bought. You type it. It is not checked with the provider. The value is the pool that tenants share: all tenants together cannot be given more than this, and a change of unit here updates the unit for every tenant."
        )}
      </p>

      <div role="group" aria-label={t("superAdmin.balance.unitLabel", "The balance is counted in")} className="flex flex-wrap gap-2.5">
        {BALANCE_UNITS.map((u) => {
          const on = value.unit === u.value;
          return (
            <button
              key={u.value}
              type="button"
              aria-pressed={on}
              disabled={disabled}
              onClick={() => onChange({ ...value, unit: u.value as BalanceUnit })}
              className={cn(
                "h-9 min-w-28 rounded-[14px] border px-4 text-[13px] max-sm:text-[17px] font-semibold transition-all duration-200 ease-soft disabled:cursor-not-allowed disabled:opacity-55",
                on
                  ? "border-white/35 bg-gradient-accent text-white shadow-[0_8px_18px_rgba(41,123,85,0.3),inset_0_1px_0_rgba(255,255,255,0.45)]"
                  : "border-accent-violet-500/55 bg-white/70 text-accent-violet-600 hover:bg-white"
              )}
            >
              {t(u.id, u.label)}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field
          label={unitWord ? `${unitWord} ${t("superAdmin.balance.valueSuffix", "in the account")}` : t("superAdmin.balance.value", "Credits or minutes in the account")}
          hint={t("superAdmin.balance.valueHint", "A number, for example 5000. Up to 2 decimals.")}
        >
          <input
            className={INPUT}
            inputMode="decimal"
            value={value.value}
            maxLength={15}
            placeholder="e.g. 5000"
            onChange={(e) => onChange({ ...value, value: e.target.value })}
            aria-label={t("superAdmin.balance.value", "Credits or minutes in the account")}
          />
        </Field>
        <Field label={t("superAdmin.balance.paid", "Amount paid")} hint={t("superAdmin.balance.paidHint", "The money you added to the account.")}>
          <div className="flex gap-2">
            <input
              className={`${BASE} min-w-0 flex-1`}
              inputMode="decimal"
              value={value.paid}
              maxLength={15}
              placeholder="e.g. 50"
              onChange={(e) => onChange({ ...value, paid: e.target.value })}
              aria-label={t("superAdmin.balance.paid", "Amount paid")}
            />
            <select
              className={`${BASE} w-28 shrink-0`}
              value={value.currency}
              onChange={(e) => onChange({ ...value, currency: e.target.value as BalanceCurrency | "" })}
              aria-label={t("superAdmin.balance.currency", "Currency")}
            >
              <option value="">{t("superAdmin.balance.currencyPick", "Currency")}</option>
              {BALANCE_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </Field>
      </div>

      <p className="text-[12px] max-sm:text-[15.5px] leading-snug text-ink-muted">
        {updatedAt
          ? `${t("superAdmin.balance.updated", "Last saved")}: ${formatDate(updatedAt)}`
          : t("superAdmin.balance.none", "No balance saved yet. It is needed before this provider can be saved.")}
      </p>
    </FormCard>
  );
}
