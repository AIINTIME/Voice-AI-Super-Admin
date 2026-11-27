"use client";

import { useEffect, useState } from "react";

/**
 * The height that makes an element reach the bottom of the window, so a list inside it can scroll while the page itself
 * does not. Put `ref` on the element and `height` in its style. `bottomGap` is the room to keep under it for padding, and
 * `minHeight` stops it getting too small on a short window (the page then scrolls instead).
 *
 * `ref` is a callback ref on purpose: the element may appear late (after a list has loaded), and the height must be worked
 * out the moment it does, not only when the window changes.
 *
 * Plain CSS cannot do this inside the shell: the app's page layout lets scroll boxes grow to their content.
 */
export function useFillHeight<T extends HTMLElement>(bottomGap: number, minHeight: number) {
  const [element, setElement] = useState<T | null>(null);
  const [height, setHeight] = useState(minHeight);

  useEffect(() => {
    if (!element) return;
    const fit = () => {
      const top = element.getBoundingClientRect().top + window.scrollY;
      setHeight(Math.max(minHeight, Math.floor(window.innerHeight - top - bottomGap)));
    };
    // The observer reports once when it starts and again whenever the layout above the element changes size.
    const observer = new ResizeObserver(fit);
    observer.observe(document.body);
    window.addEventListener("resize", fit);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [element, bottomGap, minHeight]);

  return { ref: setElement, height };
}
