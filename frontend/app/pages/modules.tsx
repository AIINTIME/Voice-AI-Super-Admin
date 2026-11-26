"use client";

import { Blocks } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Tag } from "@/app/components/agent-studio/controls";
import { SettingsCard, SwitchRow } from "@/app/components/agent-studio/settings-ui";
import { usePermissionDraft } from "@/app/components/context/use-permission-draft";
import { useTenantLocked } from "@/app/components/context/use-tenant-locked";
import { InactiveTenantNotice } from "@/app/components/inactive-tenant-notice";
import { AdminSwitcher } from "@/app/components/admin-switcher";
import { TopBar } from "@/app/components/layout/top-bar";
import { MODULE_GROUP_ICONS, MODULE_ICONS } from "@/app/components/modules/module-icons";
import type { ModuleSettings } from "@/app/components/modules/types";
import { PermissionActions } from "@/app/components/permission-actions";
import { ALL_MODULES, DEFAULT_MODULES, MODULE_GROUPS, SAMPLE_MODULES } from "@/app/mockup-data/modules";

function sameModules(a: ModuleSettings, b: ModuleSettings) {
  return ALL_MODULES.every(({ id }) => (a[id] ?? false) === (b[id] ?? false));
}

/**
 * Super Admin > Enable Modules. For the tenant picked in the top bar, the Super Admin switches on the modules of the tenant
 * app (the entries of its sidebar, Second Brain among them). One Save changes and one Reset to defaults cover the page.
 *
 * Frontend only. Edits live in the Super Admin provider (in memory, lost on reload). There is no API call anywhere in this feature.
 */
export default function ModulesPage() {
  const t = useT();
  // A tenant that is switched off shows every module off and locked. The choices already made are kept and come back.
  const locked = useTenantLocked();
  const draft = usePermissionDraft<ModuleSettings>({
    scope: "modules",
    initialFor: (adminId) => SAMPLE_MODULES[adminId] ?? DEFAULT_MODULES,
    defaults: DEFAULT_MODULES,
    same: sameModules,
  });
  const lockedHint = t("superAdmin.tenants.lockedHint", "This tenant is switched off. Switch it on to change this.");
  const isOn = (id: string) => !locked && (draft.current[id] ?? false);
  const change = (id: string, enabled: boolean) => {
    if (!locked && draft.admin) draft.edit((previous) => ({ ...previous, [id]: enabled }));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("superAdmin.modules.title", "Enable Modules")}
        subtitle={t("superAdmin.modules.subtitle", "Choose which modules the selected tenant can use.")}
        icon={<Blocks size={22} strokeWidth={2} />}
        center={<AdminSwitcher />}
        actions={<PermissionActions dirty={draft.dirty} atDefaults={draft.atDefaults} savedThisSession={draft.savedThisSession} onReset={draft.reset} onSave={draft.save} disabled={locked || !draft.admin} />}
      />
      <section aria-label={t("superAdmin.modules.label", "Module access")} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-4">
        <div className="flex flex-col gap-4">
          <InactiveTenantNotice />
          {draft.admin ? (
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
                        disabled={locked}
                        lockedHint={lockedHint}
                      />
                    ))}
                  </ul>
                </SettingsCard>
              );
            })
          ) : (
            <p className="py-12 text-center text-sm text-ink-muted">{t("superAdmin.modules.noTenant", "Create a tenant to manage its modules.")}</p>
          )}
        </div>
      </section>
    </div>
  );
}
