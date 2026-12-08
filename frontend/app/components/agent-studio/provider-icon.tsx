import Image from "next/image";
import { cn } from "@/app/common/lib/utils";

/** The logo file of each provider, in public/additional-logos. The key is the provider name used in the sample data
 *  (the `vendor` of a model). To add a provider, put its original SVG logo in that folder and add a line here. */
const PROVIDER_LOGOS: Record<string, string> = {
  OpenAI: "openai",
  Google: "google",
  Anthropic: "anthropic",
  // grok.svg is the xAI Grok mark, used for Groq at the Super Admin's request. Replace it with groq.svg when the Groq logo is added.
  Groq: "grok",
  OpenRouter: "openrouter",
  DeepSeek: "deepseek-logo-icon",
  Sarvam: "sarvam",
  Inworld: "inworld",
  Deepgram: "deepgram",
  Cartesia: "cartesia",
  ElevenLabs: "elevenlabs",
  "Smallest AI": "smallest-ai",
  Soniox: "soniox",
  "Fish Audio": "fish-audio",
};

/** Logos drawn in a light colour that would vanish on the white tile. They sit on a dark tile instead. openrouter.svg is lime (#C8FF00). */
const DARK_TILE = new Set(["OpenRouter"]);

/** Fill colours for the initial of a provider that has no logo yet. All hold white text at 4.5:1 or better. */
const MONOGRAM_COLOURS = ["#1F6F5C", "#3B5BA9", "#8A4FB0", "#B5532B", "#2D7D9A", "#7A6A1E"];

/** A provider with no logo file gets its first letter on a colour that is the same every time for that name. */
function Monogram({ name }: { name: string }) {
  const hash = [...name].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" className="h-7 w-7">
      <rect width="32" height="32" rx="8" fill={MONOGRAM_COLOURS[hash % MONOGRAM_COLOURS.length]} />
      <text x="16" y="16" textAnchor="middle" dominantBaseline="central" fontSize="16" fontWeight="700" fill="#FFFFFF" fontFamily="inherit">
        {name.trim().charAt(0).toUpperCase()}
      </text>
    </svg>
  );
}

/** The name is typed by the Super Admin, so "Deepseek" and "DeepSeek" must both find the logo. */
const LOGOS_BY_LOWER_NAME = new Map(Object.entries(PROVIDER_LOGOS).map(([key, file]) => [key.toLowerCase(), file]));

export function ProviderIcon({ name }: { name: string }) {
  const logo = LOGOS_BY_LOWER_NAME.get(name.trim().toLowerCase());
  if (!logo) return <Monogram name={name} />;
  // The provider's name is printed next to the tile, so the logo itself is decorative (empty alt).
  return <Image src={`/additional-logos/${logo}.svg`} alt="" width={28} height={28} unoptimized className="h-7 w-7 object-contain" />;
}

/** Provider logo tile. Fades when none of its models is on. `large` gives the bigger tile used on the Tokens page. */
export function ProviderMark({ name, faded, large }: { name: string; faded?: boolean; large?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn("flex shrink-0 items-center justify-center border transition-opacity", DARK_TILE.has(name) ? "border-ink/80 bg-ink" : "border-white bg-white", large ? "h-11 w-11 rounded-2xl shadow-[0_5px_14px_rgba(19,43,32,0.08)]" : "h-10 w-10 rounded-xl shadow-[0_3px_10px_rgba(19,43,32,0.06)]", faded && "opacity-50")}
    >
      <ProviderIcon name={name} />
    </span>
  );
}
