import type { LucideIcon } from "lucide-react";
import { cn } from "@/app/common/lib/utils";
import { TOKEN_TONES, ToneWave, type TokenTone } from "./token-tone";

/** One headline number of the Tokens page: tinted card, icon tile on the left, label, value and caption on the right. */
export function TokenSummaryCard({
  label,
  value,
  exact,
  caption,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  exact?: string;
  caption: string;
  icon: LucideIcon;
  tone: TokenTone;
}) {
  const style = TOKEN_TONES[tone];
  return (
    <li className={cn("relative isolate grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1 overflow-hidden rounded-[20px] border border-white p-3.5 shadow-[0_8px_24px_rgba(41,123,85,0.08)] sm:flex sm:items-start sm:gap-3.5 sm:rounded-[24px] sm:p-4 sm:shadow-[0_8px_24px_rgba(41,123,85,0.08)]", style.card)}>
      <ToneWave color={style.wave} side="right" />
      <span aria-hidden="true" className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl sm:h-11 sm:w-11 sm:rounded-2xl shadow-[0_4px_12px_rgba(19,43,32,0.08),inset_0_1px_0_#fff]", style.tile)}>
        <Icon size={21} />
      </span>
      {/* Phone: contents, so icon and label share one row and the number and caption run full width under them, like the Dashboard cards. */}
      <div className="contents min-w-0 sm:block">
        <p className="min-w-0 text-[12.5px] font-medium leading-tight text-ink sm:text-[13px]">{label}</p>
        <p title={exact} className="col-span-2 mt-1 font-display text-[26px] sm:mt-2 sm:text-[30px] font-bold leading-none tracking-[-0.035em] tabular-nums text-ink">{value}</p>
        <p className="col-span-2 text-[11px] leading-snug text-ink-muted sm:mt-2">{caption}</p>
      </div>
    </li>
  );
}
