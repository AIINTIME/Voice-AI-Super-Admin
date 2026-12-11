"use client";

import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Tag } from "@/app/components/agent-studio/controls";
import { BlueButton } from "@/app/components/ui/blue-button";
import { Drawer } from "@/app/components/ui/drawer";
import type { LlmModelRow, LlmProvider, ProviderSettingsApi } from "@/app/components/settings/llm-providers-api";
import { formatLimit } from "@/app/components/settings/llm-token-limit";

/** A read only side panel for one provider: its key, credit and models. Edit is inside it, so a change is a second, deliberate step. */
export function LlmViewDrawer({
  api,
  provider,
  onClose,
  onEdit,
}: {
  api: ProviderSettingsApi;
  provider: LlmProvider;
  onClose: () => void;
  onEdit: () => void;
}) {
  const t = useT();
  const [models, setModels] = useState<LlmModelRow[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .listModels(provider.id)
      .then((list) => !cancelled && setModels(list))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [api, provider.id]);

  const keyLabel = !provider.has_credential
    ? t("superAdmin.llms.keyNotSet", "No key")
    : provider.key_status === "valid"
      ? t("superAdmin.llms.keyValid", "Key valid")
      : provider.key_status === "rejected"
        ? t("superAdmin.llms.keyRejected", "Key rejected")
        : t("superAdmin.llms.keyUnchecked", "Key not checked");
  const keyTone = !provider.has_credential ? "warning" : provider.key_status === "valid" ? "success" : provider.key_status === "rejected" ? "danger" : "brand";
  const checked = provider.last_validated_at ? new Date(provider.last_validated_at).toLocaleString("en-IN") : t("superAdmin.llms.neverChecked", "Never");

  const facts: { label: string; value: React.ReactNode }[] = [
    { label: t("superAdmin.llms.col.provider", "Provider"), value: provider.display_name },
    { label: t("superAdmin.llms.col.enabled", "Enabled"), value: provider.is_active ? t("common.on", "On") : t("common.off", "Off") },
    { label: t("superAdmin.llms.col.key", "API key"), value: <Tag tone={keyTone}>{keyLabel}</Tag> },
    { label: t("superAdmin.llms.form.labelField", "Key label (optional)"), value: provider.credential_name || "-" },
    { label: t("superAdmin.llms.col.checked", "Last checked"), value: checked },
    {
      // One total for all the provider's models, shared by all tenants together.
      label: t("superAdmin.llms.form.limit", "Token limit"),
      value: provider.token_limit === null ? t("superAdmin.llms.view.noLimit", "Not set yet") : `${formatLimit(provider.token_limit)} ${t("superAdmin.llms.form.limitUnit", "tokens")}`,
    },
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
          ) : models === null ? (
            <p className="py-4 text-center text-sm max-sm:text-[15px] text-ink-muted">{t("superAdmin.llms.form.loading", "Loading models...")}</p>
          ) : models.length === 0 ? (
            <p className="text-sm max-sm:text-[15px] text-ink-muted">-</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {models.map((m) => (
                <li key={m.id} className="flex flex-col gap-1 rounded-2xl border border-white bg-white/60 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate font-mono text-[13px] max-sm:text-[14.5px] font-semibold text-ink">{m.model_code}</span>
                    <Tag tone={m.is_active ? "success" : "muted"}>{m.is_active ? t("common.on", "On") : t("common.off", "Off")}</Tag>
                  </div>
                  {m.display_name && m.display_name !== m.model_code && <span className="text-[12.5px] max-sm:text-[14px] text-ink">{m.display_name}</span>}
                  <span className="break-all font-mono text-[12px] max-sm:text-[13.5px] text-ink-muted">{m.api_base_url}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Drawer>
  );
}
