"use client";

import { Database } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { LimitControl, ToggleSwitch } from "@/app/components/agent-studio/controls";
import type { KbDraft, TenantKb } from "@/app/components/agent-studio/kb-api";
import { SettingsCard } from "@/app/components/agent-studio/settings-ui";

/**
 * The Knowledge Base card of Agent Config, fed by the database (sa_kb_details) instead of sample data.
 *
 * The switch is the tenant's access to the Knowledge Base. The two limits apply to new uploads and stay editable only while the
 * switch is on. Their range, default and preset chips come from the server. Every change is a draft: nothing is written until
 * Save changes.
 */
export function KbCard({
  kb,
  draft,
  onChange,
  locked,
  loading,
  error,
}: {
  /** What the server holds for this tenant. Null while it loads. */
  kb: TenantKb | null;
  draft: KbDraft;
  onChange: (patch: Partial<KbDraft>) => void;
  /** Suspended tenant, saving, or still loading. */
  locked: boolean;
  loading: boolean;
  error: string | null;
}) {
  const t = useT();
  const title = t("superAdmin.agentStudio.kb.title", "Knowledge Base uploads");
  const lockedHint = t("superAdmin.tenants.lockedHint", "This tenant is switched off. Switch it on to change this.");

  return (
    <SettingsCard
      searchTarget="studio-kb-card"
      icon={Database}
      title={title}
      hint={t(
        "superAdmin.agentStudio.kb.hint",
        "Allow this admin to upload and manage Knowledge Base files, and set how much they can upload. Limits apply to new uploads."
      )}
      badge={
        <span className="flex shrink-0 items-center gap-3">
          <span className="hidden text-[12px] font-medium text-ink-muted xs:block">
            {draft.enabled ? t("superAdmin.agentStudio.state.on", "Enabled") : t("superAdmin.agentStudio.state.off", "Disabled")}
          </span>
          <ToggleSwitch
            checked={draft.enabled}
            onChange={(next) => onChange({ enabled: next })}
            label={title}
            disabled={locked || !kb}
            title={kb?.tenant_status === "suspended" ? lockedHint : undefined}
          />
        </span>
      }
    >
      {error && (
        <p role="alert" className="rounded-2xl border border-status-danger/30 bg-status-danger-bg px-4 py-3 text-[13px] text-status-danger-text">
          {error}
        </p>
      )}
      {!kb && !error && (
        <p className="py-6 text-center text-sm text-ink-muted">{loading ? t("superAdmin.modules.loading", "Loading...") : ""}</p>
      )}
      {kb && (
        <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
          <LimitControl
            label={t("superAdmin.agentStudio.kb.fileSize", "Maximum file size")}
            hint={`${t("superAdmin.agentStudio.kb.fileSizeHint", "Largest single file.")} ${t("superAdmin.agentStudio.kb.platformMax", "Platform maximum:")} ${kb.limits.file_mb.max} MB.`}
            unit="MB"
            value={draft.fileMb}
            min={kb.limits.file_mb.min}
            max={kb.limits.file_mb.max}
            presets={kb.limits.file_mb.presets}
            onChange={(next) => onChange({ fileMb: next })}
            disabled={locked || !draft.enabled}
          />
          <LimitControl
            label={t("superAdmin.agentStudio.kb.fileCount", "Maximum number of files")}
            hint={`${t("superAdmin.agentStudio.kb.fileCountHint", "Most files kept in the Knowledge Base.")} ${t("superAdmin.agentStudio.kb.platformMax", "Platform maximum:")} ${kb.limits.files.max}.`}
            unit={t("superAdmin.agentStudio.kb.filesUnit", "files")}
            value={draft.files}
            min={kb.limits.files.min}
            max={kb.limits.files.max}
            presets={kb.limits.files.presets}
            onChange={(next) => onChange({ files: next })}
            disabled={locked || !draft.enabled}
          />
        </div>
      )}
    </SettingsCard>
  );
}
