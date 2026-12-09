"use client";

import { useEffect, useState, type RefObject } from "react";

/** The room one group of modules needs side by side with another: two card columns plus the gaps. */
const TWO_COLUMNS_FROM = 1280;
const THREE_COLUMNS_FROM = 1980;

/**
 * How many columns of groups fit in an element. It measures the element itself, not the window, because the sidebar and the margins
 * take part of the window. One column on a phone, tablet and small laptop, two on a wide screen, three on an ultrawide.
 */
export function useColumnCount(ref: RefObject<HTMLElement | null>): number {
  const [count, setCount] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = (width: number) => setCount(width >= THREE_COLUMNS_FROM ? 3 : width >= TWO_COLUMNS_FROM ? 2 : 1);
    measure(el.clientWidth);
    const observer = new ResizeObserver(([entry]) => measure(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return count;
}

/**
 * Splits the groups into `columns` runs that keep their order and carry about the same weight, so the columns end at a similar height.
 * The caller decides the weight, for example the rows of cards in the group plus one for its header.
 */
export function splitIntoColumns<T>(items: T[], columns: number, weightOf: (item: T) => number): T[][] {
  if (columns <= 1) return [items];
  const weights = items.map(weightOf);
  const target = weights.reduce((sum, w) => sum + w, 0) / columns;
  const out: T[][] = Array.from({ length: columns }, () => []);
  let column = 0;
  let filled = 0;
  items.forEach((item, i) => {
    const room = out.length - column - 1;
    const left = items.length - i;
    // Move on to the next column when staying would overshoot the target by more than the column falls short without this item,
    // or when the later columns would otherwise stay empty.
    const overshoot = filled + weights[i] - target;
    if (column < columns - 1 && out[column].length > 0 && (overshoot > target - filled || left <= room)) {
      column += 1;
      filled = 0;
    }
    out[column].push(item);
    filled += weights[i];
  });
  return out;
}
