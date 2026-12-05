import { request, type TenantDbStatus } from "@/app/components/tenants/tenant-api";

/** Edit is the default everywhere. View means the tenant can look but not change. */
export type AccessLevel = "view" | "edit";

/** One sub-page, tab or action under a module. */
export interface TenantItem {
  /** For example "agent_studio.agents.tab.voice_models". */
  key: string;
  name: string;
  kind: "sub_page" | "tab" | "action";
  /** The module key (for a sub-page) or the sub-page key (for a tab or action). */
  parent: string;
  /** The level saved for this item itself. Edit means no cap. */
  level: AccessLevel;
  /** What the tenant really gets: the lowest level from the module down to this item. */
  effective: AccessLevel;
}

/** One page of the tenant app and whether this tenant has it. The key is the page key in the database, for example "agent_studio". */
export interface TenantPage {
  key: string;
  name: string;
  enabled: boolean;
  /** The module level. Only meaningful while the module is enabled. */
  level: AccessLevel;
  items: TenantItem[];
}

/** The pages of one tenant, as the Super Admin API returns them. */
export interface TenantModules {
  tenant_id: string;
  tenant_status: TenantDbStatus;
  /** False while the tenant has no admin user yet. Nothing can be granted until it has one. */
  has_admin: boolean;
  pages: TenantPage[];
}

/** The screen's module ids are written "agent-studio". The database page keys are written "agent_studio". */
export const pageKeyOf = (moduleId: string) => moduleId.replace(/-/g, "_");

export const getModules = (tenantId: string) => request<TenantModules>(`/tenants/${tenantId}/modules`);

/**
 * Saves the pages switched on (true) or off (false) and the levels, together: all of it is applied or none of it. Pages and keys not
 * named stay as they are. `levels` is by key: a module (page key), a sub-page, or a tab or action. Edit removes the cap on an item.
 */
export const saveModules = (tenantId: string, enabled: Record<string, boolean>, levels: Record<string, AccessLevel> = {}) =>
  request<TenantModules>(`/tenants/${tenantId}/modules`, { method: "PUT", body: JSON.stringify({ enabled, levels }) });

/** The level that applies to `key`: the lowest from its module down to it. `own` holds each module's and item's own level. */
export function effectiveLevel(key: string, own: Record<string, AccessLevel>, parentOf: Record<string, string>): AccessLevel {
  let level: AccessLevel = "edit";
  for (let k: string | undefined = key; k !== undefined; k = parentOf[k]) {
    if ((own[k] ?? "edit") === "view") level = "view";
  }
  return level;
}

/** One sub-page with the tabs and buttons that belong to it, for the collapsible rows on Enable Modules. */
export interface SubPageGroupData {
  subPage: TenantItem;
  tabs: TenantItem[];
  actions: TenantItem[];
}

/**
 * Groups the items of a module by sub-page, in the order the server sent them. A tab or button whose sub-page is not in the list
 * (not expected) comes back in `orphans`, so it can still be set. Nothing is hard-coded: a new row on the server shows up here.
 */
export function groupBySubPage(items: TenantItem[]): { groups: SubPageGroupData[]; orphans: TenantItem[] } {
  const groups: SubPageGroupData[] = items
    .filter((item) => item.kind === "sub_page")
    .map((subPage) => ({
      subPage,
      tabs: items.filter((item) => item.kind === "tab" && item.parent === subPage.key),
      actions: items.filter((item) => item.kind === "action" && item.parent === subPage.key),
    }));
  const known = new Set(groups.map((group) => group.subPage.key));
  return { groups, orphans: items.filter((item) => item.kind !== "sub_page" && !known.has(item.parent)) };
}
