import { cn } from "@/app/common/lib/utils";

export type TokenTone = "green" | "purple" | "blue" | "orange";

/** Soft colour themes for the summary cards: card tint, icon tile and wave. */
export const TOKEN_TONES: Record<TokenTone, { card: string; tile: string; wave: string }> = {
  green: {
    card: "bg-[linear-gradient(135deg,#ffffff_0%,#e2f6eb_100%)]",
    tile: "bg-[#d1f0e1] text-[#1f9a62]",
    wave: "#8fd9b6",
  },
  purple: {
    card: "bg-[linear-gradient(135deg,#ffffff_0%,#ece6fb_100%)]",
    tile: "bg-[#e4d9fa] text-[#7c3aed]",
    wave: "#c9b6f4",
  },
  blue: {
    card: "bg-[linear-gradient(135deg,#ffffff_0%,#e1eefb_100%)]",
    tile: "bg-[#d1e5fa] text-[#2f7fe0]",
    wave: "#a9cdf3",
  },
  orange: {
    card: "bg-[linear-gradient(135deg,#ffffff_0%,#fcedd8_100%)]",
    tile: "bg-[#fde2c3] text-[#e8590c]",
    wave: "#f8cb97",
  },
};

// The wave is strongest at its anchored edge and fades out smoothly, so it never ends in a hard line.
const WAVE_FADE = "linear-gradient(to left, #000 0%, rgba(0,0,0,0.55) 45%, transparent 90%)";

/** Two overlapping waves along the bottom edge of a card, anchored to one corner. Sits behind the card's content. */
export function ToneWave({ color, side }: { color: string; side: "left" | "right" }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 300 100"
      preserveAspectRatio="none"
      style={{ WebkitMaskImage: WAVE_FADE, maskImage: WAVE_FADE }}
      className={cn("pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-1/2 w-full", side === "left" && "-scale-x-100")}
    >
      <path d="M0 62 C60 28 110 88 170 56 S260 18 300 38 V100 H0 Z" fill={color} fillOpacity="0.22" />
      <path d="M0 78 C70 50 120 96 180 72 S265 46 300 60 V100 H0 Z" fill={color} fillOpacity="0.28" />
    </svg>
  );
}
