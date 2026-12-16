import {
  BarChart3,
  Building2,
  CalendarClock,
  CalendarDays,
  FileCheck2,
  FileCode2,
  GitBranch,
  Kanban,
  LayoutDashboard,
  Megaphone,
  MessageSquareText,
  Plug,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const CRM_NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
    ],
  },
  {
    label: "Sales & Inventory",
    items: [
      { title: "Leads", href: "/leads", icon: Users },
      { title: "Pipeline", href: "/pipeline", icon: Kanban },
      { title: "Bookings", href: "/bookings", icon: FileCheck2 },
      { title: "Inventory", href: "/inventory", icon: Building2 },
    ],
  },
  {
    label: "Engagement",
    items: [
      { title: "Inbox", href: "/inbox", icon: MessageSquareText },
      { title: "Site Visits", href: "/visits", icon: CalendarClock },
      { title: "Events", href: "/events", icon: CalendarDays },
    ],
  },
  {
    label: "Growth",
    items: [
      { title: "Campaigns", href: "/campaigns", icon: Megaphone },
      { title: "Landing Pages", href: "/landing-pages", icon: FileCode2 },
      { title: "Automations", href: "/automations", icon: GitBranch },
      { title: "Reports", href: "/reports", icon: BarChart3 },
    ],
  },
  {
    label: "Trust & Control",
    items: [
      { title: "Integrations", href: "/integrations", icon: Plug },
      { title: "Security Centre", href: "/security", icon: ShieldCheck },
      { title: "Settings", href: "/settings", icon: Settings },
      { title: "Demo Control", href: "/demo-control", icon: SlidersHorizontal },
      {
        title: "Phase 2 Preview",
        href: "/phase2-preview",
        icon: Sparkles,
        badge: "Preview",
      },
    ],
  },
];

export const ROUTE_TITLES: Record<string, string> = Object.fromEntries(
  CRM_NAV_GROUPS.flatMap((group) =>
    group.items.map((item) => [item.href, item.title]),
  ),
);
