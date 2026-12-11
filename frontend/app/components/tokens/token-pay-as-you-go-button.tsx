"use client";

import { Infinity as InfinityIcon } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";

/** Toggle: on, the provider has no monthly cap and is billed for what it uses. Off, it returns to its last monthly limit. */
export function TokenPayAsYouGoButton({
  provider,
  active,
  disabled,
  onToggle,
  className = "",
}: {
  provider: string;
  active: boolean;
  disabled: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const t = useT();
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active}
      aria-label={`${provider}: ${t("superAdmin.tokens.payAsYouGo", "Pay as you go")}`}
      onClick={onToggle}
      className={`inline-flex h-10 max-sm:h-10 [@media(pointer:coarse)]:h-11 sm:[@media(pointer:coarse)]:h-[52px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 max-sm:px-3 text-[12px] max-sm:text-[13.5px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-violet-500 disabled:cursor-not-allowed disabled:opacity-50 ${active ? "border-accent-violet-500/40 bg-accent-violet-100 text-accent-violet-700" : "border-ink/10 bg-white text-ink-muted hover:border-accent-violet-500/40 hover:text-accent-violet-700"} ${className}`}
    >
      <InfinityIcon size={14} strokeWidth={2.2} aria-hidden="true" />
      {t("superAdmin.tokens.payAsYouGo", "Pay as you go")}
    </button>
  );
}
