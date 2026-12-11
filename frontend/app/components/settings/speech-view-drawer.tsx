"use client";

import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Tag } from "@/app/components/agent-studio/controls";
import { BlueButton } from "@/app/components/ui/blue-button";
import { Drawer } from "@/app/components/ui/drawer";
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

  const facts: { label: string; value: React.ReactNode }[] = [
    { label: t("superAdmin.llms.col.provider", "Provider"), value: provider.display_name },
    { label: t("superAdmin.llms.col.enabled", "Enabled"), value: provider.is_active ? t("common.on", "On") : t("common.off", "Off") },
    {
      label: t("superAdmin.llms.col.key", "API key"),
      value: <Tag tone={provider.has_credential ? "success" : "warning"}>{provider.has_credential ? t("superAdmin.stt.key.saved", "Key saved") : t("superAdmin.stt.key.none", "No key")}</Tag>,
    },
    { label: t("superAdmin.llms.form.labelField", "Key label (optional)"), value: provider.credential_name || "-" },
    { label: t("superAdmin.balance.title", "Account balance"), value: balance },
    { label: t("superAdmin.balance.updated", "Balance saved"), value: saved },
  ];

  return (
    <Drawer
      open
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
      <div className="flex flex-col gap-5 px-6 py-5">
        <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
          {facts.map((f) => (
            <div key={f.label} className="flex min-w-0 flex-col gap-1">
              <dt className="text-[12px] max-sm:text-[13.5px] font-medium text-ink-muted">{f.label}</dt>
              <dd className="min-w-0 break-words text-[13.5px] max-sm:text-[15px] font-medium text-ink">{f.value}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-col gap-3">
          <h3 className="text-[13px] max-sm:text-[14.5px] font-semibold text-ink">{t("superAdmin.llms.form.models", "Models")}</h3>
          {failed ? (
            <p role="alert" className="text-sm max-sm:text-[15px] text-status-danger-text">{t("superAdmin.llms.loadFailed", "Could not load the providers.")}</p>
          ) : data === null ? (
            <p className="py-4 text-center text-sm max-sm:text-[15px] text-ink-muted">{t("superAdmin.llms.form.loading", "Loading models...")}</p>
          ) : data.versions.length === 0 ? (
            <p className="text-sm max-sm:text-[15px] text-ink-muted">-</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {data.versions.map((v) => {
                const models = data.models.filter((m) => m.version_id === v.id);
                return (
                  <li key={v.id} className="flex flex-col gap-2 rounded-2xl border border-white bg-white/60 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate text-[13px] max-sm:text-[14.5px] font-semibold text-ink">{v.display_name}</span>
                      <span className="shrink-0 font-mono text-[12px] max-sm:text-[13.5px] text-ink-muted">{v.version_code}</span>
                    </div>
                    {models.length === 0 ? (
                      <span className="text-[12.5px] max-sm:text-[14px] text-ink-muted">-</span>
                    ) : (
                      <ul className="flex flex-col gap-1.5">
                        {models.map((m) => (
                          <li key={m.id} className="flex items-center justify-between gap-3">
                            <span className="min-w-0 truncate font-mono text-[12.5px] max-sm:text-[14px] text-ink">{m.model_code}</span>
                            <Tag tone={m.is_deprecated ? "warning" : m.is_active ? "success" : "muted"}>
                              {m.is_deprecated ? t("superAdmin.stt.deprecated", "Deprecated") : m.is_active ? t("common.on", "On") : t("common.off", "Off")}
                            </Tag>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </Drawer>
  );
}
