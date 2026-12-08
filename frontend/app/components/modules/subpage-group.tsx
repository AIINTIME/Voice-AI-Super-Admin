"use client";

import { useEffect, useRef } from "react";
import { ChevronRight } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { LevelPicker } from "@/app/components/modules/level-picker";
import { OptionPanel } from "@/app/components/modules/option-panel";
import type { AccessLevel, TenantItem } from "@/app/components/tenants/modules-api";

/**
 * One sub-page of a module (for Agent Studio: Agents, Tools, Knowledge Base, Regression Tests) as a row that opens and closes.
 *
 * The row has the sub-page's own Edit or View. Closed, it says how many of its tabs and buttons are at View ("2 at View"). Open, it
 * shows its Tabs and its Buttons, indented under a line. Only the groups the sub-page has are shown. The rows come from the server,
 * so a new tab or button needs no change here.
 *
 * Whether the row is open is decided by the page (`open`, `onToggle`), so only one sub-page is open at a time and the page can never
 * grow by more than one panel. The panel (see OptionPanel) has a height limit taken from the viewport, scrolls inside, and has a search
 * field above the rows when there are many. Every card has the same width (28.5rem at most, the full column on a phone), open or closed.
 *
 * A child can never be higher than its parent: under a View sub-page (or a View module) its tabs and buttons are locked at View.
 */
export function SubPageGroup({
  subPage,
  tabs,
  actions,
  levelOf,
  effectiveOf,
  onChange,
  disabled,
  open,
  onToggle,
}: {
  subPage: TenantItem;
  tabs: TenantItem[];
  actions: TenantItem[];
  /** The draft level of a key: its own choice, ignoring its parents. */
  levelOf: (key: string) => AccessLevel;
  /** The level that applies to a key in the draft: the lowest from its module down to it. */
  effectiveOf: (key: string) => AccessLevel;
  onChange: (key: string, next: AccessLevel) => void;
  /** The whole screen is locked (tenant switched off, saving). */
  disabled?: boolean;
  /** Whether the panel is open. Closed by default: the Super Admin opens only the sub-page they came for. */
  open: boolean;
  onToggle: () => void;
}) {
  const t = useT();
  const card = useRef<HTMLLIElement>(null);
  // After it opens, bring the card into view if the panel would sit below the fold. "nearest" does nothing when it is already visible.
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      card.current?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [open]);
  const children = [...tabs, ...actions];
  const atView = children.filter((child) => effectiveOf(child.key) === "view").length;
  const subPageLocked = effectiveOf(subPage.parent) === "view";
  const panelId = `subpage-${subPage.key}`;
  // A sub-page with no tab or button of its own has nothing to open: the row is only its Edit or View.
  const expandable = children.length > 0;

  const row = (item: TenantItem) => {
    const lockedByParent = effectiveOf(item.parent) === "view";
    return (
      <li key={item.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
        <span className="min-w-0 flex-1 basis-32 break-words text-[13.5px] font-medium text-ink">{item.name}</span>
        <LevelPicker
          value={lockedByParent ? "view" : levelOf(item.key)}
          onChange={(next) => onChange(item.key, next)}
          label={`${item.name} ${t("superAdmin.modules.levelSuffix", "level")}`}
          disabled={disabled}
          locked={lockedByParent}
          lockedHint={`${subPage.name} ${t("superAdmin.modules.lockedByParent", "is View, so this cannot be higher.")}`}
        />
      </li>
    );
  };

  return (
    // min-w-0: the card keeps the width of its grid column, whatever is inside it.
    <li ref={card} className="w-full min-w-0 max-w-[28.5rem] scroll-mb-4 rounded-xl border border-white bg-white/50 px-2.5 py-2.5 sm:px-3.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {expandable ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={onToggle}
            className="flex min-w-0 flex-1 basis-40 items-center gap-2 rounded-lg py-1 text-left"
          >
            <ChevronRight size={16} aria-hidden="true" className={cn("shrink-0 text-ink-muted transition-transform motion-reduce:transition-none", open && "rotate-90")} />
            <span className="min-w-0 break-words text-[14px] font-semibold text-ink">{subPage.name}</span>
            {!open && atView > 0 && (
              <span className="shrink-0 rounded-full bg-status-warning-bg px-2 py-0.5 text-[11.5px] font-semibold text-status-warning-text">
                {atView} {t("superAdmin.modules.atView", "at View")}
              </span>
            )}
          </button>
        ) : (
          <span className="min-w-0 flex-1 basis-40 break-words py-1 pl-6 text-[14px] font-semibold text-ink">{subPage.name}</span>
        )}
        <LevelPicker
          value={subPageLocked ? "view" : levelOf(subPage.key)}
          onChange={(next) => onChange(subPage.key, next)}
          label={`${subPage.name} ${t("superAdmin.modules.levelSuffix", "level")}`}
          disabled={disabled}
          locked={subPageLocked}
          lockedHint={`${t("superAdmin.modules.moduleLocked", "The module is View, so this cannot be higher.")}`}
        />
      </div>
      {expandable && (
        // The panel stays in the page and its height animates from 0fr to 1fr, so opening or closing moves only the rows below it.
        // overflow-hidden here clips the height while it animates; the panel inside has its own height limit and scrolls.
        // Closed, it is inert: its buttons leave the tab order and the screen reader.
        <div
          className={cn(
            "grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none",
            open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
          )}
        >
          <div className="min-h-0 min-w-0 overflow-hidden">
            <OptionPanel
              id={panelId}
              open={open}
              label={`${subPage.name}: ${t("superAdmin.modules.groupTabsTitle", "Tabs")} / ${t("superAdmin.modules.groupButtonsTitle", "Buttons")}`}
              groups={[
                { title: t("superAdmin.modules.groupTabsTitle", "Tabs"), items: tabs },
                { title: t("superAdmin.modules.groupButtonsTitle", "Buttons"), items: actions },
              ]}
              renderRow={row}
            />
          </div>
        </div>
      )}
    </li>
  );
}
