"use client";

import type { MouseEvent, ReactNode } from "react";
import {
  ArrowLeft,
  AudioLines,
  BookOpen,
  Bot,
  ChartNoAxesCombined,
  ChevronRight,
  ClipboardCheck,
  CloudUpload,
  FlaskConical,
  History,
  LayoutPanelTop,
  MousePointerClick,
  PanelTop,
  Pencil,
  PhoneForwarded,
  Play,
  Plus,
  Hammer,
  Settings,
  SlidersHorizontal,
  Trash2,
  X,
  UserPlus,
  Volume2,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { ToggleSwitch } from "@/app/components/agent-studio/controls";
import { LevelPicker } from "@/app/components/modules/level-picker";
import type { AccessLevel, TenantItem } from "@/app/components/tenants/modules-api";

/** The cards of a grid rise one after another: `index` sets the delay. */
const riseStyle = (index = 0) => ({ animationDelay: `${60 + index * 70}ms` });
const RISE = "animate-card-rise motion-reduce:animate-none";

/** True when a click came from a control inside the card (arrow, switch, Edit or View, a list under it), which does its own job. */
const fromControl = (e: MouseEvent) => !!(e.target as HTMLElement).closest("button, a, input, [role=radiogroup], [data-no-toggle]");

/** On a phone a card is a grid: icon tile, text and arrow in one row, and the controls full width under them. */
const TILE_PHONE = "max-sm:col-start-1 max-sm:row-start-1 max-sm:flex max-sm:h-11 max-sm:w-11 max-sm:items-center max-sm:justify-center max-sm:rounded-xl";
const CHEVRON_PHONE = "max-sm:col-start-3 max-sm:row-start-1 max-sm:-m-2 max-sm:p-2";
/** The row of Edit and View under a card on a phone: full width, the two pills the same size. */
const PHONE_LEVEL_ROW =
  "max-sm:col-span-3 max-sm:row-start-2 max-sm:border-t max-sm:border-ink/10 max-sm:pt-3 max-sm:[&>[role=radiogroup]]:flex max-sm:[&>[role=radiogroup]]:flex-1 max-sm:[&>[role=radiogroup]]:gap-3 max-sm:[&_[role=radio]]:min-h-[42px] max-sm:[&_[role=radio]]:flex-1 max-sm:[&_[role=radio]]:text-[13.5px]";
const CONTROLS_PHONE = "max-sm:col-span-3 max-sm:row-start-2 max-sm:mt-3 max-sm:h-auto max-sm:min-h-[44px] max-sm:border-t max-sm:border-ink/10 max-sm:pt-3";

const CARD_ON = "border-white bg-[linear-gradient(135deg,#FFFFFF_0%,#FFFFFF_55%,#E4F6EB_100%)] shadow-[0_6px_18px_rgba(41,123,85,0.09)]";
const CARD_OFF = "border-white/80 bg-[linear-gradient(135deg,#FBFCFB_0%,#F3F6F4_100%)] shadow-[0_3px_10px_rgba(19,43,32,0.04)]";

/**
 * One module of the tenant app as a card: icon and an open arrow on top, name and description, then its Edit or View on the left
 * and its switch on the right. An enabled card has a green tint in the corner. A disabled card is grey and has no Edit or View.
 *
 * The arrow (given as `onOpen`) opens the module: the Build card turns into the module's own card with its sub-pages inside.
 * A module with no sub-pages gets no `onOpen` and no arrow. While a module with sub-pages is off, its arrow is faded.
 */
export function ModuleCard({
  icon: Icon,
  name,
  description,
  checked,
  onChange,
  disabled,
  lockedHint,
  level,
  onOpen,
  index,
}: {
  icon: LucideIcon;
  name: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  /** Shown as the tooltip while the switch is locked. */
  lockedHint?: string;
  /** The Edit or View control. Drawn only while the module is on. */
  level?: ReactNode;
  onOpen?: () => void;
  /** Place of the card in its grid, for the staggered entrance. */
  index?: number;
}) {
  const t = useT();
  const canOpen = checked && !!onOpen;

  return (
    <li
      style={riseStyle(index)}
      // The whole card opens the module. The arrow stays as the keyboard control. The switch and Edit or View do their own job.
      onClick={(e) => canOpen && !fromControl(e) && onOpen?.()}
      className={cn(
        "relative flex flex-col overflow-hidden rounded-2xl border p-4 transition-[background,box-shadow] duration-200 motion-reduce:transition-none",
        "max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)_auto] max-sm:items-center max-sm:gap-x-3 max-sm:p-3.5",
        RISE,
        checked ? CARD_ON : CARD_OFF,
        canOpen && "cursor-pointer hover:shadow-[0_10px_26px_rgba(41,123,85,0.17)]"
      )}
    >
      <div className="flex items-start justify-between max-sm:contents">
        <span className={cn(TILE_PHONE, checked ? "max-sm:bg-[#DDF5E6]" : "max-sm:bg-ink/5")}>
          <Icon size={28} strokeWidth={1.75} aria-hidden="true" className={cn("transition-colors", checked ? "text-accent-violet-600" : "text-ink-muted/70")} />
        </span>
        {onOpen &&
          (checked ? (
            <button
              type="button"
              aria-label={`${t("superAdmin.modules.open", "Open")} ${name}`}
              onClick={onOpen}
              className="-m-1 rounded-lg p-1 text-ink transition-colors hover:bg-ink/5 max-sm:hidden"
            >
              <ChevronRight size={26} aria-hidden="true" />
            </button>
          ) : (
            <ChevronRight size={26} aria-hidden="true" className="text-ink-muted/40 max-sm:hidden" />
          ))}
      </div>

      <div className={cn("mt-3 min-w-0 flex-1 transition-opacity max-sm:col-start-2 max-sm:row-start-1 max-sm:mt-0", !checked && "opacity-70")}>
        <p className="text-[16px] font-bold tracking-[-0.01em] text-ink">{name}</p>
        <p className="mt-1 max-w-[220px] text-[13.5px] leading-snug text-ink-muted max-sm:max-w-none max-sm:text-[13px]">{description}</p>
      </div>

      {/* The text above takes the spare height, so this row sits at the bottom of every card and lines up across a row of cards. */}
      {/* Phone: the switch sits at the top right, beside the name. Edit, View and the open arrow share a full-width row under a divider. */}
      <div className="mt-4 flex h-9 shrink-0 items-center justify-between gap-3 max-sm:contents">
        <div className={cn("min-w-0", PHONE_LEVEL_ROW, "max-sm:flex max-sm:items-center max-sm:gap-3 max-sm:empty:hidden")}>
          {checked ? level : null}
          {canOpen && (
            <button
              type="button"
              aria-label={`${t("superAdmin.modules.open", "Open")} ${name}`}
              onClick={onOpen}
              className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full border border-ink/15 bg-white text-ink shadow-[0_1px_3px_rgba(19,43,32,0.08)] transition-colors hover:bg-ink/5 sm:hidden"
            >
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="max-sm:col-start-3 max-sm:row-start-1">
          <ToggleSwitch checked={checked} onChange={onChange} label={name} disabled={disabled} title={disabled ? lockedHint : undefined} />
        </div>
      </div>
    </li>
  );
}

/**
 * A module of a group that has only that one module (Overview > Dashboard) as a single line: icon tile, name and description, then its
 * Edit or View, the word Enabled or Disabled, and the switch. It stands alone, with no group header around it.
 */
export function ModuleRowCard({
  icon: Icon,
  name,
  description,
  checked,
  onChange,
  disabled,
  lockedHint,
  level,
}: {
  icon: LucideIcon;
  name: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  /** Shown as the tooltip while the switch is locked. */
  lockedHint?: string;
  /** The Edit or View control. Drawn only while the module is on. */
  level?: ReactNode;
}) {
  return (
    <div
      style={riseStyle(0)}
      className={cn(
        "flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border px-5 py-3.5 transition-[background,box-shadow] duration-200 motion-reduce:transition-none max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)_auto] max-sm:gap-x-3 max-sm:gap-y-3 max-sm:p-3.5",
        RISE,
        checked ? CARD_ON : CARD_OFF
      )}
    >
      <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-xl transition-colors max-sm:col-start-1 max-sm:row-start-1", checked ? "bg-[#DDF5E6] text-accent-violet-600" : "bg-ink/5 text-ink-muted/70")}>
        <Icon size={28} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <div className={cn("min-w-[180px] flex-1 transition-opacity max-sm:col-start-2 max-sm:row-start-1 max-sm:min-w-0", !checked && "opacity-70")}>
        <p className="text-[16px] font-bold tracking-[-0.01em] text-ink">{name}</p>
        <p className="mt-0.5 text-[13.5px] leading-snug text-ink-muted">{description}</p>
      </div>
      {/* Phone: the switch sits at the top right, beside the name, with no state word. Edit and View share a full-width row under a divider. */}
      <div className="flex items-center gap-5 max-sm:contents">
        {checked && level && (
          <div className={cn(PHONE_LEVEL_ROW, "max-sm:flex")}>
            {level}
          </div>
        )}
        <div className="flex items-center gap-5 max-sm:col-start-3 max-sm:row-start-1">
          <ToggleSwitch checked={checked} onChange={onChange} label={name} disabled={disabled} title={disabled ? lockedHint : undefined} />
        </div>
      </div>
    </div>
  );
}

/** An icon for a sub-page, picked from its name. The names come from the server, so anything unknown gets a plain page icon. */
export function subPageIconFor(name: string): LucideIcon {
  const n = name.toLowerCase();
  if (n.includes("agent")) return Bot;
  if (n.includes("tool")) return Wrench;
  if (n.includes("knowledge")) return BookOpen;
  if (n.includes("test") || n.includes("regression")) return FlaskConical;
  return LayoutPanelTop;
}

/** The same icon as `subPageIconFor`, drawn in a card. */
function SubPageIcon({ name, className }: { name: string; className?: string }) {
  const props = { size: 28, strokeWidth: 1.75, "aria-hidden": true, className } as const;
  const n = name.toLowerCase();
  if (n.includes("agent")) return <Bot {...props} />;
  if (n.includes("tool")) return <Wrench {...props} />;
  if (n.includes("knowledge")) return <BookOpen {...props} />;
  if (n.includes("test") || n.includes("regression")) return <FlaskConical {...props} />;
  return <LayoutPanelTop {...props} />;
}

/**
 * One sub-page of the open module (for Agent Studio: Agents, Tools, Knowledge Base, Regression Tests) as a card with the same design
 * as a module card. It has its own Edit or View, and no switch: a sub-page is on when its module is on. The whole card, or its arrow,
 * opens the sub-page (`onOpen`): the outer card turns into the sub-page's own card with its tabs and buttons inside. A sub-page with
 * no tab or button has nothing to open and no arrow.
 *
 * A child can never be higher than its parent: under a View module the sub-page is locked at View.
 */
export function SubPageCard({
  subPage,
  tabs,
  actions,
  levelOf,
  effectiveOf,
  onChange,
  onOpen,
  disabled,
  index,
}: {
  subPage: TenantItem;
  tabs: TenantItem[];
  actions: TenantItem[];
  /** The draft level of a key: its own choice, ignoring its parents. */
  levelOf: (key: string) => AccessLevel;
  /** The level that applies to a key in the draft: the lowest from its module down to it. */
  effectiveOf: (key: string) => AccessLevel;
  onChange: (key: string, next: AccessLevel) => void;
  onOpen: () => void;
  /** The whole screen is locked (tenant switched off, saving). */
  disabled?: boolean;
  /** Place of the card in its grid, for the staggered entrance. */
  index?: number;
}) {
  const t = useT();
  const children = [...tabs, ...actions];
  const expandable = children.length > 0;
  const atView = children.filter((child) => effectiveOf(child.key) === "view").length;
  const subPageLocked = effectiveOf(subPage.parent) === "view";

  const summary = [
    tabs.length > 0 ? `${tabs.length} ${t("superAdmin.modules.groupTabsTitle", "Tabs").toLowerCase()}` : "",
    actions.length > 0 ? `${actions.length} ${t("superAdmin.modules.groupButtonsTitle", "Buttons").toLowerCase()}` : "",
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <li
      style={riseStyle(index)}
      // The whole card opens the sub-page. The arrow stays as the keyboard control. Edit or View does its own job.
      onClick={(e) => expandable && !fromControl(e) && onOpen()}
      className={cn(
        "relative flex flex-col overflow-hidden rounded-2xl border p-4",
        "max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)_auto] max-sm:items-center max-sm:gap-x-3 max-sm:p-3.5",
        RISE,
        CARD_ON,
        expandable && "cursor-pointer transition-shadow duration-200 hover:shadow-[0_10px_26px_rgba(41,123,85,0.17)]"
      )}
    >
      <div className="flex items-start justify-between max-sm:contents">
        <span className={cn(TILE_PHONE, "max-sm:bg-[#DDF5E6]")}>
          <SubPageIcon name={subPage.name} className="text-accent-violet-600" />
        </span>
        {expandable && (
          <button
            type="button"
            aria-label={`${t("superAdmin.modules.open", "Open")} ${subPage.name}`}
            onClick={onOpen}
            className={cn("-m-1 rounded-lg p-1 text-ink transition-colors hover:bg-ink/5", CHEVRON_PHONE)}
          >
            <ChevronRight size={26} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="mt-3 min-w-0 flex-1 max-sm:col-start-2 max-sm:row-start-1 max-sm:mt-0">
        <p className="text-[16px] font-bold tracking-[-0.01em] text-ink">{subPage.name}</p>
        <p className="mt-1 text-[13.5px] leading-snug text-ink-muted max-sm:text-[13px]">
          {summary || t("superAdmin.modules.noTabs", "No tabs or buttons.")}
          {atView > 0 && (
            <span className="ml-2 rounded-full bg-status-warning-bg px-2 py-0.5 text-[11.5px] font-semibold text-status-warning-text">
              {atView} {t("superAdmin.modules.atView", "at View")}
            </span>
          )}
        </p>
      </div>

      <div className={cn("mt-4 flex h-9 shrink-0 items-center", CONTROLS_PHONE, "max-sm:[&>[role=radiogroup]]:flex max-sm:[&>[role=radiogroup]]:flex-1 max-sm:[&>[role=radiogroup]]:gap-3 max-sm:[&_[role=radio]]:min-h-[42px] max-sm:[&_[role=radio]]:flex-1 max-sm:[&_[role=radio]]:text-[13.5px]")}>
        <LevelPicker
          split
          value={subPageLocked ? "view" : levelOf(subPage.key)}
          onChange={(next) => onChange(subPage.key, next)}
          label={`${subPage.name} ${t("superAdmin.modules.levelSuffix", "level")}`}
          disabled={disabled}
          locked={subPageLocked}
          lockedHint={t("superAdmin.modules.moduleLocked", "The module is View, so this cannot be higher.")}
        />
      </div>
    </li>
  );
}

/**
 * One colour for each small card of a sub-page: the tint in the corner of the card, and the tile and icon colour. They go round in
 * order, so cards next to each other differ.
 */
const ITEM_TONES = [
  { tint: "#E4F6EB", tile: "bg-[#D3F0E0] text-[#176B40]" },
  { tint: "#E1F0FB", tile: "bg-[#CFE6F8] text-[#1D5F96]" },
  { tint: "#ECE6FB", tile: "bg-[#DFD5F7] text-[#5B3BB0]" },
  { tint: "#FCEFD4", tile: "bg-[#F9E2B2] text-[#9A6208]" },
  { tint: "#FBE5EA", tile: "bg-[#F7D2DB] text-[#B02A4A]" },
  { tint: "#DDF3F1", tile: "bg-[#C4EAE6] text-[#0E7C74]" },
  { tint: "#FDE8D9", tile: "bg-[#FAD6BC] text-[#B4501A]" },
  { tint: "#E4E8FB", tile: "bg-[#D2D9F7] text-[#3B4BB0]" },
] as const;

/**
 * The icon of a tab or button, picked from its name so the cards do not all look the same. The names come from the server, so a name
 * that matches nothing here gets a plain icon for its kind (a page for a tab, a pointer for a button). The more specific words come first.
 */
function ItemIcon({ name, kind, className }: { name: string; kind: TenantItem["kind"]; className?: string }) {
  const props = { size: 24, strokeWidth: 1.8, "aria-hidden": true, className } as const;
  const n = name.toLowerCase();
  const has = (...words: string[]) => words.some((word) => n.includes(word));
  if (has("advanced analytics", "analytics", "report", "insight")) return <ChartNoAxesCombined {...props} />;
  if (has("post-call", "post call", "analysis")) return <ClipboardCheck {...props} />;
  if (has("advanced")) return <SlidersHorizontal {...props} />;
  if (has("basic", "setting")) return <Settings {...props} />;
  if (has("background", "audio", "sound")) return <Volume2 {...props} />;
  if (has("voice", "model")) return <AudioLines {...props} />;
  if (has("transfer")) return <PhoneForwarded {...props} />;
  if (has("tool")) return <Wrench {...props} />;
  if (has("test")) return <FlaskConical {...props} />;
  if (has("build")) return <Hammer {...props} />;
  if (has("run", "start")) return <Play {...props} />;
  if (has("publish")) return <CloudUpload {...props} />;
  if (has("revert", "version", "history")) return <History {...props} />;
  if (has("new", "create", "add")) return has("agent") ? <UserPlus {...props} /> : <Plus {...props} />;
  if (has("edit", "rename")) return <Pencil {...props} />;
  if (has("delete", "remove")) return <Trash2 {...props} />;
  return kind === "tab" ? <PanelTop {...props} /> : <MousePointerClick {...props} />;
}

/**
 * One tab or button of the open sub-page as a card, with its own Edit or View. Icon, name and Edit or View sit in one line. It has no
 * arrow: there is nothing inside it.
 * Under a View sub-page (or a View module) it is locked at View: a child can never be higher than its parent.
 */
export function AccessItemCard({
  item,
  value,
  locked,
  lockedHint,
  onChange,
  disabled,
  index,
}: {
  item: TenantItem;
  /** The level to show: View while locked, otherwise the draft choice. */
  value: AccessLevel;
  locked: boolean;
  lockedHint: string;
  onChange: (next: AccessLevel) => void;
  disabled?: boolean;
  index?: number;
}) {
  const t = useT();
  const tone = ITEM_TONES[(index ?? 0) % ITEM_TONES.length];
  return (
    <li
      style={{ ...riseStyle(index), backgroundImage: `linear-gradient(135deg, #FFFFFF 0%, #FFFFFF 50%, ${tone.tint} 100%)` }}
      className={cn("relative flex items-center gap-3 overflow-hidden rounded-2xl border border-white px-3.5 py-3 shadow-[0_6px_18px_rgba(41,123,85,0.09)]", RISE)}
    >
      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", tone.tile)}>
        <ItemIcon name={item.name} kind={item.kind} />
      </span>
      <p className="min-w-0 flex-1 text-[14.5px] font-bold leading-tight tracking-[-0.01em] text-ink">{item.name}</p>
      <LevelPicker
        split
        compact
        value={value}
        onChange={onChange}
        label={`${item.name} ${t("superAdmin.modules.levelSuffix", "level")}`}
        disabled={disabled}
        locked={locked}
        lockedHint={lockedHint}
      />
    </li>
  );
}

/** How many columns a grid of cards gets from the xl breakpoint: a row of four for four cards, two for one or two, three otherwise. */
export const columnsFor = (count: number) => (count === 4 ? "xl:grid-cols-4" : count <= 2 ? "xl:grid-cols-2" : "xl:grid-cols-3");

/**
 * The outer card of one group of modules (Build, Engage and so on), or of the one module that is open. The header has a large icon
 * tile, the title and hint, and a badge on the right. With `onBack` it also has a back button, for the open module. The cards go inside.
 */
export function ModuleGroupCard({
  icon: Icon,
  title,
  hint,
  badge,
  control,
  onBack,
  onClose,
  children,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  badge?: ReactNode;
  /** Drawn after the badge, for example the switch of the open module. */
  control?: ReactNode;
  onBack?: () => void;
  /** A cross at the right end of the header that goes straight back to the main card, skipping the levels in between. */
  onClose?: () => void;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <section className="origin-top-left animate-panel-in rounded-2xl border border-white bg-white/70 p-3.5 shadow-[0_6px_18px_rgba(41,123,85,0.07)] motion-reduce:animate-none sm:p-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 sm:flex-nowrap sm:gap-5">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label={t("superAdmin.modules.back", "Back to modules")}
            title={t("superAdmin.modules.back", "Back to modules")}
            className="order-1 -mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/40 bg-gradient-accent text-white shadow-[0_6px_14px_rgba(41,123,85,0.3)] transition-[filter,transform] hover:brightness-110 active:scale-95 motion-reduce:transition-none"
          >
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
        )}
        <span className="glass-tile order-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl sm:h-16 sm:w-16 sm:rounded-[20px]">
          <Icon size={28} strokeWidth={1.9} aria-hidden="true" />
        </span>
        <div className="min-w-0 text-left max-sm:contents sm:order-3 sm:flex-1">
          <h3 className="text-[19px] font-bold leading-tight tracking-[-0.02em] text-ink max-sm:order-3 max-sm:min-w-0 max-sm:flex-1 sm:text-[24px]">{title}</h3>
          <p className="text-[13px] leading-snug text-ink-muted max-sm:order-5 max-sm:w-full sm:mt-1 sm:text-[14px]">{hint}</p>
        </div>
        {/* On a phone the cross stays beside the title and the badge and switch drop to a row of their own, so nothing is squeezed. */}
        <div className="order-6 flex w-full items-center justify-between gap-3 border-t border-ink/10 pt-3 empty:hidden sm:order-4 sm:w-auto sm:gap-5 sm:border-0 sm:pt-0">
          {badge}
          {control}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t("superAdmin.modules.closeToMain", "Close and go back to the main card")}
            title={t("superAdmin.modules.closeToMain", "Close and go back to the main card")}
            className="group order-4 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-status-danger sm:order-5 bg-transparent text-status-danger-text transition-colors hover:bg-status-danger hover:text-white active:scale-95 motion-reduce:transition-none"
          >
            <X size={20} strokeWidth={2.5} aria-hidden="true" className="transition-transform duration-300 ease-soft group-hover:rotate-90 motion-reduce:transition-none" />
          </button>
        )}
      </div>
      <div className="mt-4 sm:mt-5">{children}</div>
    </section>
  );
}
