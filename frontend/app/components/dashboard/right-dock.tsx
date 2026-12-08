"use client";

import { useSyncExternalStore } from "react";

// A slot at the right of the Super Admin shell, beside the glass content card and under the top bar, like the sidebar is on the
// other side. The Dashboard portals its Add KPI panel into it. While nothing is placed in it, the slot is empty and takes no
// space, so every other page is laid out exactly as before.

let dockEl: HTMLElement | null = null;
const listeners = new Set<() => void>();

function registerRightDock(node: HTMLElement | null) {
  dockEl = node;
  listeners.forEach((l) => l());
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

/** The dock element once it has mounted (null on the server and for the first render). */
export function useRightDockElement(): HTMLElement | null {
  return useSyncExternalStore(subscribe, () => dockEl, () => null);
}

export function RightDock() {
  // Sticky, and as tall as the part of the window below the top bar (12px padding + 62px bar on top, 12px padding below): a panel
  // placed in it stays in view while the page scrolls, and scrolls its own list.
  return <div ref={registerRightDock} id="app-right-dock" className="sticky top-[74px] z-20 flex h-[calc(100vh-86px)] shrink-0 self-start" />;
}
