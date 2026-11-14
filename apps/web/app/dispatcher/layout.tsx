"use client";

import { RoleGuard } from "@/components/auth/RoleGuard";
import { AppShell } from "@/components/shell/AppShell";
import { dispatcherNav } from "@/lib/nav";

export default function DispatcherLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard allow={["dispatcher"]}>
      {(u) => (
        <AppShell
          nav={dispatcherNav}
          roleLabel="Dispatcher"
          viewLabel="Dispatcher View"
          user={{ name: u.fullName, firstName: u.fullName.split(" ")[0] || u.fullName, initial: (u.fullName[0] ?? "?").toUpperCase() }}
        >
          {children}
        </AppShell>
      )}
    </RoleGuard>
  );
}
