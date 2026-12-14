/**
 * Bring an element to the top of the scrolling body of the side panel it is in, and nothing else.
 *
 * `scrollIntoView` is not used because it also scrolls every other ancestor that can scroll, and the panel itself is one: it has hidden
 * overflow, which still scrolls from code. On a phone that moved the header and footer up and left an empty band at the bottom.
 */
export function scrollWithinPanel(el: HTMLElement, gap = 12) {
  const box = el.closest<HTMLElement>(".overflow-y-auto");
  if (!box) return;
  const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - gap;
  box.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
}

/** A phone opens the keyboard when a field gets focus, and that shifts the panel. Only a mouse or a pen user gets the cursor placed. */
export const canAutoFocus = () => typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches;
