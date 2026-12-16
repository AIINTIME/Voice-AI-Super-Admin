"use client";

import type { ReactNode } from "react";
import { CircleCheck, Eye, Layers, Pencil } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";

/** One figure of the strip: an icon tile, the number, and its label. */
function Stat({ tile, value, label, className, hero }: { tile: ReactNode; value: number; label: string; className?: string; hero?: boolean }) {
  return (
    <div
      className={`flex items-center justify-center gap-3 max-sm:justify-start max-sm:gap-3 max-sm:rounded-2xl max-sm:border max-sm:border-white max-sm:bg-gradient-to-br max-sm:p-3 max-sm:shadow-[0_3px_10px_rgba(41,123,85,0.08)] ${hero ? "max-sm:p-3.5" : ""} ${className ?? ""}`}
    >
      {tile}
      <div className="min-w-0 leading-tight">
        <p className={`text-[23px] font-bold leading-[25px] tracking-[-0.02em] text-ink ${hero ? "max-sm:text-[30px] max-sm:leading-[32px]" : "max-sm:text-[22px]"}`}>{value}</p>
        <p className={`mt-0.5 text-[12px] leading-[15px] text-ink-muted ${hero ? "max-sm:text-[13px]" : "max-sm:text-[12px]"}`}>{label}</p>
      </div>
    </div>
  );
}

/**
 * The banner at the top of Enable Modules: how many modules the tenant app has, how many the selected tenant has on, how many are off,
 * and how many of the enabled ones the tenant may change (Edit Access) or only look at (View Only). The figures follow the draft on the
 * screen, so a toggle moves them before it is saved.
 */
export function TenantOverview({ total, enabled, editable, viewOnly }: { total: number; enabled: number; editable: number; viewOnly: number }) {
  const t = useT();
  const disabled = total - enabled;

  return (
    <section
      aria-label={t("superAdmin.modules.overview.title", "Tenant Overview")}
      data-search-target="modules-overview"
      className="relative min-h-[172px] overflow-hidden rounded-[16px] border border-[#EDF2EF] bg-gradient-to-br from-[#FCFDFC] via-[#F6FAF8] to-[#E8F7EF] px-4 pb-4 pt-[19px] max-sm:min-h-0 max-sm:px-3 max-sm:pb-3 max-sm:pt-4 shadow-[0_5px_16px_rgba(41,123,85,0.045)]"
    >
      <svg aria-hidden="true" viewBox="0 0 600 160" preserveAspectRatio="none" className="pointer-events-none absolute bottom-0 right-0 h-full w-3/5">
        <defs>
          <linearGradient id="tenant-overview-wave-a" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#DFF5E9" stopOpacity="0.25" />
            <stop offset="0.52" stopColor="#B6E9CD" stopOpacity="0.44" />
            <stop offset="1" stopColor="#79D5A5" stopOpacity="0.54" />
          </linearGradient>
          <linearGradient id="tenant-overview-wave-b" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#D8F2E3" stopOpacity="0.16" />
            <stop offset="0.58" stopColor="#C8EED9" stopOpacity="0.46" />
            <stop offset="1" stopColor="#A4E2BF" stopOpacity="0.58" />
          </linearGradient>
          <linearGradient id="tenant-overview-wave-c" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#E7F8EE" stopOpacity="0.1" />
            <stop offset="0.55" stopColor="#C7EED8" stopOpacity="0.42" />
            <stop offset="1" stopColor="#85D8AC" stopOpacity="0.5" />
          </linearGradient>
        </defs>
        <path d="M0 86 C36 83 49 48 88 49 C126 50 142 76 179 75 C220 74 233 53 276 39 C316 26 342 22 375 23 C412 24 432 4 463 4 C505 4 521 43 552 43 C575 43 589 25 600 20 L600 160 L0 160 Z" fill="url(#tenant-overview-wave-b)" />
        <path d="M0 101 C34 96 53 72 83 70 C116 68 136 91 169 94 C202 97 231 80 265 69 C306 55 331 48 363 49 C395 50 421 28 452 26 C489 24 510 60 541 65 C568 70 587 52 600 45 L600 160 L0 160 Z" fill="url(#tenant-overview-wave-a)" />
        <path d="M42 160 C87 130 113 101 149 99 C184 97 201 121 237 121 C274 121 302 94 336 80 C369 67 396 65 423 72 C455 80 478 100 511 99 C547 98 576 72 600 63 L600 160 Z" fill="url(#tenant-overview-wave-c)" />
        <path d="M0 86 C36 83 49 48 88 49 C126 50 142 76 179 75 C220 74 233 53 276 39 C316 26 342 22 375 23 C412 24 432 4 463 4 C505 4 521 43 552 43 C575 43 589 25 600 20" fill="none" stroke="#FFFFFF" strokeOpacity="0.52" strokeWidth="1.2" />
        <path d="M0 101 C34 96 53 72 83 70 C116 68 136 91 169 94 C202 97 231 80 265 69 C306 55 331 48 363 49 C395 50 421 28 452 26 C489 24 510 60 541 65 C568 70 587 52 600 45" fill="none" stroke="#FFFFFF" strokeOpacity="0.48" strokeWidth="1" />
      </svg>

      <div className="relative">
        <h2 className="text-[18px] font-bold leading-6 sm:text-[20px] tracking-[-0.02em] text-ink">{t("superAdmin.modules.overview.title", "Tenant Overview")}</h2>
        <p className="mt-0.5 text-[12.5px] leading-4 text-ink-muted">{t("superAdmin.modules.overview.subtitle", "The home screen of the tenant app.")}</p>

        <div className="mt-3.5 grid min-h-[66px] grid-cols-2 items-stretch gap-2.5 rounded-[14px] sm:mt-[27px] sm:items-center sm:border sm:border-white/90 sm:bg-white/80 sm:shadow-[0_3px_12px_rgba(41,123,85,0.045)] sm:backdrop-blur-[2px] sm:grid-cols-5 sm:gap-x-0 sm:gap-y-0 sm:divide-x sm:divide-[#DCE3DF] sm:px-2 sm:py-1 [&>*]:sm:min-h-[34px]">
          <Stat
            value={total}
            className="col-span-2 sm:col-span-1 max-sm:from-white max-sm:to-[#DDF3E6]"
            hero
            label={t("superAdmin.modules.overview.total", "Total Modules")}
            tile={
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E9FBEF] text-[#176B40]">
                <Layers size={21} strokeWidth={2} aria-hidden="true" />
              </span>
            }
          />
          <Stat
            value={enabled}
            className="sm:col-span-1 max-sm:from-white max-sm:to-[#E4F6EB]"
            label={t("superAdmin.modules.overview.enabled", "Enabled")}
            tile={
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EAF9E7] text-[#168638]">
                <CircleCheck size={23} strokeWidth={2} aria-hidden="true" />
              </span>
            }
          />
          <Stat
            value={disabled}
            className="sm:col-span-1 max-sm:from-white max-sm:to-[#E9EEEC]"
            label={t("superAdmin.modules.overview.disabled", "Disabled")}
            tile={
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F0F3F2] text-[#5B6B63]">
                <Layers size={21} strokeWidth={2} aria-hidden="true" />
              </span>
            }
          />
          <Stat
            value={editable}
            className="sm:col-span-1 max-sm:from-white max-sm:to-[#E1F0FB]"
            label={t("superAdmin.modules.overview.editAccess", "Edit Access")}
            tile={
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E3F4EA] text-[#176B40]">
                <Pencil size={20} strokeWidth={2} aria-hidden="true" />
              </span>
            }
          />
          <Stat
            value={viewOnly}
            className="sm:col-span-1 max-sm:from-white max-sm:to-[#FCEFD4]"
            label={t("superAdmin.modules.overview.viewOnly", "View Only")}
            tile={
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-status-warning-bg text-status-warning-text">
                <Eye size={21} strokeWidth={2} aria-hidden="true" />
              </span>
            }
          />
        </div>
      </div>
    </section>
  );
}
