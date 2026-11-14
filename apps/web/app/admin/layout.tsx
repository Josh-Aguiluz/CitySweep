"use client";

import { RoleGuard } from "@/components/auth/RoleGuard";
import { AppShell } from "@/components/shell/AppShell";
import { adminNav } from "@/lib/nav";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard allow={["admin"]}>
      {(u) => (
        <AppShell
          nav={adminNav}
          roleLabel="Admin"
          viewLabel="Admin View"
          user={{ name: u.fullName, firstName: u.fullName.split(" ")[0] || u.fullName, initial: (u.fullName[0] ?? "?").toUpperCase() }}
        >
          {children}
        </AppShell>
      )}
    </RoleGuard>
  );
}
