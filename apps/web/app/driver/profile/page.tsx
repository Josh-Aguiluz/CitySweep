// SPDX-License-Identifier: HAU
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/Button";
import styles from "@/components/driver/driver.module.css";
import { getMe, getUser, logout } from "@/lib/api";
import type { ApiMe } from "@/lib/types";

/** Profile ng driver: name + email (GET /auth/me) at Log Out. */
export default function DriverProfilePage() {
  const router = useRouter();
  // Yung name nasa session na (galing sa login), kaya may maipapakita agad habang kinukuha yung email.
  const sessionName = getUser()?.fullName ?? "Driver";
  const [me, setMe] = useState<ApiMe | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let alive = true;
    getMe()
      .then((data) => { if (alive) setMe(data); })
      .catch((err: Error) => { if (alive) setError(err.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  async function onLogout() {
    setLoggingOut(true);
    // Best effort yung server logout (audit log lang). Laging nabubura yung local session,
    // kaya kahit offline makakapag-log out pa rin.
    await logout();
    router.replace("/login");
  }

  const name = me?.full_name ?? sessionName;

  return (
    <>
      <header className={styles.header}>
        <h1 className={styles.title}>Profile</h1>
      </header>

      <section className={styles.card}>
        <div className={styles.profileHead}>
          <div className={styles.avatar} aria-hidden>{(name[0] ?? "?").toUpperCase()}</div>
          <div className={styles.header}>
            <h2 className={styles.cardTitle}>{name}</h2>
            <p className={styles.muted}>Collection Driver</p>
          </div>
        </div>

        <dl className={styles.rows}>
          <div className={styles.row}>
            <dt>Name</dt>
            <dd>{name}</dd>
          </div>
          <div className={styles.row}>
            <dt>Email</dt>
            <dd>{loading ? "Loading…" : (me?.email ?? "—")}</dd>
          </div>
          {me?.contact_number && (
            <div className={styles.row}>
              <dt>Contact number</dt>
              <dd>{me.contact_number}</dd>
            </div>
          )}
        </dl>
        {error && <p className={styles.muted} role="alert" style={{ color: "var(--cs-danger)" }}>Could not load your email: {error}</p>}
      </section>

      <div className={styles.actions}>
        <Button variant="secondary" icon={LogOut} block disabled={loggingOut} onClick={onLogout}>
          {loggingOut ? "Logging out…" : "Log Out"}
        </Button>
      </div>
    </>
  );
}
