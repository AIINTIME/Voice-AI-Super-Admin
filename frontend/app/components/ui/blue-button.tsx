"use client";

import { cn } from "@/app/common/lib/utils";

/** Green-accented primary button (the accent colour is named "blue" in the theme, but it is green). */
export function BlueButton({
  onClick,
  children,
  className,
  disabled,
  title,
  type = "button",
  variant = "solid",
}: {
  variant?: "solid" | "outline" | "danger";
  onClick?: () => void;
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
  title?: string;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        "flex items-center gap-2 rounded-[14px] border px-4 py-2.5 text-[13.5px] font-semibold transition-all duration-200 ease-soft hover:-translate-y-px active:translate-y-0 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:translate-y-0",
        variant === "solid"
          ? "border-white/35 bg-gradient-accent text-white shadow-[0_12px_26px_rgba(41,123,85,0.36),inset_0_1px_0_rgba(255,255,255,0.45)] [text-shadow:0_1px_1px_rgba(19,43,32,0.25)] enabled:hover:brightness-105 enabled:hover:shadow-[0_16px_32px_rgba(41,123,85,0.45),inset_0_1px_0_rgba(255,255,255,0.5)]"
          : variant === "danger"
            ? "border-[#ef4444]/55 bg-white/70 text-[#dc2626] backdrop-blur-md enabled:hover:border-white/50 enabled:hover:bg-[linear-gradient(145deg,rgba(255,138,138,0.9),rgba(239,68,68,0.86))] enabled:hover:text-white enabled:hover:shadow-[0_12px_26px_rgba(239,68,68,0.34),inset_0_1px_0_rgba(255,255,255,0.6),inset_0_-1px_0_rgba(255,255,255,0.15)] enabled:hover:[text-shadow:0_1px_1px_rgba(120,20,20,0.25)]"
            : "border-accent-violet-500/55 bg-white/70 text-accent-violet-600 backdrop-blur-md enabled:hover:border-white/50 enabled:hover:bg-[linear-gradient(145deg,rgba(45,180,110,0.95),rgba(41,123,85,0.92))] enabled:hover:text-white enabled:hover:shadow-[0_12px_26px_rgba(41,123,85,0.32),inset_0_1px_0_rgba(255,255,255,0.5),inset_0_-1px_0_rgba(255,255,255,0.15)] enabled:hover:[text-shadow:0_1px_1px_rgba(19,43,32,0.25)]",
        className
      )}
    >
      {children}
    </button>
  );
}
