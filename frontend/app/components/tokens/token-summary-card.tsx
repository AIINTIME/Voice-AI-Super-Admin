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
    <li className={cn("relative isolate flex items-start gap-3.5 overflow-hidden rounded-[24px] border border-white p-4 shadow-[0_8px_24px_rgba(41,123,85,0.08)]", style.card)}>
      <ToneWave color={style.wave} side="right" />
      <span aria-hidden="true" className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl shadow-[0_4px_12px_rgba(19,43,32,0.08),inset_0_1px_0_#fff]", style.tile)}>
        <Icon size={21} />
      </span>
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-ink">{label}</p>
        <p title={exact} className="mt-2 font-display text-[30px] font-bold leading-none tracking-[-0.035em] tabular-nums text-ink">{value}</p>
        <p className="mt-2 text-[11px] text-ink-muted">{caption}</p>
      </div>
    </li>
  );
}
