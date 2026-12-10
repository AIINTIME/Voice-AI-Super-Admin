"use client";

import { useSyncExternalStore } from "react";

/** True while the window matches the CSS media query. False on the server and for the first render, so the markup matches before hydration. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false
  );
}

/** Below the lg breakpoint (1024px): the sidebar is a drawer opened from the top bar instead of a column beside the page. */
export const DRAWER_QUERY = "(max-width: 1023.98px)";
