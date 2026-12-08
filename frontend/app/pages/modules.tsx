"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Blocks, CheckCircle2, PowerOff, X } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Tag } from "@/app/components/agent-studio/controls";
import { Modal } from "@/app/components/modal";
import { BlueButton } from "@/app/components/ui/blue-button";
import { SettingsCard, SwitchRow } from "@/app/components/agent-studio/settings-ui";
import { TopBar } from "@/app/components/layout/top-bar";
import { MODULE_GROUP_ICONS, MODULE_ICONS } from "@/app/components/modules/module-icons";
import { LevelPicker } from "@/app/components/modules/level-picker";
import { SubPageGroup } from "@/app/components/modules/subpage-group";
import { PermissionActions } from "@/app/components/permission-actions";
import { effectiveLevel, getModules, groupBySubPage, pageKeyOf, saveModules, type AccessLevel, type TenantItem, type TenantModules } from "@/app/components/tenants/modules-api";
import { listTenants, type Tenant } from "@/app/components/tenants/tenant-api";
import { TenantSwitcher, tenantItems } from "@/app/components/tenants/tenant-switcher";
import { MODULE_GROUPS } from "@/app/mockup-data/modules";

/** The saved state of a tenant as a map of page key to on or off. */
const toMap = (modules: TenantModules): Record<string, boolean> => Object.fromEntries(modules.pages.map((p) => [p.key, p.enabled]));

/** The saved level of every module and item as a map of key to Edit or View. A module that is off counts as Edit. */
const levelsOf = (modules: TenantModules): Record<string, AccessLevel> => {
  const out: Record<string, AccessLevel> = {};
  for (const page of modules.pages) {
    out[page.key] = page.level;
    for (const item of page.items) out[item.key] = item.level;
  }
  return out;
};

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * Super Admin > Enable Modules. The Super Admin picks a real tenant and switches on the pages of the tenant app that it may use.
 * Switching on gives the tenant admin read and write on the page (Edit). The Super Admin can lower a module, and the sub-pages, tabs
 * and buttons under it, to View. The admin then gives what is left to the tenant's own users.
 *
 * A child can never be higher than its parent: under a View parent the choice is locked at View. The child keeps its own saved
 * choice, and gets it back when the parent goes back to Edit.
 *
 * Toggling only changes a draft in this browser. Nothing is written until Save changes is pressed. Save sends the changed pages and
 * levels in one request: all of it is applied or none of it, and one audit entry is written for each page or level that changed.
 * Reset to defaults also only changes the draft. The default is All Off, and Edit everywhere.
 */
export default function ModulesPage() {
  const t = useT();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [tenantsLoading, setTenantsLoading] = useState(true);
  const [tenantId, setTenantId] = useState("");
  /** What the server holds for the picked tenant. Null while it loads. */
  const [server, setServer] = useState<TenantModules | null>(null);
  /** What the screen shows: the saved state plus the Super Admin's unsaved toggles. */
  const [draft, setDraft] = useState<Record<string, boolean>>({});
  /** The draft level of every module and item, by key. */
  const [levelDraft, setLevelDraft] = useState<Record<string, AccessLevel>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);
  /** Problems loading the tenants or their modules. Shown at the top of the page. */
  const [error, setError] = useState<string | null>(null);
  /** The popup after a Save. Success closes itself after a few seconds. A failure stays until it is closed. */
  const [toast, setToast] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  /** The in-app question shown before something that loses access or unsaved work. Null when none is open. */
  /** The one sub-page that is open (Agents, Tools, ...), by key. Only one at a time keeps the page height steady. Null when all are closed. */
  const [openSubPage, setOpenSubPage] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; body: string; items?: string[]; confirmLabel: string; onConfirm: () => void } | null>(null);

  useEffect(() => {
    if (toast?.tone !== "success") return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let cancelled = false;
    listTenants()
      .then((list) => {
        if (cancelled) return;
        setTenants(list);
        if (list.length > 0) setLoading(true);
        setTenantId((current) => current || (list[0]?.id ?? ""));
      })
      .catch((e) => !cancelled && setError(messageOf(e, t("superAdmin.tenants.loadFailed", "Could not load tenants."))))
      .finally(() => !cancelled && setTenantsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [t]);

  useEffect(() => {
    if (!tenantId) return;
    let cancelled = false;
    getModules(tenantId)
      .then((modules) => {
        if (cancelled) return;
        setServer(modules);
        setDraft(toMap(modules));
        setLevelDraft(levelsOf(modules));
        setSavedOnce(false);
        setError(null);
      })
      .catch((e) => !cancelled && setError(messageOf(e, t("superAdmin.modules.loadFailed", "Could not load the modules."))))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [tenantId, t]);

  const saved = useMemo(() => (server ? toMap(server) : {}), [server]);
  const nameOf = useMemo(() => Object.fromEntries((server?.pages ?? []).map((p) => [p.key, p.name])), [server]);
  const savedLevels = useMemo(() => (server ? levelsOf(server) : {}), [server]);
  /** Every sub-page, tab and action by key, and the parent of each key (a module has none). */
  const itemByKey = useMemo(() => Object.fromEntries((server?.pages ?? []).flatMap((p) => p.items).map((i) => [i.key, i])) as Record<string, TenantItem>, [server]);
  const parentOf = useMemo(() => Object.fromEntries(Object.values(itemByKey).map((i) => [i.key, i.parent])) as Record<string, string>, [itemByKey]);
  const labelOf = (key: string) => itemByKey[key]?.name ?? nameOf[key] ?? key;
  /** Page keys whose draft differs from what is saved. */
  const changed = Object.keys(saved).filter((key) => (draft[key] ?? false) !== saved[key]);
  /**
   * Keys (modules and items) whose draft level differs from what is saved. A module that is off in the draft has no level to send.
   * An item under a module that is off is still sent: the caps stay while a module is off.
   */
  const changedLevels = Object.keys(savedLevels).filter((key) => {
    if (key in saved && !draft[key]) return false;
    return (levelDraft[key] ?? "edit") !== savedLevels[key];
  });
  const dirty = changed.length > 0 || changedLevels.length > 0;
  // The default is All Off, and Edit everywhere: a tenant has only the modules the Super Admin switches on, with no cap.
  const atDefaults = Object.keys(saved).every((key) => !draft[key]) && Object.values(levelDraft).every((level) => level === "edit");

  // Closing the tab with unsaved toggles asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const suspended = server?.tenant_status === "suspended";
  const noAdmin = !!server && !server.has_admin;
  const locked = !server || suspended || noAdmin || saving;
  const lockedHint = suspended
    ? t("superAdmin.tenants.lockedHint", "This tenant is switched off. Switch it on to change this.")
    : noAdmin
      ? t("superAdmin.modules.noAdminHint", "This tenant has no admin user yet.")
      : undefined;

  const switchTenant = (id: string) => {
    setServer(null);
    setDraft({});
    setLevelDraft({});
    setError(null);
    setToast(null);
    setOpenSubPage(null);
    setLoading(true);
    setTenantId(id);
  };

  const pickTenant = (id: string) => {
    if (id === tenantId) return;
    if (!dirty) return switchTenant(id);
    setConfirm({
      title: t("superAdmin.modules.discardTitle", "Discard unsaved changes?"),
      body: t("superAdmin.modules.discard", "You have unsaved changes. If you switch tenant, they are lost."),
      confirmLabel: t("superAdmin.modules.discardConfirm", "Discard and switch"),
      onConfirm: () => switchTenant(id),
    });
  };

  const change = (moduleId: string, enabled: boolean) => {
    if (locked) return;
    setDraft((previous) => ({ ...previous, [pageKeyOf(moduleId)]: enabled }));
  };

  /** The level that applies to a module or item in the draft: the lowest from its module down to it. */
  const effectiveOf = (key: string) => effectiveLevel(key, levelDraft, parentOf);

  /** Set a module or item to Edit or View. Lowering a parent drops pending raises to Edit under it: a child cannot be higher than its parent. */
  const setLevel = (key: string, next: AccessLevel) => {
    if (locked) return;
    setLevelDraft((previous) => {
      const out = { ...previous, [key]: next };
      if (next === "view") {
        for (const child of Object.keys(parentOf)) {
          let up: string | undefined = parentOf[child];
          while (up !== undefined && up !== key) up = parentOf[up];
          if (up === key && savedLevels[child] === "view") out[child] = "view";
        }
      }
      return out;
    });
  };

  const reset = () => {
    setDraft(Object.fromEntries(Object.keys(saved).map((key) => [key, false])));
    setLevelDraft(Object.fromEntries(Object.keys(savedLevels).map((key) => [key, "edit" as AccessLevel])));
  };

  const turningOff = changed.filter((key) => !draft[key]).map((key) => nameOf[key] ?? key);
  const lowered = changedLevels.filter((key) => (levelDraft[key] ?? "edit") === "view").map(labelOf);
  const raised = changedLevels.filter((key) => (levelDraft[key] ?? "edit") === "edit").map(labelOf);

  /** Save changes. Switching a page off or lowering to View takes access away, so that asks first. Everything else saves at once. */
  const requestSave = () => {
    if (!server || !dirty) return;
    if (turningOff.length === 0 && lowered.length === 0) return void save();
    const body = [
      turningOff.length > 0
        ? t(
            "superAdmin.modules.confirmOff",
            "Switching off removes the page from the tenant admin and from every user of this tenant. Switching it on again does not give users their access back."
          )
        : "",
      lowered.length > 0
        ? t("superAdmin.modules.confirmLower", "Lowering to View means the tenant admin and every user of this tenant can look at these but not change them.")
        : "",
    ]
      .filter(Boolean)
      .join(" ");
    setConfirm({
      title:
        turningOff.length > 0 && lowered.length > 0
          ? t("superAdmin.modules.confirmBothTitle", "Switch off and lower these?")
          : turningOff.length > 0
            ? t("superAdmin.modules.confirmOffTitle", "Switch off these modules?")
            : t("superAdmin.modules.confirmLowerTitle", "Lower these to View?"),
      body,
      items: [...turningOff, ...lowered],
      confirmLabel: turningOff.length > 0 ? t("superAdmin.modules.confirmOffAction", "Switch off and save") : t("superAdmin.modules.confirmLowerAction", "Lower and save"),
      onConfirm: () => void save(),
    });
  };

  const save = async () => {
    if (!server || !dirty) return;
    const switchedOn = changed.length - turningOff.length;
    const tenantName = tenants.find((x) => x.id === tenantId)?.name ?? "";
    setSaving(true);
    setError(null);
    setToast(null);
    try {
      const result = await saveModules(
        tenantId,
        Object.fromEntries(changed.map((key) => [key, draft[key] ?? false])),
        Object.fromEntries(changedLevels.map((key) => [key, levelDraft[key] ?? "edit"]))
      );
      setServer(result);
      setDraft(toMap(result));
      setLevelDraft(levelsOf(result));
      setSavedOnce(true);
      const parts = [
        switchedOn > 0 ? `${switchedOn} ${t("superAdmin.modules.switchedOn", "switched on")}` : "",
        turningOff.length > 0 ? `${turningOff.length} ${t("superAdmin.modules.switchedOff", "switched off")}` : "",
        lowered.length > 0 ? `${lowered.length} ${t("superAdmin.modules.loweredToView", "lowered to View")}` : "",
        raised.length > 0 ? `${raised.length} ${t("superAdmin.modules.raisedToEdit", "set to Edit")}` : "",
      ].filter(Boolean);
      setToast({
        tone: "success",
        text: `${t("superAdmin.modules.savedFor", "Module access saved for")} ${tenantName}. ${parts.join(", ")}.`,
      });
    } catch (e) {
      // The draft stays, so nothing the Super Admin chose is lost.
      setToast({ tone: "error", text: messageOf(e, t("superAdmin.modules.saveFailed", "Could not save the modules.")) });
    } finally {
      setSaving(false);
    }
  };

  const picker = <TenantSwitcher items={tenantItems(tenants, t("superAdmin.tenants.profile.notSet", "Not set"))} value={tenantId} onChange={pickTenant} loading={tenantsLoading} label={t("superAdmin.modules.chooseTenant", "Choose a tenant")} />;

  /**
   * The sub-pages of a module, one row each that opens and closes, with the sub-page's tabs and buttons inside. Under a parent that is
   * View the choice is locked at View: a child can never be higher than its parent. A tab or button whose sub-page is not in the list
   * (not expected) is shown in a plain list so it can still be set.
   */
  const renderItemGroups = (items: TenantItem[]) => {
    const { groups, orphans } = groupBySubPage(items);
    const levelOf = (key: string): AccessLevel => levelDraft[key] ?? "edit";
    return [
      ...groups.map(({ subPage, tabs, actions }) => (
        <SubPageGroup
          key={subPage.key}
          subPage={subPage}
          tabs={tabs}
          actions={actions}
          levelOf={levelOf}
          effectiveOf={effectiveOf}
          onChange={setLevel}
          disabled={locked}
          open={openSubPage === subPage.key}
          onToggle={() => setOpenSubPage((current) => (current === subPage.key ? null : subPage.key))}
        />
      )),
      ...(orphans.length > 0
        ? [
            <li key="orphans" className="rounded-xl border border-white bg-white/50 px-3.5 py-3">
              <ul className="divide-y divide-ink/10">
                {orphans.map((item) => (
                  <li key={item.key} className="flex items-center gap-3 py-2">
                    <span className="min-w-0 flex-1 text-[13.5px] font-medium text-ink">{item.name}</span>
                    <LevelPicker
                      value={effectiveOf(item.parent) === "view" ? "view" : levelOf(item.key)}
                      onChange={(next) => setLevel(item.key, next)}
                      label={`${item.name} ${t("superAdmin.modules.levelSuffix", "level")}`}
                      disabled={locked}
                      locked={effectiveOf(item.parent) === "view"}
                      lockedHint={`${labelOf(item.parent)} ${t("superAdmin.modules.lockedByParent", "is View, so this cannot be higher.")}`}
                    />
                  </li>
                ))}
              </ul>
            </li>,
          ]
        : []),
    ];
  };

  const isOn = (moduleId: string) => draft[pageKeyOf(moduleId)] ?? false;
  const known = (moduleId: string) => pageKeyOf(moduleId) in saved;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("superAdmin.modules.title", "Enable Modules")}
        subtitle={t("superAdmin.modules.subtitle", "Choose which modules the selected tenant can use.")}
        icon={<Blocks size={22} strokeWidth={2} />}
        center={picker}
        actions={<PermissionActions dirty={dirty} atDefaults={atDefaults} savedThisSession={savedOnce && !dirty} onReset={reset} onSave={requestSave} disabled={locked} />}
      />
      <section aria-label={t("superAdmin.modules.label", "Module access")} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2.5 pb-3 pt-3 sm:px-4 sm:pb-4 sm:pt-4">
        <div className="flex flex-col gap-3 sm:gap-4">
          {error && (
            <p role="alert" className="rounded-2xl border border-status-danger/30 bg-status-danger-bg px-4 py-3 text-[13px] text-status-danger-text">
              {error}
            </p>
          )}
          {(suspended || noAdmin) && (
            <div role="status" className="flex items-start gap-2.5 rounded-2xl border border-status-warning/30 bg-status-warning-bg/70 px-4 py-3 text-[13px] leading-snug text-ink">
              <PowerOff size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-status-warning-text" />
              <span>
                {suspended
                  ? t("superAdmin.modules.suspendedNotice", "This tenant is switched off. Its modules are locked. Switch it on in Manage Tenants to change them.")
                  : t("superAdmin.modules.noAdminNotice", "This tenant has no admin user yet, so no module can be given. Create its admin first.")}
              </span>
            </div>
          )}
          {server ? (
            MODULE_GROUPS.map((group) => {
              const enabled = group.modules.filter(({ id }) => isOn(id)).length;
              const total = group.modules.length;
              return (
                <SettingsCard
                  key={group.id}
                  icon={MODULE_GROUP_ICONS[group.id]}
                  title={t(`superAdmin.modules.groups.${group.id}.title`, group.title)}
                  hint={t(`superAdmin.modules.groups.${group.id}.hint`, group.hint)}
                  badge={
                    <Tag tone={enabled === total ? "success" : enabled === 0 ? "muted" : "brand"}>
                      {enabled} {t("superAdmin.modules.of", "of")} {total} {t("superAdmin.modules.enabled", "enabled")}
                    </Tag>
                  }
                >
                  {/* auto-fill tracks of 18.5rem at least: as many columns as fit the room that is really there (not the window width, which the
                      sidebar and margins eat), and a tile never gets narrower than its controls need. The track minimum is capped at 100% so one
                      column always fits a phone. */}
                  <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18.5rem),1fr))] gap-3 sm:gap-4">
                    {group.modules.map((module) => {
                      const pageKey = pageKeyOf(module.id);
                      const items = server.pages.find((p) => p.key === pageKey)?.items ?? [];
                      const showItems = isOn(module.id) && items.length > 0;
                      const name = t(`superAdmin.modules.names.${module.id}`, module.name);
                      return (
                        <SwitchRow
                          key={module.id}
                          tile
                          icon={MODULE_ICONS[module.id]}
                          name={name}
                          description={t(`superAdmin.modules.descriptions.${module.id}`, module.description)}
                          checked={isOn(module.id)}
                          onChange={(next) => change(module.id, next)}
                          disabled={locked || !known(module.id)}
                          lockedHint={lockedHint}
                          className={showItems ? "col-span-full" : undefined}
                          control={
                            isOn(module.id) && known(module.id) ? (
                              <LevelPicker
                                value={levelDraft[pageKey] ?? "edit"}
                                onChange={(next) => setLevel(pageKey, next)}
                                label={`${name} ${t("superAdmin.modules.levelSuffix", "level")}`}
                                disabled={locked}
                              />
                            ) : undefined
                          }
                          subColumns
                          subRows={showItems ? renderItemGroups(items) : undefined}
                        />
                      );
                    })}
                  </ul>
                </SettingsCard>
              );
            })
          ) : (
            <p className="py-12 text-center text-sm text-ink-muted">
              {tenantsLoading || loading
                ? t("superAdmin.modules.loading", "Loading...")
                : tenants.length === 0
                  ? t("superAdmin.modules.noTenant", "No tenant has signed up yet.")
                  : error
                    ? ""
                    : t("superAdmin.modules.pick", "Choose a tenant to manage its modules.")}
            </p>
          )}
        </div>
      </section>
      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        width="max-w-[480px]"
        title={confirm?.title ?? ""}
        footer={
          <>
            <BlueButton variant="outline" onClick={() => setConfirm(null)}>
              {t("common.cancel", "Cancel")}
            </BlueButton>
            <BlueButton
              variant="danger"
              onClick={() => {
                const action = confirm?.onConfirm;
                setConfirm(null);
                action?.();
              }}
            >
              {confirm?.confirmLabel}
            </BlueButton>
          </>
        }
      >
        <p className="text-[13.5px] leading-snug text-ink">{confirm?.body}</p>
        {confirm?.items && (
          <ul className="mt-3 flex flex-wrap gap-2">
            {confirm.items.map((name) => (
              <li key={name} className="rounded-full bg-status-danger-bg px-3 py-1 text-xs font-medium text-status-danger-text">
                {name}
              </li>
            ))}
          </ul>
        )}
      </Modal>
      {toast && (
        <div
          role={toast.tone === "error" ? "alert" : "status"}
          className={`fixed bottom-6 right-6 z-50 flex max-w-sm animate-dropdown-in items-start gap-3 rounded-2xl border px-4 py-3.5 text-[13.5px] leading-snug shadow-glass-lg motion-reduce:animate-none ${
            toast.tone === "error" ? "border-status-danger/30 bg-status-danger-bg text-status-danger-text" : "border-status-success/30 bg-white text-ink"
          }`}
        >
          {toast.tone === "error" ? (
            <AlertTriangle size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
          ) : (
            <CheckCircle2 size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-status-success-text" />
          )}
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{toast.tone === "error" ? t("superAdmin.modules.notSaved", "Not saved") : t("superAdmin.modules.savedTitle", "Saved")}</span>
            <span className="block">{toast.text}</span>
          </span>
          <button type="button" onClick={() => setToast(null)} aria-label={t("common.dismiss", "Dismiss")} className="shrink-0 rounded-full p-1 opacity-70 transition-opacity hover:opacity-100">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
