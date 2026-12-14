"use client";

import { useEffect, useState } from "react";
import { Building2, Cpu, Pencil, Settings } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Tag } from "@/app/components/agent-studio/controls";
import { BlueButton } from "@/app/components/ui/blue-button";
import { Drawer } from "@/app/components/ui/drawer";
import { FormCard } from "@/app/components/settings/form-card";
import { CodePill, DetailRow, StatTile, ViewCard } from "@/app/components/settings/view-parts";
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

  const limitText = provider.token_limit === null ? t("superAdmin.llms.view.noLimit", "Not set yet") : `${formatLimit(provider.token_limit)} ${t("superAdmin.llms.form.limitUnit", "tokens")}`;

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
            <Tag tone={keyTone}>{keyLabel}</Tag>
          </StatTile>
          <div className="col-span-2 sm:col-span-1">
            <StatTile label={t("superAdmin.llms.form.limit", "Token limit")}>{limitText}</StatTile>
          </div>
        </div>

        <FormCard icon={<Building2 size={16} strokeWidth={2.2} />} title={t("superAdmin.llms.form.providerCard", "Provider details")}>
          <dl>
            <DetailRow label={t("superAdmin.llms.col.provider", "Provider")}>{provider.display_name}</DetailRow>
            <DetailRow label={t("superAdmin.llms.form.labelField", "Key label (optional)")}>{provider.credential_name || "-"}</DetailRow>
            <DetailRow label={t("superAdmin.llms.col.checked", "Last checked")}>{checked}</DetailRow>
          </dl>
        </FormCard>

        <section aria-label={t("superAdmin.llms.form.models", "Models")} className="flex flex-col gap-3">
          <div className="flex items-center gap-2 px-1">
            <h3 className="text-[13px] max-sm:text-[16px] font-bold text-ink">{t("superAdmin.llms.form.models", "Models")}</h3>
            {models !== null && <span className="rounded-full bg-[#dff4e8] px-2 py-0.5 text-[11.5px] max-sm:text-[13.5px] font-bold leading-none text-[#1B7A47]">{models.length}</span>}
          </div>
          {failed ? (
            <p role="alert" className="text-sm max-sm:text-[16px] text-status-danger-text">{t("superAdmin.llms.loadFailed", "Could not load the providers.")}</p>
          ) : models === null ? (
            <p className="py-4 text-center text-sm max-sm:text-[16px] text-ink-muted">{t("superAdmin.llms.form.loading", "Loading models...")}</p>
          ) : models.length === 0 ? (
            <p className="text-sm max-sm:text-[16px] text-ink-muted">-</p>
          ) : (
            <ul className="flex flex-col gap-3.5">
              {models.map((m, i) => (
                <ViewCard
                  key={m.id}
                  icon={<Cpu size={15} strokeWidth={2.2} />}
                  title={`${t("superAdmin.llms.form.modelN", "Model")} ${i + 1}`}
                  aside={<Tag tone={m.is_active ? "success" : "muted"}>{m.is_active ? t("common.on", "On") : t("common.off", "Off")}</Tag>}
                >
                  <CodePill>{m.model_code}</CodePill>
                  {m.display_name && m.display_name !== m.model_code && <span className="text-[13.5px] max-sm:text-[16px] font-semibold text-ink">{m.display_name}</span>}
                  <span className="break-all font-mono text-[12px] max-sm:text-[14px] text-ink-muted">{m.api_base_url}</span>
                </ViewCard>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Drawer>
  );
}
