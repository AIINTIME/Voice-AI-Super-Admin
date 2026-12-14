"use client";

import { useEffect, useState } from "react";
import { Building2, Layers, Pencil, Settings } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Tag } from "@/app/components/agent-studio/controls";
import { BlueButton } from "@/app/components/ui/blue-button";
import { Drawer } from "@/app/components/ui/drawer";
import { FormCard } from "@/app/components/settings/form-card";
import { CodePill, DetailRow, StatTile, ViewCard } from "@/app/components/settings/view-parts";
import type { ProviderBalance } from "@/app/components/settings/provider-balance";

/** The parts of a speech provider this panel reads. Speech to text and text to speech both fit it. */
interface ViewProvider extends ProviderBalance {
  id: string;
  display_name: string;
  is_active: boolean;
  has_credential: boolean;
  credential_name: string | null;
}
interface ViewVersion {
  id: string;
  display_name: string;
  version_code: string;
}
interface ViewModel {
  id: string;
  version_id: string;
  model_code: string;
  display_name: string;
  is_active: boolean;
  is_deprecated: boolean;
}

/**
 * A read only side panel for one speech to text or text to speech provider: its key, balance, versions and models. Edit is inside it,
 * so a change is a second, deliberate step. The same panel serves both tabs; each passes its own loaders.
 */
export function SpeechViewDrawer({
  provider,
  listVersions,
  listModels,
  onClose,
  onEdit,
}: {
  provider: ViewProvider;
  listVersions: (providerId: string) => Promise<ViewVersion[]>;
  listModels: (providerId: string) => Promise<ViewModel[]>;
  onClose: () => void;
  onEdit: () => void;
}) {
  const t = useT();
  const [data, setData] = useState<{ versions: ViewVersion[]; models: ViewModel[] } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listVersions(provider.id), listModels(provider.id)])
      .then(([versions, models]) => !cancelled && setData({ versions, models }))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [provider.id, listVersions, listModels]);

  const hasBalance = provider.balance_unit !== null && provider.balance_value !== null;
  const balance = hasBalance
    ? `${provider.balance_value} ${provider.balance_unit}${provider.amount_paid ? `, ${t("superAdmin.balance.paid", "paid")} ${provider.amount_paid} ${provider.amount_currency ?? ""}` : ""}`
    : "-";
  const saved = provider.balance_updated_at ? new Date(provider.balance_updated_at).toLocaleString("en-IN") : "-";

  return (
    <Drawer
      open
      glass
      icon={<Settings size={22} strokeWidth={2} aria-hidden="true" />}
      onClose={onClose}
      width="w-[640px] max-w-full"
      title={provider.display_name}
      subtitle={t("superAdmin.llms.view.hint", "Provider details and its models.")}
      footer={
        <>
          <BlueButton variant="outline" onClick={onClose}>
            {t("ui.drawer.close", "Close")}
          </BlueButton>
          <BlueButton onClick={onEdit}>
            <Pencil size={14} aria-hidden="true" />
            {t("superAdmin.llms.edit", "Edit")}
          </BlueButton>
        </>
      }
    >
      <div className="flex flex-col gap-4 px-6 py-5 max-sm:px-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <StatTile label={t("superAdmin.llms.col.enabled", "Enabled")}>
            <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${provider.is_active ? "bg-[#1E9E5A] shadow-[0_0_0_4px_rgba(30,158,90,0.18)]" : "bg-ink-muted/50"}`} />
            {provider.is_active ? t("common.on", "On") : t("common.off", "Off")}
          </StatTile>
          <StatTile label={t("superAdmin.llms.col.key", "API key")}>
            <Tag tone={provider.has_credential ? "success" : "warning"}>{provider.has_credential ? t("superAdmin.stt.key.saved", "Key saved") : t("superAdmin.stt.key.none", "No key")}</Tag>
          </StatTile>
          <div className="col-span-2 sm:col-span-1">
            <StatTile label={t("superAdmin.balance.title", "Account balance")}>{balance}</StatTile>
          </div>
        </div>

        <FormCard icon={<Building2 size={16} strokeWidth={2.2} />} title={t("superAdmin.llms.form.providerCard", "Provider details")}>
          <dl>
            <DetailRow label={t("superAdmin.llms.col.provider", "Provider")}>{provider.display_name}</DetailRow>
            <DetailRow label={t("superAdmin.llms.form.labelField", "Key label (optional)")}>{provider.credential_name || "-"}</DetailRow>
            <DetailRow label={t("superAdmin.balance.updated", "Balance saved")}>{saved}</DetailRow>
          </dl>
        </FormCard>

        <section aria-label={t("superAdmin.llms.form.models", "Models")} className="flex flex-col gap-3">
          <div className="flex items-center gap-2 px-1">
            <h3 className="text-[13px] max-sm:text-[16px] font-bold text-ink">{t("superAdmin.llms.form.models", "Models")}</h3>
            {data !== null && <span className="rounded-full bg-[#dff4e8] px-2 py-0.5 text-[11.5px] max-sm:text-[13.5px] font-bold leading-none text-[#1B7A47]">{data.models.length}</span>}
          </div>
          {failed ? (
            <p role="alert" className="text-sm max-sm:text-[16px] text-status-danger-text">{t("superAdmin.llms.loadFailed", "Could not load the providers.")}</p>
          ) : data === null ? (
            <p className="py-4 text-center text-sm max-sm:text-[16px] text-ink-muted">{t("superAdmin.llms.form.loading", "Loading models...")}</p>
          ) : data.versions.length === 0 ? (
            <p className="text-sm max-sm:text-[16px] text-ink-muted">-</p>
          ) : (
            <ul className="flex flex-col gap-3.5">
              {data.versions.map((v) => {
                const models = data.models.filter((m) => m.version_id === v.id);
                return (
                  <ViewCard
                    key={v.id}
                    icon={<Layers size={15} strokeWidth={2.2} />}
                    title={v.display_name}
                    // The code is shown beside the name only when it says something else.
                    aside={v.version_code.trim().toLowerCase() === v.display_name.trim().toLowerCase() ? undefined : <CodePill>{v.version_code}</CodePill>}
                  >
                    {models.length === 0 ? (
                      <span className="text-[13px] max-sm:text-[15px] text-ink-muted">-</span>
                    ) : (
                      <ul className="flex flex-col gap-1.5">
                        {models.map((m) => (
                          <li key={m.id} className="flex items-center justify-between gap-3 rounded-xl bg-[#f4faf7] px-3 py-2">
                            <span className="min-w-0 truncate font-mono text-[13px] max-sm:text-[15px] text-ink">{m.model_code}</span>
                            <Tag tone={m.is_deprecated ? "warning" : m.is_active ? "success" : "muted"}>
                              {m.is_deprecated ? t("superAdmin.stt.deprecated", "Deprecated") : m.is_active ? t("common.on", "On") : t("common.off", "Off")}
                            </Tag>
                          </li>
                        ))}
                      </ul>
                    )}
                  </ViewCard>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </Drawer>
  );
}
