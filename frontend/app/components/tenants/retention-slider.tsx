"use client";

import { useT } from "@/app/common/lib/i18n/language-provider";

/** The rules of the Data retention slider. The server holds the same numbers (backend/app/modules/tenants/retention.py). */
export const RETENTION_MIN = 30;
export const RETENTION_MAX = 180;
export const RETENTION_STEP = 30;
export const RETENTION_DEFAULT = 90;

const TICKS = [30, 60, 90, 120, 150, 180];

/**
 * How many days a tenant's data is kept. A slider that moves in 30 day steps, 30 to 180. It only shows and stages a value: the
 * panel's Save changes button saves it. `saved` is false when the tenant has no row yet, and the value shown is then the default.
 */
export function RetentionSlider({
  value,
  saved,
  onChange,
  disabled,
  locked,
}: {
  value: number;
  saved: boolean;
  onChange: (days: number) => void;
  disabled?: boolean;
  /** True when the tenant is not Active: the value is shown but cannot be changed. */
  locked?: boolean;
}) {
  const t = useT();
  const label = t("superAdmin.tenants.retention.label", "Data retention");
  const days = `${value} ${t("superAdmin.tenants.retention.days", "days")}`;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[12.5px] leading-snug text-ink-muted">
          {t("superAdmin.tenants.retention.hint", "How long this tenant's data is kept.")}
          {locked
            ? ` ${t("superAdmin.tenants.retention.locked", "It can be changed only while the tenant is Active.")}`
            : !saved && ` ${t("superAdmin.tenants.retention.notSaved", "Not saved yet. The default is 90 days.")}`}
        </p>
        <span className="shrink-0 text-[15px] font-semibold tabular-nums text-ink" aria-live="polite">
          {days}
        </span>
      </div>
      <input
        type="range"
        min={RETENTION_MIN}
        max={RETENTION_MAX}
        step={RETENTION_STEP}
        value={value}
        aria-label={label}
        aria-valuetext={days}
        disabled={disabled || locked}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-2 w-full cursor-pointer accent-[#297b55] disabled:cursor-not-allowed"
      />
      <div className="flex justify-between text-[11.5px] tabular-nums text-ink-muted" aria-hidden="true">
        {TICKS.map((tick) => (
          <span key={tick} className={tick === value ? "font-semibold text-ink" : undefined}>
            {tick}
          </span>
        ))}
      </div>
    </div>
  );
}
