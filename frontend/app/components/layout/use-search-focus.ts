"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { FOCUS_TARGETS, focusWord, runFocusSteps } from "@/app/components/layout/search-focus";

/**
 * A result of the top search opens its page with `?focus=<word>`. The word is taken out of the address at once (so a refresh does not repeat it), and
 * runFocusSteps then finds the target on the page, opens the tab or section it is in, brings it into view and highlights it. The run does not depend on the
 * address after that: it stops when the user goes to another page or picks another result. A word that is not known leaves the page as it opened.
 */
export function useSearchFocus() {
  const value = useSearchParams().get("focus");
  useEffect(() => {
    if (!value) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("focus");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    const steps = FOCUS_TARGETS[focusWord(value)];
    if (!steps) return;
    const page = window.location.pathname;
    // The run is stopped by the next run, not by this effect: the address changes (the word is removed) as soon as it starts.
    runFocusSteps(steps, () => window.location.pathname === page);
  }, [value]);
}
