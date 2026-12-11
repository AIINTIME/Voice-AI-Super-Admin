"use client";

import { useId, useMemo, useRef, useState } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { Tag, ToggleSwitch } from "@/app/components/agent-studio/controls";
import { ProviderMark } from "@/app/components/agent-studio/provider-icon";
import { SwitchRow } from "@/app/components/agent-studio/settings-ui";
import type { ModelOption } from "@/app/components/agent-studio/types";

interface Provider {
  name: string;
  models: ModelOption[];
}

/** An on/off for the picked provider itself, shown in the header of its panel (for example "Enabled for this tenant"). */
export interface ProviderSwitch {
  /** The words next to the switch. */
  label: string;
  checked: (providerName: string) => boolean;
  /** Cannot be turned on (it can still be turned off). */
  disabled: (providerName: string) => boolean;
  /** Why it is disabled, shown under the switch. */
  hint: (providerName: string) => string | undefined;
  onChange: (providerName: string, next: boolean) => void;
}

const smallBtn =
  "rounded-full border border-accent-violet-500/25 bg-white/60 px-3 py-1 text-xs font-medium text-[#345746] transition-all duration-200 hover:-translate-y-px hover:border-accent-violet-500 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:translate-y-0 disabled:hover:border-accent-violet-500/25";

/**
 * The permissions for one kind of model (LLM, STT or TTS), provider by provider: the providers on the left, the picked
 * provider's models on the right. The value is one on/off per model id; a provider is only a way to reach its models.
 * By default the last enabled model of the list can never be switched off, because an admin with no model of a kind could
 * not run an agent. `allowNone` lifts that, for lists where "none enabled" is a normal starting state.
 */
export function ModelProviders({
  models,
  rowIcon,
  lastOneHint,
  enabled,
  onChange,
  locked,
  allowNone = false,
  providerSwitch,
}: {
  /** The models of this kind. */
  models: ModelOption[];
  /** The icon on each model row. */
  rowIcon: LucideIcon;
  /** Shown on the last enabled model's switch, for example "At least one language model must stay enabled." */
  lastOneHint: string;
  /** Model id -> on or off. A missing id counts as off. */
  enabled: Record<string, boolean>;
  /** Called with the whole map after a switch. */
  onChange: (next: Record<string, boolean>) => void;
  /** The tenant is switched off: every model shows as off and cannot be changed. */
  locked?: boolean;
  /** Allow every model of the list to be switched off. */
  allowNone?: boolean;
  /** An on/off for the picked provider, in the header of its panel. Leave out for lists whose providers have none. */
  providerSwitch?: ProviderSwitch;
}) {
  const t = useT();
  const providers = useMemo<Provider[]>(() => {
    const byName = new Map<string, ModelOption[]>();
    for (const model of models) byName.set(model.vendor, [...(byName.get(model.vendor) ?? []), model]);
    return [...byName.entries()].map(([name, list]) => ({ name, models: list }));
  }, [models]);

  const [pickedName, setPickedName] = useState(providers[0]?.name ?? "");
  const modelListRef = useRef<HTMLUListElement>(null);
  // Phones: each provider is a row that opens in place to show its models. One open at a time, all closed to start.
  const [openName, setOpenName] = useState<string | null>(null);
  const panelId = useId();
  const active = providers.find((p) => p.name === pickedName) ?? providers[0];

  const isOn = (id: string) => enabled[id] ?? false;
  const countOn = (list: ModelOption[]) => list.filter((m) => isOn(m.id)).length;
  const totalOn = countOn(models);
  const lastOne = lastOneHint;
  // The words next to the provider switch say what pressing it does.
  const switchText = (on: boolean) => (on ? t("superAdmin.agentStudio.providers.disableModel", "Disable Model") : t("superAdmin.agentStudio.providers.enableModel", "Enable Model"));
  const lockedHint = t("superAdmin.tenants.lockedHint", "This tenant is switched off. Switch it on to change this.");

  // A model marked unavailable cannot be switched on (its provider is off), so "Enable all" skips it. Switching off is always fine.
  const setMany = (list: ModelOption[], next: boolean) =>
    onChange({ ...enabled, ...Object.fromEntries(list.filter((m) => !next || !m.unavailable).map((m) => [m.id, next])) });

  if (!active) return null;
  const activeOn = countOn(active.models);
  // Switching this provider fully off must leave at least one model on somewhere else.
  const blockedDisableAll = !allowNone && totalOn - activeOn === 0;

  // As tall as the picked provider's models need, up to a limit (and at least 11rem), so a provider with two models does not leave a tall empty box.
  // The provider list takes its height from that box and scrolls inside it.
  // One provider switch, for the phone list below. On gives the tenant the provider only; Off also switches all of its models off.
  const setProviderOn = (provider: Provider, next: boolean) => {
    providerSwitch?.onChange(provider.name, next);
    if (!next) onChange({ ...enabled, ...Object.fromEntries(provider.models.map((m) => [m.id, false])) });
  };

  return (
    <>
    {/* Phones and small tablets: the providers as a list; a tap opens one in place and shows its models. */}
    <ul aria-label={t("superAdmin.agentStudio.providers.label", "Providers")} className="flex min-w-0 flex-col gap-2 md:hidden">
      {providers.map((provider, index) => {
        const on = countOn(provider.models);
        const total = provider.models.length;
        const open = openName === provider.name;
        const providerOn = providerSwitch?.checked(provider.name) ?? false;
        const blockedAll = !allowNone && totalOn - on === 0;
        const tone = on === total ? "success" : on === 0 ? "danger" : "warning";
        const id = `${panelId}-${index}`;
        return (
          <li key={provider.name} className={cn("min-w-0 overflow-hidden rounded-2xl border transition-[border-color,box-shadow,background-color] duration-200", open ? "border-accent-violet-500/50 bg-white shadow-[0_8px_20px_rgba(41,123,85,0.12)]" : "border-white bg-white/60")}>
            <div className="flex items-center gap-2 pr-1">
              <button
                type="button"
                aria-expanded={open}
                aria-controls={id}
                onClick={() => setOpenName(open ? null : provider.name)}
                className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-violet-500"
              >
                <ProviderMark name={provider.name} faded={on === 0} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-ink">{provider.name}</span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-ink-muted">
                    {total} {total === 1 ? t("superAdmin.agentStudio.providers.model", "model") : t("superAdmin.agentStudio.providers.models", "models")}
                    {/* With a provider switch the count sits beside the model count; without one it keeps the badge on the right. */}
                    {providerSwitch && <Tag tone={tone}>{on}/{total}</Tag>}
                  </span>
                </span>
              </button>
              {providerSwitch ? (
                <ToggleSwitch
                  checked={providerOn}
                  disabled={locked || (!providerOn && providerSwitch.disabled(provider.name))}
                  title={locked ? lockedHint : providerSwitch.hint(provider.name)}
                  label={`${provider.name}: ${switchText(providerOn)}`}
                  onChange={(next) => setProviderOn(provider, next)}
                />
              ) : (
                <Tag size="lg" tone={tone}>
                  {on}/{total}
                </Tag>
              )}
              <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => setOpenName(open ? null : provider.name)} className="flex h-10 w-9 shrink-0 items-center justify-center rounded-full text-ink-muted">
                <ChevronDown size={18} strokeWidth={2.2} className={cn("transition-transform duration-200", open && "rotate-180")} />
              </button>
            </div>
            {open && (
              <div id={id} className="flex flex-col gap-2 border-t border-ink/10 px-2.5 pb-2.5 pt-2.5">
                {providerSwitch ? (
                  !locked && !providerOn && providerSwitch.hint(provider.name) && <p className="px-1 text-[13px] leading-snug text-ink-muted">{providerSwitch.hint(provider.name)}</p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" className={cn(smallBtn, "py-2 text-[13.5px]")} disabled={locked || provider.models.every((m) => isOn(m.id) || m.unavailable)} onClick={() => setMany(provider.models, true)}>
                      {t("superAdmin.agentStudio.providers.enableAll", "Enable all")}
                    </button>
                    <button
                      type="button"
                      className={cn(smallBtn, "py-2 text-[13.5px]")}
                      disabled={locked || on === 0 || blockedAll}
                      title={locked ? lockedHint : blockedAll ? lastOne : undefined}
                      onClick={() => setMany(provider.models, false)}
                    >
                      {t("superAdmin.agentStudio.providers.disableAll", "Disable all")}
                    </button>
                  </div>
                )}
                <ul aria-label={`${provider.name} ${t("superAdmin.agentStudio.providers.models", "models")}`} className="flex flex-col gap-1.5">
                  {provider.models.map((model) => {
                    const modelOn = isOn(model.id);
                    const blocked = !!model.unavailable && !modelOn;
                    return (
                      <SwitchRow
                        key={model.id}
                        tile
                        nested
                        oneLine
                        icon={rowIcon}
                        name={model.name}
                        checked={modelOn}
                        disabled={locked || blocked || (!allowNone && modelOn && totalOn === 1)}
                        lockedHint={locked ? lockedHint : blocked ? model.unavailableHint : lastOne}
                        onChange={(next) => onChange({ ...enabled, [model.id]: next })}
                      />
                    );
                  })}
                </ul>
              </div>
            )}
          </li>
        );
      })}
    </ul>

    {/* From md up: providers on the left, the picked provider's models on the right. */}
    <div className="hidden min-w-0 gap-4 md:grid md:min-h-[11rem] md:max-h-[clamp(14rem,36dvh,20rem)] md:grid-cols-[300px_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)]">
      {/* Providers */}
      <nav
        aria-label={t("superAdmin.agentStudio.providers.label", "Providers")}
        className="scrollbar-visible flex max-h-48 min-h-0 flex-col gap-2 overflow-x-hidden overflow-y-scroll overscroll-y-contain rounded-xl py-1 pl-1 pr-2 md:h-0 md:max-h-none md:min-h-full"
      >
        {providers.map((provider) => {
          const on = countOn(provider.models);
          const total = provider.models.length;
          const picked = provider.name === active.name;
          return (
            <button
              key={provider.name}
              type="button"
              aria-current={picked ? "true" : undefined}
              onClick={() => {
                setPickedName(provider.name);
                if (modelListRef.current) modelListRef.current.scrollTop = 0;
              }}
              className={cn(
                "flex w-full shrink-0 items-center gap-3 rounded-xl border px-3 py-2 text-left transition-all duration-200 ease-soft",
                picked
                  ? "border-accent-violet-500/60 bg-white shadow-[0_8px_20px_rgba(41,123,85,0.14)]"
                  : "border-white/70 bg-white/55 hover:-translate-y-px hover:bg-white/85"
              )}
            >
              <ProviderMark name={provider.name} faded={on === 0} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold text-ink">{provider.name}</span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-muted">
                  {total} {total === 1 ? t("superAdmin.agentStudio.providers.model", "model") : t("superAdmin.agentStudio.providers.models", "models")}
                  {/* On a very narrow card the count joins this line, so the name is not cut to a letter. */}
                  <span className="min-[420px]:hidden">
                    <Tag size="lg" tone={on === total ? "success" : on === 0 ? "danger" : "warning"}>
                      {on}/{total}
                    </Tag>
                  </span>
                </span>
              </span>
              <span className="max-[419px]:hidden">
                <Tag size="lg" tone={on === total ? "success" : on === 0 ? "danger" : "warning"}>
                  {on}/{total}
                </Tag>
              </span>
            </button>
          );
        })}
      </nav>

      {/* The picked provider's models */}
      <div className="flex max-h-72 min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-white bg-white/60 p-2.5 sm:p-3.5 md:max-h-none">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BFDCCB] bg-[#DDEDE3] px-3 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <ProviderMark name={active.name} faded={activeOn === 0} />
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5">
              <h4 className="truncate text-[15px] font-bold tracking-[-0.01em] text-ink">{active.name}</h4>
              <p className="text-[12.5px] text-ink-muted sm:whitespace-nowrap">
                {activeOn} {t("superAdmin.agentStudio.models.of", "of")} {active.models.length} {t("superAdmin.agentStudio.providers.modelsEnabled", "models enabled")}
              </p>
            </div>
          </div>
          {providerSwitch && (
            <div className="flex min-w-0 flex-col items-start gap-1">
              <label className="flex items-center gap-2.5">
                <span className="text-[12.5px] font-medium text-ink">{switchText(providerSwitch.checked(active.name))}</span>
                <ToggleSwitch
                  checked={providerSwitch.checked(active.name)}
                  disabled={locked || (!providerSwitch.checked(active.name) && providerSwitch.disabled(active.name))}
                  title={locked ? lockedHint : providerSwitch.hint(active.name)}
                  label={`${active.name}: ${switchText(providerSwitch.checked(active.name))}`}
                  // One switch for the whole provider. On gives the tenant the provider only: its models stay as they are, and each one
                  // is switched on by hand. Off takes the provider and all of its models away.
                  onChange={(next) => {
                    providerSwitch.onChange(active.name, next);
                    if (!next) onChange({ ...enabled, ...Object.fromEntries(active.models.map((m) => [m.id, false])) });
                  }}
                />
              </label>
              {!locked && !providerSwitch.checked(active.name) && providerSwitch.hint(active.name) && (
                <p className="max-w-[260px] text-[11.5px] leading-snug text-ink-muted">{providerSwitch.hint(active.name)}</p>
              )}
            </div>
          )}
          {/* Lists whose providers have no switch of their own keep Enable all and Disable all. */}
          {!providerSwitch && (
            <div className="flex items-center gap-2">
              <button type="button" className={smallBtn} disabled={locked || active.models.every((m) => isOn(m.id) || m.unavailable)} onClick={() => setMany(active.models, true)}>
                {t("superAdmin.agentStudio.providers.enableAll", "Enable all")}
              </button>
              <button
                type="button"
                className={smallBtn}
                disabled={locked || activeOn === 0 || blockedDisableAll}
                title={locked ? lockedHint : blockedDisableAll ? lastOne : undefined}
                onClick={() => setMany(active.models, false)}
              >
                {t("superAdmin.agentStudio.providers.disableAll", "Disable all")}
              </button>
            </div>
          )}
        </div>

        <ul
          ref={modelListRef}
          aria-label={`${active.name} ${t("superAdmin.agentStudio.providers.models", "models")}`}
          tabIndex={0}
          className="scrollbar-visible mt-2.5 grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] content-start gap-2 overflow-x-hidden overflow-y-scroll overscroll-y-contain rounded-lg pr-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-violet-500"
        >
          {active.models.map((model) => {
            const on = isOn(model.id);
            const blocked = !!model.unavailable && !on;
            return (
              <SwitchRow
                key={model.id}
                tile
                oneLine
                icon={rowIcon}
                name={model.name}
                checked={on}
                // The last enabled model cannot be switched off. A switched-off tenant cannot change any model.
                disabled={locked || blocked || (!allowNone && on && totalOn === 1)}
                lockedHint={locked ? lockedHint : blocked ? model.unavailableHint : lastOne}
                onChange={(next) => onChange({ ...enabled, [model.id]: next })}
              />
            );
          })}
        </ul>
      </div>
    </div>
    </>
  );
}
