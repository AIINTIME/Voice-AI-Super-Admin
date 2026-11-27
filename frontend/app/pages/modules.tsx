"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Blocks, CheckCircle2, PowerOff, X } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { FieldSelect, Tag } from "@/app/components/agent-studio/controls";
import { Modal } from "@/app/components/modal";
import { BlueButton } from "@/app/components/ui/blue-button";
import { SettingsCard, SwitchRow } from "@/app/components/agent-studio/settings-ui";
import { TopBar } from "@/app/components/layout/top-bar";
import { MODULE_GROUP_ICONS, MODULE_ICONS } from "@/app/components/modules/module-icons";
import { PermissionActions } from "@/app/components/permission-actions";
import { getModules, pageKeyOf, saveModules, type TenantModules } from "@/app/components/tenants/modules-api";
import { TENANT_DB_STATUS_LABEL, listTenants, type Tenant } from "@/app/components/tenants/tenant-api";
import { MODULE_GROUPS } from "@/app/mockup-data/modules";

/** The saved state of a tenant as a map of page key to on or off. */
const toMap = (modules: TenantModules): Record<string, boolean> => Object.fromEntries(modules.pages.map((p) => [p.key, p.enabled]));

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * Super Admin > Enable Modules. The Super Admin picks a real tenant and switches on the pages of the tenant app that it may use.
 * Switching on gives the tenant admin read and write on the page. The admin then gives it to the tenant's own users.
 *
 * Toggling only changes a draft in this browser. Nothing is written until Save changes is pressed. Save sends the changed pages
 * in one request: all of it is applied or none of it, and one audit entry is written for each page that changed.
 * Reset to defaults also only changes the draft. The default is All Off.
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
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);
  /** Problems loading the tenants or their modules. Shown at the top of the page. */
  const [error, setError] = useState<string | null>(null);
  /** The popup after a Save. Success closes itself after a few seconds. A failure stays until it is closed. */
  const [toast, setToast] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  /** The in-app question shown before something that loses access or unsaved work. Null when none is open. */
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
  /** Page keys whose draft differs from what is saved. */
  const changed = Object.keys(saved).filter((key) => (draft[key] ?? false) !== saved[key]);
  const dirty = changed.length > 0;
  // The default is All Off: a tenant has only the modules the Super Admin switches on.
  const atDefaults = Object.keys(saved).every((key) => !draft[key]);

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
    setError(null);
    setToast(null);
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

  const reset = () => setDraft(Object.fromEntries(Object.keys(saved).map((key) => [key, false])));

  const turningOff = changed.filter((key) => !draft[key]).map((key) => nameOf[key] ?? key);

  /** Save changes. Switching a page off removes access, so that asks first. Everything else saves at once. */
  const requestSave = () => {
    if (!server || !dirty) return;
    if (turningOff.length === 0) return void save();
    setConfirm({
      title: t("superAdmin.modules.confirmOffTitle", "Switch off these modules?"),
      body: t(
        "superAdmin.modules.confirmOff",
        "Switching off removes the page from the tenant admin and from every user of this tenant. Switching it on again does not give users their access back."
      ),
      items: turningOff,
      confirmLabel: t("superAdmin.modules.confirmOffAction", "Switch off and save"),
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
      const result = await saveModules(tenantId, Object.fromEntries(changed.map((key) => [key, draft[key] ?? false])));
      setServer(result);
      setDraft(toMap(result));
      setSavedOnce(true);
      const parts = [
        switchedOn > 0 ? `${switchedOn} ${t("superAdmin.modules.switchedOn", "switched on")}` : "",
        turningOff.length > 0 ? `${turningOff.length} ${t("superAdmin.modules.switchedOff", "switched off")}` : "",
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

  const picker = (
    <FieldSelect
      label={t("superAdmin.modules.chooseTenant", "Choose a tenant")}
      value={tenantId}
      onChange={pickTenant}
      options={
        tenants.length === 0
          ? [{ value: "", label: tenantsLoading ? t("superAdmin.modules.loadingTenants", "Loading tenants...") : t("superAdmin.modules.noTenants", "No tenants yet") }]
          : tenants.map((x) => ({ value: x.id, label: `${x.name} (${TENANT_DB_STATUS_LABEL[x.status]})` }))
      }
      className="w-full [&_select]:h-[52px] [&_select]:rounded-2xl [&_select]:text-[14px]"
    />
  );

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
      <section aria-label={t("superAdmin.modules.label", "Module access")} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-4">
        <div className="flex flex-col gap-4">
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
                  <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {group.modules.map((module) => (
                      <SwitchRow
                        key={module.id}
                        tile
                        icon={MODULE_ICONS[module.id]}
                        name={t(`superAdmin.modules.names.${module.id}`, module.name)}
                        description={t(`superAdmin.modules.descriptions.${module.id}`, module.description)}
                        checked={isOn(module.id)}
                        onChange={(next) => change(module.id, next)}
                        disabled={locked || !known(module.id)}
                        lockedHint={lockedHint}
                      />
                    ))}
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
