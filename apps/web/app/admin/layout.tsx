"use client";

import { AppShell } from "@/components/shell/AppShell";
import { adminNav } from "@/lib/nav";

// TODO(team): protect this layout — redirect to /login unless role === "admin".
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell
      nav={adminNav}
      roleLabel="Admin"
      viewLabel="Admin View"
      user={{ name: "System Admin", firstName: "Admin", initial: "A" }}
      switchTo={{ label: "Switch to Dispatcher", href: "/dispatcher" }}
    >
      {children}
    </AppShell>
  );
}
