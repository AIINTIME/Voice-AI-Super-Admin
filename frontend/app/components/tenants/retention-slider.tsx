"use client";

import { useT } from "@/app/common/lib/i18n/language-provider";

/** The rules of the Data retention slider. The server holds the same numbers (backend/app/modules/tenants/retention.py). */
export const RETENTION_MIN = 1;
export const RETENTION_MAX = 180;
export const RETENTION_STEP = 30;
export const RETENTION_DEFAULT = 90;
/** The allowed values: 1 day for now, then 30 to 180 in steps of 30. The slider moves over this list, one stop at a time. */
export const RETENTION_CHOICES = [1, 30, 60, 90, 120, 150, 180];

/**
 * How many days a tenant's data is kept. A slider with seven stops: 1 day, then 30 to 180 in steps of 30. It only shows and stages a value: the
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
  const days = `${value} ${value === 1 ? t("superAdmin.tenants.retention.day", "day") : t("superAdmin.tenants.retention.days", "days")}`;
  // The slider runs over positions 0..6. A value that is not on the list (never saved by this panel) falls back to the default stop.
  const found = RETENTION_CHOICES.indexOf(value);
  const position = found >= 0 ? found : RETENTION_CHOICES.indexOf(RETENTION_DEFAULT);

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
        min={0}
        max={RETENTION_CHOICES.length - 1}
        step={1}
        value={position}
        aria-label={label}
        aria-valuetext={days}
        disabled={disabled || locked}
        onChange={(e) => onChange(RETENTION_CHOICES[Number(e.target.value)])}
        className="h-2 w-full cursor-pointer accent-[#297b55] disabled:cursor-not-allowed"
      />
      <div className="flex justify-between text-[11.5px] tabular-nums text-ink-muted" aria-hidden="true">
        {RETENTION_CHOICES.map((tick) => (
          <span key={tick} className={tick === value ? "font-semibold text-ink" : undefined}>
            {tick}
          </span>
        ))}
      </div>
    </div>
  );
}
