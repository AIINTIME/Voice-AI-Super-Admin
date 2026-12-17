"use client";

import { useState } from "react";
import { Check, Pencil, X } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { ProviderMark } from "@/app/components/agent-studio/provider-icon";
import { BlueButton } from "@/app/components/ui/blue-button";
import { freeAfter, problemWith } from "@/app/components/tenant-telephony/calls-rule";
import type { CarrierAllocation } from "@/app/components/tenant-telephony/tenant-telephony-api";

/**
 * The Tenant Telephony table, from the database: one row per carrier for the picked tenant. Provider name, the tenant's numbers on it (one or many),
 * and the calls the tenant may run at once on that carrier. The number is changed per carrier, never per phone number. Edit opens
 * an input, Done keeps the new number as a draft, and the Save changes button at the top of the page makes it take effect.
 */
export function TenantTelephonyTable({
  carriers,
  drafts,
  onDraft,
  disabled,
}: {
  carriers: CarrierAllocation[];
  /** Unsaved numbers of this tenant, by carrier id. A carrier with no draft shows the saved number. */
  drafts: Record<string, number>;
  onDraft: (providerId: string, value: number) => void;
  /** Locks every Edit: the tenant is not Active, or a save is running. */
  disabled?: boolean;
}) {
  const t = useT();
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");

  const start = (carrier: CarrierAllocation, current: number) => {
    setEditing(carrier.provider_id);
    setText(String(current));
  };
  const cancel = () => setEditing(null);

  return (
    <div className="overflow-hidden rounded-[22px] bg-white/80 shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]">
      <div
        role="row"
        className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1.8fr)_minmax(0,1.3fr)] gap-4 border-b border-ink/10 px-5 py-3 text-[12px] font-semibold uppercase tracking-wide text-ink-muted lg:grid"
      >
        <span role="columnheader">{t("superAdmin.tenantTelephony.colProvider", "Telephony provider")}</span>
        <span role="columnheader">{t("superAdmin.tenantTelephony.colNumbers", "Numbers")}</span>
        <span role="columnheader">{t("superAdmin.tenantTelephony.colCalls", "Allowed concurrent calls")}</span>
      </div>
      <ul role="rowgroup" className="divide-y divide-ink/10">
        {carriers.map((carrier) => {
          const key = carrier.provider_id;
          const savedValue = carrier.allowed;
          const shown = drafts[key] ?? savedValue;
          const changed = drafts[key] !== undefined && drafts[key] !== savedValue;
          const numbers = carrier.numbers;
          const noPool = carrier.pool === 0 || carrier.max_allowed === 0;
          const isEditing = editing === key;
          const max = carrier.max_allowed;
          const problem = isEditing ? problemWith(text, max) : null;
          const free = freeAfter(carrier.pool, carrier.given_to_others, shown);
          const given = carrier.pool - free;
          const inputId = `calls-${carrier.provider_key}`;

          return (
            <li
              key={key}
              role="row"
              className="grid grid-cols-1 gap-x-4 gap-y-3 px-5 py-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.8fr)_minmax(0,1.3fr)] lg:items-center"
            >
              <div role="cell" className="flex items-center gap-3">
                <ProviderMark name={carrier.provider_name} />
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-ink">{carrier.provider_name}</p>
                  <p className="text-[12px] tabular-nums text-ink-muted">
                    {`${t("superAdmin.tenantTelephony.pool", "Pool")} ${carrier.pool} · ${t("superAdmin.tenantTelephony.given", "given")} ${given} · ${free} ${t("superAdmin.tenantTelephony.free", "free")}`}
                  </p>
                  {noPool && savedValue === 0 && (
                    <p className="text-[12px] text-ink-muted">
                      {t("superAdmin.tenantTelephony.noRoom", "No calls left in this pool. Raise the carrier's Concurrent Calls on the Telephony page, or lower another tenant.")}
                    </p>
                  )}
                </div>
              </div>

              <div role="cell" className="flex flex-wrap items-center gap-1.5">
                {numbers.length === 0 ? (
                  <span className="text-[13px] text-ink-muted">{t("superAdmin.tenantTelephony.noNumbers", "No numbers yet")}</span>
                ) : (
                  numbers.map((n) => (
                    <span
                      key={n.id}
                      title={n.label ?? undefined}
                      className={`rounded-full border border-ink/10 bg-white px-2.5 py-1 text-[12.5px] tabular-nums text-ink ${n.enabled ? "" : "opacity-60"}`}
                    >
                      {n.number}
                    </span>
                  ))
                )}
              </div>

              <div role="cell" className="flex flex-col gap-1.5">
                {isEditing ? (
                  <>
                    <div className="flex items-center gap-2">
                      <label htmlFor={inputId} className="sr-only">
                        {`${carrier.provider_name} ${t("superAdmin.tenantTelephony.colCalls", "Allowed concurrent calls")}`}
                      </label>
                      <input
                        id={inputId}
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        autoFocus
                        value={text}
                        onChange={(e) => setText(e.target.value.replace(/\D/g, ""))}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") cancel();
                          if (e.key === "Enter" && !problem) {
                            onDraft(key, Number(text));
                            cancel();
                          }
                        }}
                        aria-invalid={problem ? true : undefined}
                        aria-describedby={`${inputId}-hint`}
                        className="h-10 w-24 rounded-xl border border-ink/15 bg-white px-3 text-[14px] tabular-nums text-ink outline-none focus:border-accent-violet-500 aria-[invalid=true]:border-status-danger"
                      />
                      <BlueButton
                        onClick={() => {
                          onDraft(key, Number(text));
                          cancel();
                        }}
                        disabled={problem !== null}
                        className="h-10 px-3.5 text-[13px]"
                      >
                        <Check size={14} aria-hidden="true" />
                        {t("superAdmin.tenantTelephony.done", "Done")}
                      </BlueButton>
                      <BlueButton variant="outline" onClick={cancel} className="h-10 px-3 text-[13px]" aria-label={t("common.cancel", "Cancel")}>
                        <X size={14} aria-hidden="true" />
                      </BlueButton>
                    </div>
                    <p id={`${inputId}-hint`} role={problem ? "alert" : undefined} className={`text-[12px] ${problem ? "text-status-danger-text" : "text-ink-muted"}`}>
                      {problem === "pool"
                        ? `${t("superAdmin.tenantTelephony.onlyLeft", "Only")} ${max} ${t("superAdmin.tenantTelephony.leftInPool", "left in the pool for this tenant.")}`
                        : problem
                          ? t("superAdmin.tenantTelephony.wholeNumber", "Type a whole number. 0 means no calls.")
                          : `${t("superAdmin.tenantTelephony.upTo", "Up to")} ${max}. ${t("superAdmin.tenantTelephony.zeroHint", "0 means no calls.")}`}
                    </p>
                  </>
                ) : (
                  <div className="flex items-center gap-3">
                    <span className="min-w-[2.5ch] text-[18px] font-semibold tabular-nums text-ink">{shown}</span>
                    {changed && (
                      <span className="rounded-full bg-status-warning-bg px-2 py-0.5 text-[11px] font-semibold text-status-warning-text">
                        {t("superAdmin.tenantTelephony.was", "Was")} {savedValue}
                      </span>
                    )}
                    <BlueButton
                      variant="outline"
                      onClick={() => start(carrier, shown)}
                      disabled={disabled || noPool}
                      className="ml-auto h-9 px-3.5 text-[13px] lg:ml-0"
                      aria-label={`${t("superAdmin.tenantTelephony.edit", "Edit")} ${carrier.provider_name}`}
                    >
                      <Pencil size={13} aria-hidden="true" />
                      {t("superAdmin.tenantTelephony.edit", "Edit")}
                    </BlueButton>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
