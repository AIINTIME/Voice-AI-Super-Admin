/**
 * Phone layout for the footer of a side panel or a dialog. When the footer holds only buttons (Close and Edit, Cancel and Delete), they
 * share the width in equal columns, the same height, with the words centred, so the pair is symmetric. A footer that also holds text, or
 * one wrapper of its own, keeps its own layout.
 */
export const FOOTER_BUTTONS_MOBILE =
  "max-sm:[&:not(:has(>:not(button)))]:grid max-sm:[&:not(:has(>:not(button)))]:grid-flow-col max-sm:[&:not(:has(>:not(button)))]:auto-cols-fr max-sm:[&:not(:has(>:not(button)))]:gap-3 max-sm:[&>button]:h-11 max-sm:[&>button]:justify-center max-sm:[&>button]:whitespace-nowrap max-sm:[&>button]:text-[16px]";
