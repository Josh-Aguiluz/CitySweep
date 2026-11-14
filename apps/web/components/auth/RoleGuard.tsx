"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { clearSession, getToken, getUser, isTokenExpired, type SessionUser, type UserRole } from "@/lib/api";

/**
 * Client-side route guard (the JWT lives in sessionStorage, so middleware cannot see it).
 * Children render only after the session is verified, so they never fire API calls for a bad session.
 * `children` may be a function to receive the logged-in user.
 */
export function RoleGuard({ allow, children }: {
  allow: UserRole[];
  children: React.ReactNode | ((user: SessionUser) => React.ReactNode);
}) {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const allowKey = allow.join(",");

  useEffect(() => {
    const token = getToken();
    const u = getUser();
    const ok = !!token && !!u && !isTokenExpired(token) && allowKey.split(",").includes(u.role);
    if (ok) {
      setUser(u);
    } else {
      if (token && (!u || isTokenExpired(token))) clearSession();
      setUser(null);
      router.replace("/login");
    }
  }, [allowKey, router]);

  if (!user) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", color: "var(--cs-muted)" }}>
        Checking your session…
      </div>
    );
  }
  return <>{typeof children === "function" ? children(user) : children}</>;
}
