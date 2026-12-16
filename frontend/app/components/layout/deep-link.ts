"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";

/**
 * A page opened from the top search arrives with one word in the address, for example `?open=HH-0023`. Once the page is ready (its list has loaded),
 * `onValue` gets that word, and the word is taken out of the address so the same pick works again next time.
 */
export function useDeepLink(name: string, ready: boolean, onValue: (value: string) => void) {
  const value = useSearchParams().get(name);
  const handler = useRef(onValue);
  useEffect(() => {
    handler.current = onValue;
  });
  useEffect(() => {
    if (!value || !ready) return;
    handler.current(value);
    const url = new URL(window.location.href);
    url.searchParams.delete(name);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [value, ready, name]);
}
