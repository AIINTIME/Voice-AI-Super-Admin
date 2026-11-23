import {
  Bot,
  CircleCheck,
  CircleUser,
  ContactRound,
  FlaskConical,
  Gauge,
  Hammer,
  Headset,
  LayoutDashboard,
  Megaphone,
  MessagesSquare,
  Phone,
  PhoneCall,
  Server,
  Settings,
  Sparkles,
  SquareKanban,
  TrendingUp,
  Unplug,
  type LucideIcon,
} from "lucide-react";

/** The icon of each module, the same ones the tenant app's sidebar uses. */
export const MODULE_ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  "agent-studio": Bot,
  "second-brain": Sparkles,
  telephony: PhoneCall,
  "call-history": Phone,
  contacts: ContactRound,
  "outbound-campaigns": Megaphone,
  "campaign-results": TrendingUp,
  "campaign-management": SquareKanban,
  simulation: FlaskConical,
  evaluations: CircleCheck,
  integrations: Unplug,
  developers: Server,
  "customer-support": Headset,
  settings: Settings,
};

/** The icon of each group card. */
export const MODULE_GROUP_ICONS: Record<string, LucideIcon> = {
  overview: LayoutDashboard,
  build: Hammer,
  engage: MessagesSquare,
  optimize: Gauge,
  account: CircleUser,
};
