"use client";

import { useState } from "react";
import { Cpu, Database, SlidersHorizontal, Wrench } from "lucide-react";
import { AdminSwitcher } from "@/app/components/admin-switcher";
import { TopBar } from "@/app/components/layout/top-bar";
import { PermissionActions } from "@/app/components/permission-actions";
import { PillTabs, type PillTab } from "@/app/components/pill-tabs";
import { usePermissionDraft } from "@/app/components/context/use-permission-draft";
import { useTenantLocked } from "@/app/components/context/use-tenant-locked";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { PLATFORM_DEFAULTS, SAMPLE_PERMISSIONS } from "@/app/mockup-data/agent-studio";
import { PermissionsPanel } from "@/app/components/agent-studio/permissions-panel";
import { AGENT_STUDIO_TABS_ID, samePermissions } from "@/app/components/agent-studio/permissions";
import type { AgentStudioPermissions, AgentStudioTab } from "@/app/components/agent-studio/types";

/**
 * Super Admin > Agent Config. For the admin picked in the top bar, the Super Admin decides what that admin may use in Agent
 * Studio, in three tabs: Models (which LLM models), Tools (Tools and Regression Tests on or off) and Knowledge Base (on or
 * off, and the upload limits). One Save changes and one Reset to defaults cover all three tabs.
 *
 * Frontend only. Edits live in the Super Admin provider (in memory, lost on reload). There is no API call anywhere in this feature.
 */
export default function AgentConfigPage() {
  const t = useT();
  const tenantOff = useTenantLocked();
  const draft = usePermissionDraft<AgentStudioPermissions>({
    scope: "agent-studio",
    initialFor: (adminId) => SAMPLE_PERMISSIONS[adminId] ?? PLATFORM_DEFAULTS,
    defaults: PLATFORM_DEFAULTS,
    same: samePermissions,
  });

  const [tab, setTab] = useState<AgentStudioTab>("models");
  const tabs: PillTab<AgentStudioTab>[] = [
    { key: "models", label: t("superAdmin.agentStudio.tabs.models", "Models"), icon: Cpu },
    { key: "tools", label: t("superAdmin.agentStudio.tabs.tools", "Tools"), icon: Wrench },
    { key: "knowledgeBase", label: t("superAdmin.agentStudio.tabs.knowledgeBase", "Knowledge Base"), icon: Database },
  ];

  const change = (patch: Partial<AgentStudioPermissions>) => draft.edit((prev) => ({ ...prev, ...patch }));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("superAdmin.agentStudio.title", "Agent Config")}
        subtitle={t("superAdmin.agentStudio.subtitle", "Control what each admin can use in Agent Studio.")}
        icon={<SlidersHorizontal size={22} strokeWidth={2} />}
        center={<AdminSwitcher />}
        actions={
          <PermissionActions
            dirty={draft.dirty}
            atDefaults={draft.atDefaults || tenantOff}
            savedThisSession={draft.savedThisSession}
            onReset={draft.reset}
            onSave={draft.save}
          />
        }
      />
      {draft.admin && (
        <>
          {/* pb-4: the cards scroll under this bar, so the gap below the tabs stays when they are scrolled. */}
          <div className="shrink-0 px-4 pb-4 pt-4">
            <PillTabs tabs={tabs} value={tab} onChange={setTab} label={t("superAdmin.agentStudio.tabs.label", "Agent Studio sections")} idPrefix={AGENT_STUDIO_TABS_ID} />
          </div>
          {/* key: a new admin starts the limit boxes from that admin's values, not from half-typed text. */}
          <PermissionsPanel key={draft.admin.id} tab={tab} permissions={draft.current} onChange={change} />
        </>
      )}
    </div>
  );
}
