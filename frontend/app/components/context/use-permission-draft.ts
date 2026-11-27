"use client";

import { useSuperAdmin } from "@/app/components/context/super-admin-context";

/**
 * The permissions of the selected admin on one page, with the draft / save / reset logic every page shares.
 *
 * - initialFor: where an admin starts (the sample data today, the server later).
 * - defaults: the platform default, which Reset restores (as an unsaved edit).
 * - same: are two permission sets equal.
 */
export function usePermissionDraft<T>({
  scope,
  initialFor,
  defaults,
  same,
  subjectId,
}: {
  /** Use this id instead of the admin picked in the top bar. For pages that pick real tenants. */
  subjectId?: string;
  scope: string;
  initialFor: (adminId: string) => T;
  defaults: T;
  same: (a: T, b: T) => boolean;
}) {
  const { selectedAdmin, entries, setEntries } = useSuperAdmin();
  const adminId = subjectId ?? selectedAdmin?.id ?? "";
  const key = `${scope}:${adminId}`;
  const entry = entries[key];

  const base = (entry?.saved as T | undefined) ?? initialFor(adminId);
  const current = (entry?.draft as T | undefined) ?? base;

  const edit = (update: (prev: T) => T) =>
    setEntries((all) => {
      const e = all[key];
      const start = (e?.saved as T | undefined) ?? initialFor(adminId);
      const now = (e?.draft as T | undefined) ?? start;
      return { ...all, [key]: { ...e, draft: update(now) } };
    });

  const save = () => setEntries((all) => ({ ...all, [key]: { saved: current, draft: undefined, everSaved: true } }));
  const reset = () => setEntries((all) => ({ ...all, [key]: { ...all[key], draft: defaults } }));

  return {
    admin: selectedAdmin,
    current,
    /** Edits not saved yet. */
    dirty: !same(current, base),
    /** Already equal to the platform defaults, so Reset has nothing to do. */
    atDefaults: same(current, defaults),
    savedThisSession: !!entry?.everSaved,
    edit,
    save,
    reset,
  };
}
