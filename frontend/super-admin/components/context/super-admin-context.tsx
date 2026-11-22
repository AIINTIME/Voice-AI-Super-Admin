"use client";

import { createContext, useCallback, useContext, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { AdminAccount, AdminStatus } from "@/super-admin/components/agent-studio/types";
import { SAMPLE_ADMINS } from "@/super-admin/mockup-data/admins";

/** What the Super Admin has done to one admin on one page. `saved` is what the server would hold; `draft` is an edit that
 *  is not saved yet. Typed per page by usePermissionDraft. */
export interface PermissionEntry {
  saved?: unknown;
  draft?: unknown;
  everSaved?: boolean;
}

interface SuperAdminContextValue {
  admins: AdminAccount[];
  /** The admin picked in the top bar. Every permissions page shows and edits this one. */
  selectedAdmin: AdminAccount | undefined;
  selectAdmin: (id: string) => void;
  setAdminStatus: (id: string, status: AdminStatus) => void;
  /** Adds a tenant and returns it. Never pass a password here: it is not kept. */
  addAdmin: (input: Omit<AdminAccount, "id">) => AdminAccount;
  /** Deletes a tenant and everything kept for it (permission choices). */
  removeAdmin: (id: string) => void;
  /** Key "<page>:<adminId>" -> that admin's saved and draft permissions on that page. */
  entries: Record<string, PermissionEntry>;
  setEntries: Dispatch<SetStateAction<Record<string, PermissionEntry>>>;
}

const SuperAdminContext = createContext<SuperAdminContextValue | null>(null);

/**
 * Shared state of the whole Super Admin dashboard: admin statuses, the selected admin (chosen in the top bar), and every
 * edit made on every page. Switching pages or admins preserves edits. Frontend only: state is lost on reload.
 * The admins are the sample data in "super-admin/mockup-data/admins.ts".
 */
export function SuperAdminProvider({ children }: { children: ReactNode }) {
  const [admins, setAdmins] = useState<AdminAccount[]>(SAMPLE_ADMINS);
  const [selectedId, setSelectedId] = useState(SAMPLE_ADMINS[0]?.id ?? "");
  const [entries, setEntries] = useState<Record<string, PermissionEntry>>({});
  const setAdminStatus = useCallback((id: string, status: AdminStatus) => {
    setAdmins((current) => current.map((admin) => admin.id === id ? { ...admin, status } : admin));
  }, []);
  const addAdmin = useCallback((input: Omit<AdminAccount, "id">): AdminAccount => {
    const unique = globalThis.crypto?.randomUUID?.().slice(0, 8) ?? Math.random().toString(36).slice(2, 10);
    const admin: AdminAccount = { ...input, id: `adm-${unique}` };
    setAdmins((current) => [...current, admin]);
    return admin;
  }, []);
  const removeAdmin = useCallback(
    (id: string) => {
      const rest = admins.filter((a) => a.id !== id);
      setAdmins(rest);
      // Drop every saved or unsaved choice kept for this tenant ("<page>:<adminId>").
      setEntries((all) => Object.fromEntries(Object.entries(all).filter(([key]) => !key.endsWith(`:${id}`))));
      // If it was the one picked in the top bar, pick the first one left.
      setSelectedId((current) => (current === id ? (rest[0]?.id ?? "") : current));
    },
    [admins]
  );

  const value = useMemo<SuperAdminContextValue>(
    () => ({
      admins,
      selectedAdmin: admins.find((a) => a.id === selectedId),
      selectAdmin: setSelectedId,
      setAdminStatus,
      addAdmin,
      removeAdmin,
      entries,
      setEntries,
    }),
    [admins, selectedId, setAdminStatus, addAdmin, removeAdmin, entries]
  );

  return <SuperAdminContext.Provider value={value}>{children}</SuperAdminContext.Provider>;
}

export function useSuperAdmin(): SuperAdminContextValue {
  const ctx = useContext(SuperAdminContext);
  if (!ctx) throw new Error("useSuperAdmin must be used inside SuperAdminProvider");
  return ctx;
}
