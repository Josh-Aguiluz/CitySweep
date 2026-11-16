"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock, Mail } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { clearSession, getToken, getUser, isTokenExpired, login, setSession } from "@/lib/api";
import styles from "./login.module.css";

const HOME_BY_ROLE: Record<string, string> = { dispatcher: "/dispatcher", admin: "/admin", driver: "/driver" };

/** Staff login (dispatcher / admin / driver). Figma: first frame of rows 2 and 3. */
export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Already signed in with a valid session? Skip the form.
  useEffect(() => {
    const t = getToken();
    const u = getUser();
    if (t && u && !isTokenExpired(t) && HOME_BY_ROLE[u.role]) router.replace(HOME_BY_ROLE[u.role]);
    else if (t) clearSession();
  }, [router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return; // may request pa, wag nang mag-login ulit (hal. dalawang beses na Enter)
    setError(null);
    setLoading(true);
    try {
      const res = await login(identifier, password);
      if (res.user.role === "citizen") throw new Error("Citizens use the CitySweep mobile app.");
      setSession(res.token, res.user);
      router.replace(HOME_BY_ROLE[res.user.role] ?? "/");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={styles.page}>
      <form className={styles.card} onSubmit={onSubmit}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/logo.png" alt="CitySweep" width={64} height={64} className={styles.logo} />
        <h1 className={styles.title}>Welcome back</h1>
        <p className={styles.subtitle}>Sign in to the CitySweep dashboard</p>

        <label className={styles.label}>Email or phone</label>
        <div className={styles.field}>
          <Mail size={18} color="var(--cs-muted)" />
          <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="you@email.com" required />
        </div>

        <label className={styles.label}>Password</label>
        <div className={styles.field}>
          <Lock size={18} color="var(--cs-muted)" />
          <input type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} required />
          <button type="button" className={styles.eye} onClick={() => setShow((s) => !s)} aria-label="Show password">
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>

        {error && <p className={styles.error}>{error}</p>}
        <div style={{ marginTop: 20 }}>
          <Button type="submit" block disabled={loading}>{loading ? "Signing in…" : "Log In"}</Button>
        </div>
      </form>
    </div>
  );
}
