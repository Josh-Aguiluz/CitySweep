// SPDX-License-Identifier: HAU
"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, SectionTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/AsyncState";
import { ApiError, changePassword, getMe } from "@/lib/api";
import type { ApiMe } from "@/lib/types";
import styles from "@/components/ui/data.module.css";
import uiStyles from "@/components/ui/ui.module.css";

// Iisa lang yung Profile & Settings ng dispatcher at admin (profile + change password), kaya
// shared component na lang ito para hindi doble yung code.

function ProfileCard() {
  // undefined = loading pa, null = walang nahanap na profile
  const [me, setMe] = useState<ApiMe | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    setMe(undefined);
    getMe()
      .then(setMe)
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : "Could not load your profile."));
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <Card>
      <SectionTitle title="Profile" />
      {error ? <ErrorState message={error} onRetry={load} />
        : me === undefined ? <SkeletonRows rows={3} height={24} />
        : me === null ? <EmptyState>Your profile could not be found.</EmptyState>
        : (
          <>
            <dl className={styles.dl} style={{ marginTop: 12 }}>
              <dt>Full name</dt><dd>{me.full_name}</dd>
              <dt>Email</dt><dd>{me.email}</dd>
              <dt>Contact number</dt><dd>{me.contact_number || "—"}</dd>
              <dt>Role</dt><dd><span className={styles.tag}>{me.user_role}</span></dd>
            </dl>
            {/* Wala pang endpoint para mag-edit ng profile, kaya read-only muna ito. */}
            <p className={styles.note} style={{ marginTop: 12 }}>
              Editing your name, email or contact number is not available yet.
            </p>
          </>
        )}
    </Card>
  );
}

function ChangePasswordCard() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setDone(false);
    // Same rules sa server para hindi na umabot doon yung halatang mali.
    if (!current) return setError("Enter your current password.");
    if (next.length < 8) return setError("New password must be at least 8 characters.");
    if (next === current) return setError("New password must be different from the current password.");
    if (next !== confirm) return setError("The new passwords do not match.");
    setError(null);
    setSubmitting(true);
    try {
      await changePassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not change the password. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <SectionTitle title="Change password" />
      <form onSubmit={(e) => void submit(e)} style={{ display: "grid", gap: 12, marginTop: 12, maxWidth: 420 }} noValidate>
        <label className={uiStyles.formField}>
          <span className={uiStyles.formLabel}>Current password</span>
          <input
            className={uiStyles.formInput} type="password" autoComplete="current-password" value={current}
            disabled={submitting} onChange={(e) => setCurrent(e.target.value)}
          />
        </label>
        <label className={uiStyles.formField}>
          <span className={uiStyles.formLabel}>New password (min 8 characters)</span>
          <input
            className={uiStyles.formInput} type="password" autoComplete="new-password" value={next}
            disabled={submitting} onChange={(e) => setNext(e.target.value)}
          />
        </label>
        <label className={uiStyles.formField}>
          <span className={uiStyles.formLabel}>Confirm new password</span>
          <input
            className={uiStyles.formInput} type="password" autoComplete="new-password" value={confirm}
            disabled={submitting} onChange={(e) => setConfirm(e.target.value)}
          />
        </label>
        {error && <p className={uiStyles.formError} role="alert">{error}</p>}
        {done && <p className={styles.ok} role="status">Password changed. Use the new password the next time you sign in.</p>}
        <div>
          <Button type="submit" size="sm" disabled={submitting}>{submitting ? "Saving…" : "Change password"}</Button>
        </div>
      </form>
    </Card>
  );
}

/** "Profile & Settings" (dispatcher at admin): GET /auth/me + POST /auth/change-password. */
export function ProfileSettings() {
  return (
    <div className={`${styles.stack} ${styles.narrow}`}>
      <ProfileCard />
      <ChangePasswordCard />
    </div>
  );
}
