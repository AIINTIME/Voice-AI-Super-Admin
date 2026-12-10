"use client";

import { useSyncExternalStore } from "react";

// Whether the sidebar drawer is open. Below lg the sidebar leaves the page layout and slides in over it; the button in the top bar
// opens it and the sidebar itself closes it (link, backdrop, Escape). A tiny store, so the two components need no shared parent state.

let open = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export function setMobileNavOpen(next: boolean) {
  if (open === next) return;
  open = next;
  emit();
}

export const toggleMobileNav = () => setMobileNavOpen(!open);

/** True while the sidebar drawer is open. */
export function useMobileNavOpen(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },
    () => open,
    () => false
  );
}
