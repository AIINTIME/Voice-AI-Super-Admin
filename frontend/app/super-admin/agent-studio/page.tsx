import type { Metadata } from "next";
import { SuperAdminAgentStudio } from "@/super-admin/pages/super-admin-agent-studio";

export const metadata: Metadata = { title: "Agent Config | Super Admin" };

/** Super Admin Agent Studio: the admin list and their Agent Studio permissions. Frontend design only, no backend calls. */
export default function SuperAdminAgentStudioPage() {
  return <SuperAdminAgentStudio />;
}
