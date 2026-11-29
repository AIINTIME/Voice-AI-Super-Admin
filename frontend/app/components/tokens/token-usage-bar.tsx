"use client";

import { useT } from "@/app/common/lib/i18n/language-provider";
import { isUnlimited } from "@/app/mockup-data/tokens";

/** One bar per provider: the filled part is used tokens, the rest is what remains of the allocation.
 *  On pay as you go there is no cap, so the bar shows no fill and the remaining side reads Unlimited. */
export function TokenUsageBar({
  provider,
  used,
  limit,
  formatNumber,
  usageLabel,
}: {
  provider: string;
  used: number;
  limit: number;
  formatNumber: (value: number) => string;
  /** Names the bar for screen readers. Token usage when left out. */
  usageLabel?: string;
}) {
  const t = useT();
  const unlimited = isUnlimited(limit);
  const unlimitedText = t("superAdmin.tokens.unlimited", "Unlimited");
  const remaining = Math.max(0, limit - used);
  const over = !unlimited && used > limit;
  const percent = unlimited ? 0 : limit > 0 ? Math.min(100, (used / limit) * 100) : used > 0 ? 100 : 0;

  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-3 text-[12.5px]">
        <span className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${over ? "bg-status-warning" : "bg-[#1f9a62]"}`} />
          <span className="text-ink-muted">{t("superAdmin.tokens.usedLabel", "Used")}</span>
          <span className="font-semibold tabular-nums text-ink">{formatNumber(used)}</span>
        </span>
        <span className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${unlimited ? "bg-[#1f9a62]/40" : "bg-[#cdd5d1]"}`} />
          <span className="text-ink-muted">{t("superAdmin.tokens.remaining", "Remaining")}</span>
          <span className="font-semibold tabular-nums text-ink">{unlimited ? unlimitedText : formatNumber(remaining)}</span>
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={`${provider}: ${usageLabel ?? t("superAdmin.tokens.usage", "Token usage")}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
        aria-valuetext={`${formatNumber(used)} / ${unlimited ? unlimitedText : formatNumber(limit)}`}
        className={`mt-3 h-3 overflow-hidden rounded-full ${unlimited ? "bg-gradient-to-r from-[#35b97b]/25 to-[#1f8c5c]/25" : "bg-[#d7dedb]"}`}
      >
        <div
          className={`h-full rounded-full transition-[width] duration-200 ${over ? "bg-status-warning" : "bg-gradient-to-r from-[#35b97b] to-[#1f8c5c]"}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      {over && <p className="mt-2 text-[11px] font-medium text-status-warning-text">{t("superAdmin.tokens.overAllocation", "Usage exceeds this allocation")}</p>}
    </div>
  );
}
