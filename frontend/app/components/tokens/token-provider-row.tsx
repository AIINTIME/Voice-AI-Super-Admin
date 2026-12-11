"use client";

import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { ProviderMark } from "@/app/components/agent-studio/provider-icon";
import { isUnlimited } from "@/app/mockup-data/tokens";
import { TokenAllocationControl } from "./token-allocation-control";
import { TokenEditButton } from "./token-edit-button";
import { TokenPayAsYouGoButton } from "./token-pay-as-you-go-button";
import { TokenUsageBar } from "./token-usage-bar";

const Divider = ({ column }: { column: string }) => <span aria-hidden="true" className={cn("hidden h-14 w-px self-center bg-ink/10 min-[1480px]:row-start-1 min-[1480px]:block", column)} />;

/** One provider: logo and models, a single used/remaining bar, and the monthly allocation with its arrows.
 *  Pay as you go turns the allocation to unlimited; the number, arrows and edit button stay off until it is switched off. */
export function TokenProviderRow({
  provider,
  limit,
  used,
  editing,
  locked,
  resetKey,
  onChange,
  onToggleEditing,
  onTogglePayAsYouGo,
  formatNumber,
  unit,
  max,
  step,
  usageLabel,
  showUsage = true,
  showPayAsYouGo = true,
  noModelsText,
  poolNote,
}: {
  provider: { name: string; models: { name: string }[] };
  limit: number;
  used: number;
  editing: boolean;
  locked: boolean;
  /** Changing this clears whatever the allocation box was typing. */
  resetKey: string;
  onChange: (value: number) => void;
  onToggleEditing: () => void;
  onTogglePayAsYouGo: () => void;
  formatNumber: (value: number) => string;
  /** The live LLM rows leave the usage bar out (usage is not kept here) and have no Pay as you go. STT and TTS keep both. */
  showUsage?: boolean;
  showPayAsYouGo?: boolean;
  /** Shown instead of the model names when the provider has no model given yet. */
  noModelsText?: string;
  /** A line under the model names, for example what is left of the provider's account. */
  poolNote?: string;
  /** STT and TTS rows pass their own unit (minutes or credits), highest allocation and arrow step. The LLM rows leave all four out. */
  unit?: string;
  max?: number;
  step?: number;
  usageLabel?: string;
}) {
  const t = useT();
  const payAsYouGo = isUnlimited(limit);
  return (
    // Plain white card. shrink-0: the list scrolls, so a card must keep its own height instead of being squeezed to fit.
    <li className="shrink-0 rounded-[22px] border border-ink/10 bg-white px-3 py-3.5 max-sm:py-3 shadow-[0_6px_18px_rgba(41,123,85,0.07)] sm:px-5 sm:py-4">
      {/* Narrow: stacked. Medium: logo and allocation as two equal halves, the bar below. Wide (1480px and up, the first width
          where the field and both buttons fit one line): three sections split by dividers. The allocation section is as wide as
          its three controls and sits flush right; the other two share the rest. Every card has the same controls, so the
          dividers line up from card to card. */}
      <div className={cn("grid items-center gap-x-4 gap-y-4 max-sm:gap-y-2.5 lg:grid-cols-2", showUsage ? "min-[1480px]:grid-cols-[minmax(0,1fr)_1px_minmax(0,1.1fr)_1px_max-content]" : "min-[1480px]:grid-cols-[minmax(0,1fr)_1px_max-content]")}>
        <div className="flex items-center gap-3 lg:col-start-1 lg:row-start-1 min-[1480px]:col-start-1">
          <ProviderMark name={provider.name} faded={locked || limit === 0} large />
          <div className="min-w-0">
            <h3 className="text-[15px] font-bold text-ink">{provider.name}</h3>
            <p className="mt-1 text-[11.5px] max-sm:text-[13px] leading-relaxed text-ink-muted">{provider.models.length > 0 ? provider.models.map((model) => model.name).join(", ") : (noModelsText ?? "")}</p>
            {poolNote && <p className="mt-1 text-[11.5px] max-sm:text-[13px] font-medium leading-relaxed text-ink">{poolNote}</p>}
          </div>
        </div>
        <Divider column="min-[1480px]:col-start-2" />
        {showUsage && (
          <>
            <div className="min-w-0 lg:col-span-2 lg:row-start-2 min-[1480px]:col-span-1 min-[1480px]:col-start-3 min-[1480px]:row-start-1">
              <TokenUsageBar provider={provider.name} used={used} limit={limit} formatNumber={formatNumber} usageLabel={usageLabel} />
            </div>
            <Divider column="min-[1480px]:col-start-4" />
          </>
        )}
        <div className={cn("min-w-0 lg:col-start-2 lg:row-start-1", showUsage ? "min-[1480px]:col-start-5" : "min-[1480px]:col-start-3")}>
          <span className="mb-1.5 max-sm:mb-1 block text-[12.5px] max-sm:text-[13.5px] font-medium text-ink-muted">
            {t("superAdmin.tokens.allocation", "Monthly allocation")}
            {/* On a very narrow card the unit leaves the number box, which then has room for a long number. */}
            <span className="min-[380px]:hidden"> ({unit ?? t("superAdmin.tokens.unit", "tokens")})</span>
          </span>
          {/* Field, pay as you go and edit button share one line, in that order. The field has a fixed width (room for 10,000,000
              and its unit). They only wrap on a card too narrow to hold all three. */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Phone: with Pay as you go the field takes its own line and the two buttons share the next; without it the field and the edit button share one line. Same height everywhere. */}
            <div className={cn("w-[188px] max-w-full shrink-0 max-sm:w-auto max-sm:min-w-0 max-sm:flex-1", showPayAsYouGo ? "max-sm:basis-full" : "max-sm:basis-[150px]")}>
              <TokenAllocationControl key={resetKey} provider={provider.name} value={limit} onChange={onChange} editing={editing} disabled={locked} unit={unit} max={max} step={step} />
            </div>
            {showPayAsYouGo && <TokenPayAsYouGoButton provider={provider.name} active={payAsYouGo} disabled={locked} onToggle={onTogglePayAsYouGo} className="max-sm:flex-1" />}
            <TokenEditButton provider={provider.name} editing={editing} disabled={locked || payAsYouGo} onToggle={onToggleEditing} className="max-sm:flex-1" />
          </div>
        </div>
      </div>
    </li>
  );
}
