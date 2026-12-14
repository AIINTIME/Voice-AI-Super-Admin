import { cn } from "@/app/common/lib/utils";

/**
 * A square, bordered delete button with a red bin. On hover or keyboard focus the border and fill strengthen and the lid of the bin lifts
 * and tilts open. It uses its own bin drawing, with the lid as a separate part, because a stock icon cannot open.
 * With reduced motion the lid stays shut and only the colours change.
 */
export function DeleteIconButton({
  onClick,
  label,
  disabled,
  className,
}: {
  onClick: () => void;
  /** The accessible name and the tooltip, for example "Remove this row". */
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={cn(
        "group flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border-2 border-[#ef4444]/40 bg-white/85 text-[#dc2626] shadow-[0_4px_12px_rgba(239,68,68,0.10)] max-sm:h-10 max-sm:w-10",
        "transition-[border-color,background-color,box-shadow,transform] duration-200 ease-out",
        "hover:border-[#ef4444] hover:bg-[#fef2f2] hover:shadow-[0_6px_16px_rgba(239,68,68,0.24)] focus-visible:border-[#ef4444] focus-visible:bg-[#fef2f2] focus-visible:outline-none focus-visible:shadow-[0_0_0_4px_rgba(239,68,68,0.15)]",
        "active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-[#ef4444]/40 disabled:hover:bg-white/85 disabled:hover:shadow-none",
        className
      )}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {/* The body of the bin stays still. */}
        <path d="M6 9l1 10.6A1.6 1.6 0 0 0 8.6 21h6.8a1.6 1.6 0 0 0 1.6-1.4L18 9" />
        <path d="M10 12.5v5M14 12.5v5" />
        {/* The lid swings open from its left end. */}
        <g className="origin-[5px_6px] transition-transform duration-300 ease-out group-hover:-translate-y-[1.5px] group-hover:-rotate-[24deg] group-focus-visible:-translate-y-[1.5px] group-focus-visible:-rotate-[24deg] group-disabled:!transform-none motion-reduce:transition-none motion-reduce:group-hover:!transform-none motion-reduce:group-focus-visible:!transform-none">
          <path d="M4 6h16" />
          <path d="M9 6V4.6A1.6 1.6 0 0 1 10.6 3h2.8A1.6 1.6 0 0 1 15 4.6V6" />
        </g>
      </svg>
    </button>
  );
}
