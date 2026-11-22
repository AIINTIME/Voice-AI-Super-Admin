"use client";

import { useEffect, useState } from "react";

/** How long the closing animation of a dropdown runs. Keep it equal to the `dropdown-out` duration in tailwind.config.ts (frontend root). */
export const MENU_CLOSE_MS = 130;

/**
 * Keeps a menu in the page while it plays its closing animation. Returns `present`: true from the moment `open` becomes
 * true until the close animation has finished. Render the menu while `present` is true, and give it the in or the out
 * animation by `open`. With "reduce motion" on, the menu leaves at once.
 */
export function usePresence(open: boolean, closeMs: number = MENU_CLOSE_MS): boolean {
  const [present, setPresent] = useState(open);

  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- keeps the menu mounted until its closing animation ends
      setPresent(true);
      return;
    }
    if (!present) return;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const id = window.setTimeout(() => setPresent(false), reduce ? 0 : closeMs);
    return () => window.clearTimeout(id);
  }, [open, present, closeMs]);

  return present;
}
