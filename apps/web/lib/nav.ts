import {
  Bell, ClipboardList, FileText, LayoutGrid, Layers, Route, ScrollText, Settings, ShieldCheck, Truck, Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem { label: string; href: string; icon: LucideIcon; }
export interface NavSection { title: string; items: NavItem[]; }

// Matches the "Dispatcher / Dashboard" sidebar in Figma
export const dispatcherNav: NavSection[] = [
  { title: "Overview", items: [{ label: "Dashboard", href: "/dispatcher", icon: LayoutGrid }] },
  {
    title: "Operations",
    items: [
      { label: "Waste Reports", href: "/dispatcher/reports", icon: ClipboardList },
      { label: "Map & Heatmap", href: "/dispatcher/map", icon: Layers },
      { label: "Routes & Dispatch", href: "/dispatcher/routes", icon: Route },
      { label: "Drivers", href: "/dispatcher/drivers", icon: Truck },
      { label: "Notifications", href: "/dispatcher/notifications", icon: Bell },
    ],
  },
  {
    title: "Account",
    items: [
      { label: "My Activity", href: "/dispatcher/activity", icon: FileText },
      { label: "Profile & Settings", href: "/dispatcher/settings", icon: Settings },
    ],
  },
];

// TODO(team): double-check these labels against the Admin row (row 3) in Figma
export const adminNav: NavSection[] = [
  { title: "Overview", items: [{ label: "Dashboard", href: "/admin", icon: LayoutGrid }] },
  {
    title: "Management",
    items: [
      { label: "User Management", href: "/admin/users", icon: Users },
      { label: "Waste Reports", href: "/admin/reports", icon: ClipboardList },
      { label: "Audit Logs", href: "/admin/audit-logs", icon: ScrollText },
      { label: "Notifications", href: "/admin/notifications", icon: Bell },
    ],
  },
  {
    title: "Account",
    items: [
      { label: "Data Privacy", href: "/admin/privacy", icon: ShieldCheck },
      { label: "Profile & Settings", href: "/admin/settings", icon: Settings },
    ],
  },
];
