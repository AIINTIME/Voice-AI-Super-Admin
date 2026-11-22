/**
 * Super Admin: the sample admins (one per client workspace) shared by every Super Admin permissions page.
 * Import as "@/super-admin/mockup-data/admins".
 *
 * Frontend design only. These are made-up examples (including the legal names, tax IDs and emails), nothing is read from a server. Replace with an API call when the
 * backend exists; the type lives in super-admin/agent-studio/types.ts.
 */
import type { AdminAccount } from "@/super-admin/components/agent-studio/types";

export const SAMPLE_ADMINS: AdminAccount[] = [
  {
    id: "adm-1", name: "Aarav Menon", email: "aarav@sample-retail.example", workspace: "Sample Retail Co", status: "active", agentCount: 12,
    legalName: "Sample Retail Co Pvt Ltd", taxId: "SAMPLE-GSTIN-0001", region: "india", billingEmail: "accounts@sample-retail.example", createdAt: "2026-08-14",
  },
  {
    id: "adm-2", name: "Priya Nair", email: "priya@sample-logistics.example", workspace: "Sample Logistics", status: "active", agentCount: 7,
    legalName: "Sample Logistics Ltd", taxId: "SAMPLE-GSTIN-0002", region: "india", billingEmail: "billing@sample-logistics.example", createdAt: "2026-09-02",
  },
  {
    id: "adm-3", name: "Rohan Das", email: "rohan@sample-clinics.example", workspace: "Sample Clinics", status: "trial", agentCount: 4,
    legalName: "Sample Clinics LLP", taxId: "SAMPLE-GSTIN-0003", region: "india", billingEmail: "finance@sample-clinics.example", createdAt: "2026-10-21",
  },
  {
    id: "adm-4", name: "Sara Khan", email: "sara@sample-capital.example", workspace: "Sample Capital", status: "active", agentCount: 9,
    legalName: "Sample Capital Services Ltd", taxId: "SAMPLE-LICENCE-0004", region: "uae", billingEmail: "ap@sample-capital.example", createdAt: "2026-07-30",
  },
  {
    id: "adm-5", name: "Imran Hossain", email: "imran@sample-telecom.example", workspace: "Sample Telecom", status: "suspended", agentCount: 0,
    legalName: "Sample Telecom Bangladesh Ltd", taxId: "SAMPLE-LICENCE-0005", region: "bangladesh", billingEmail: "billing@sample-telecom.example", createdAt: "2026-06-11",
  },
];
