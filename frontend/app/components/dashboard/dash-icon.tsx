import {
  BellRing, Boxes, Bot, Bug, Building2, Coins, Database, Layers, Sparkles, Users, Wallet, Zap, CircleAlert, CircleHelp, Filter, IndianRupee, Info, Lightbulb, LifeBuoy, MessageSquareText, PowerOff, Phone, Receipt, ShieldCheck, Tags, Target, TriangleAlert, Trophy, UserCheck, UserPlus, Waves, Percent,
  type LucideIcon, type LucideProps,
} from "lucide-react";

// Dashboard data refers to icons by name; this map resolves them to lucide-react components.
const icons: Record<string, LucideIcon> = {
  BellRing, Boxes, Bot, Bug, Building2, CircleAlert, Coins, Database, Filter, Layers, Sparkles, Users, Wallet, Zap, IndianRupee, Info, Lightbulb, LifeBuoy, MessageSquareText, Percent, Phone, PowerOff, Receipt, ShieldCheck, Tags, Target, TriangleAlert, Trophy, UserCheck, UserPlus, Waves,
};

export function DashIcon({ name, size = 18, ...rest }: { name: string; size?: number } & Omit<LucideProps, "ref">) {
  const Cmp = icons[name] ?? CircleHelp;
  return <Cmp size={size} strokeWidth={1.9} aria-hidden="true" {...rest} />;
}
