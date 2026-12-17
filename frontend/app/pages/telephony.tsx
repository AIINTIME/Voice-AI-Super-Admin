"use client";

import { Phone } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { TopBar } from "@/app/components/layout/top-bar";
import { TelephonySettingsTab } from "@/app/components/settings/telephony-settings-tab";

/**
 * Platform Settings > Telephony. The phone carriers (Twilio, Vobiz, AVOXI, Telnyx) every tenant can use: credentials, the
 * on/off switch and Concurrent Calls per carrier. It used to be a tab of the AI Service Console. The server routes are the
 * same (/api/telephony/...), Super Admin only and audited.
 */
export default function TelephonyPage() {
  const t = useT();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("sidebar.nav.telephony", "Telephony")}
        subtitle={t("superAdmin.telephony.subtitle", "Phone carriers every tenant can use.")}
        icon={<Phone size={22} strokeWidth={2} />}
      />
      <section aria-label={t("sidebar.nav.telephony", "Telephony")} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-4">
        <TelephonySettingsTab />
      </section>
    </div>
  );
}
