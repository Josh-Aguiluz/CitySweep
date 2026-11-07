"use client";

import { AppShell } from "@/components/shell/AppShell";
import { dispatcherNav } from "@/lib/nav";

// TODO(team): protect this layout — redirect to /login if there is no token or role !== "dispatcher".
export default function DispatcherLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell
      nav={dispatcherNav}
      roleLabel="Dispatcher"
      viewLabel="Dispatcher View"
      user={{ name: "Marites Villanueva", firstName: "Marites", initial: "M" }}
      switchTo={{ label: "Switch to Admin", href: "/admin" }}
    >
      {children}
    </AppShell>
  );
}
