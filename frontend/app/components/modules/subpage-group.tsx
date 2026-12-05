"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { LevelPicker } from "@/app/components/modules/level-picker";
import type { AccessLevel, TenantItem } from "@/app/components/tenants/modules-api";

/**
 * One sub-page of a module (for Agent Studio: Agents, Tools, Knowledge Base, Regression Tests) as a row that opens and closes.
 *
 * The row has the sub-page's own Edit or View. Closed, it says how many of its tabs and buttons are at View ("2 at View"). Open, it
 * shows its Tabs and its Buttons, indented under a line. Only the groups the sub-page has are shown. The rows come from the server,
 * so a new tab or button needs no change here.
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
}) {
  const t = useT();
  // Closed by default: the Super Admin opens only the sub-page they came for.
  const [open, setOpen] = useState(false);
  const children = [...tabs, ...actions];
  const atView = children.filter((child) => effectiveOf(child.key) === "view").length;
  const subPageLocked = effectiveOf(subPage.parent) === "view";
  const panelId = `subpage-${subPage.key}`;
  // A sub-page with no tab or button of its own has nothing to open: the row is only its Edit or View.
  const expandable = children.length > 0;

  const row = (item: TenantItem) => {
    const lockedByParent = effectiveOf(item.parent) === "view";
    return (
      <li key={item.key} className="flex items-center gap-3 py-2">
        <span className="min-w-0 flex-1 text-[13.5px] font-medium text-ink">{item.name}</span>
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

  const group = (title: string, items: TenantItem[]) =>
    items.length > 0 && (
      <div>
        <p className="mb-0.5 text-[12px] font-bold uppercase tracking-wide text-ink-muted">{title}</p>
        <ul className="divide-y divide-ink/10">{items.map(row)}</ul>
      </div>
    );

  return (
    <li className="rounded-xl border border-white bg-white/50 px-3.5 py-2.5">
      <div className="flex items-center gap-3">
        {expandable ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((v) => !v)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-1 text-left"
          >
            <ChevronRight size={16} aria-hidden="true" className={cn("shrink-0 text-ink-muted transition-transform motion-reduce:transition-none", open && "rotate-90")} />
            <span className="min-w-0 truncate text-[14px] font-semibold text-ink">{subPage.name}</span>
            {!open && atView > 0 && (
              <span className="shrink-0 rounded-full bg-status-warning-bg px-2 py-0.5 text-[11.5px] font-semibold text-status-warning-text">
                {atView} {t("superAdmin.modules.atView", "at View")}
              </span>
            )}
          </button>
        ) : (
          <span className="min-w-0 flex-1 truncate py-1 pl-6 text-[14px] font-semibold text-ink">{subPage.name}</span>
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
      {open && expandable && (
        <div id={panelId} className="ml-2 mt-2 flex flex-col gap-3 border-l-2 border-ink/10 pl-4">
          {group(t("superAdmin.modules.groupTabsTitle", "Tabs"), tabs)}
          {group(t("superAdmin.modules.groupButtonsTitle", "Buttons"), actions)}
        </div>
      )}
    </li>
  );
}
