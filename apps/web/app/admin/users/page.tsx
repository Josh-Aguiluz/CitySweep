"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, UserPlus } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/AsyncState";
import { ApiError, createStaff, getUser, getUsers, setUserRole, setUserStatus } from "@/lib/api";
import { formatDate } from "@/lib/format";
import type { AccountStatus, ApiUser, UserRole } from "@/lib/types";
import styles from "@/components/ui/data.module.css";
import uiStyles from "@/components/ui/ui.module.css";

const ROLES: UserRole[] = ["citizen", "dispatcher", "driver", "admin"];
const STAFF_ROLES = ["dispatcher", "driver", "admin"] as const;
type StaffRole = (typeof STAFF_ROLES)[number];
const STATUSES: AccountStatus[] = ["active", "suspended", "deactivated"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const STATUS_CLASS: Record<AccountStatus, string> = {
  active: styles.tagActive, suspended: styles.tagSuspended, deactivated: styles.tagDeactivated,
};

type Pending =
  | { kind: "status"; user: ApiUser; status: AccountStatus }
  | { kind: "role"; user: ApiUser; role: UserRole };

function CreateStaffModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => Promise<void> }) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [role, setRole] = useState<StaffRole>("dispatcher");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const name = fullName.trim();
    const mail = email.trim();
    const tel = phone.trim();
    if (name.length < 2 || name.length > 100) return setError("Full name must be 2 to 100 characters.");
    if (!EMAIL_RE.test(mail)) return setError("Enter a valid email address.");
    if (tel.length > 20) return setError("Contact number must be 20 characters or fewer.");
    if (password.length < 8) return setError("Password must be at least 8 characters.");
    setError(null);
    setSubmitting(true);
    try {
      await createStaff({ fullName: name, email: mail, ...(tel ? { contactNumber: tel } : {}), password, role });
      await onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError
        ? (err.status === 409 ? "Email already registered." : err.message)
        : "Could not create the account. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <Modal title="Create staff account" onClose={onClose} busy={submitting}>
      <form onSubmit={(e) => void submit(e)} style={{ display: "grid", gap: 12 }} noValidate>
        <label className={uiStyles.formField}>
          <span className={uiStyles.formLabel}>Full name</span>
          <input className={uiStyles.formInput} value={fullName} maxLength={100} disabled={submitting} onChange={(e) => setFullName(e.target.value)} />
        </label>
        <label className={uiStyles.formField}>
          <span className={uiStyles.formLabel}>Email</span>
          <input className={uiStyles.formInput} type="email" value={email} disabled={submitting} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className={uiStyles.formField}>
          <span className={uiStyles.formLabel}>Contact number (optional)</span>
          <input className={uiStyles.formInput} value={phone} maxLength={20} disabled={submitting} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label className={uiStyles.formField}>
          <span className={uiStyles.formLabel}>Password (min 8 characters)</span>
          <span style={{ display: "flex", gap: 8 }}>
            <input
              className={uiStyles.formInput} type={show ? "text" : "password"} value={password} autoComplete="new-password"
              disabled={submitting} onChange={(e) => setPassword(e.target.value)}
            />
            <Button variant="secondary" size="sm" disabled={submitting} onClick={() => setShow((s) => !s)}>
              {show ? <EyeOff size={16} aria-label="Hide password" /> : <Eye size={16} aria-label="Show password" />}
            </Button>
          </span>
        </label>
        <label className={uiStyles.formField}>
          <span className={uiStyles.formLabel}>Role</span>
          <select className={uiStyles.formInput} value={role} disabled={submitting} onChange={(e) => setRole(e.target.value as StaffRole)}>
            {STAFF_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
        {error && <p className={uiStyles.formError} role="alert">{error}</p>}
        <div className={uiStyles.modalActions} style={{ marginTop: 4 }}>
          <Button variant="secondary" size="sm" disabled={submitting} onClick={onClose}>Cancel</Button>
          <Button type="submit" size="sm" disabled={submitting}>{submitting ? "Creating…" : "Create account"}</Button>
        </div>
      </form>
    </Modal>
  );
}

/** "Admin / User Management": GET/POST /admin/users, PATCH /admin/users/:id/status|role. */
export default function UsersPage() {
  const [users, setUsers] = useState<ApiUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState<UserRole | "">("");
  const [statusFilter, setStatusFilter] = useState<AccountStatus | "">("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => { setMe(getUser()?.userId.toLowerCase() ?? null); }, []);

  const load = useCallback(async (showSpinner: boolean) => {
    if (showSpinner) setUsers(null);
    setError(null);
    try {
      setUsers(await getUsers());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load users.");
    }
  }, []);
  useEffect(() => { void load(true); }, [load]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (users ?? []).filter((u) =>
      (!roleFilter || u.user_role === roleFilter)
      && (!statusFilter || u.account_status === statusFilter)
      && (!term || u.full_name.toLowerCase().includes(term) || u.email.toLowerCase().includes(term)
        || (u.contact_number ?? "").toLowerCase().includes(term)));
  }, [users, q, roleFilter, statusFilter]);

  async function confirmAction() {
    if (!pending || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      if (pending.kind === "status") await setUserStatus(pending.user.user_id, pending.status);
      else await setUserRole(pending.user.user_id, pending.role);
      setPending(null);
      await load(false);
    } catch (e) {
      setPending(null);
      setActionError(e instanceof ApiError ? e.message : "The change failed. Please try again.");
      await load(false);
    } finally {
      setBusy(false);
    }
  }

  const adminChange = pending?.kind === "role" && (pending.role === "admin" || pending.user.user_role === "admin");

  return (
    <div className={styles.stack}>
      <div className={styles.toolbar}>
        <input
          className={`${styles.field} ${styles.search}`} placeholder="Search name, email or phone" aria-label="Search users"
          value={q} onChange={(e) => setQ(e.target.value)}
        />
        <select className={styles.field} aria-label="Filter by role" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as UserRole | "")}>
          <option value="">All roles</option>
          {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <select className={styles.field} aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as AccountStatus | "")}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <span className={styles.spacer} />
        <Button icon={UserPlus} onClick={() => setCreating(true)}>Create staff</Button>
      </div>

      {actionError && <p className={styles.err} role="alert">{actionError}</p>}

      <Card flush>
        {error ? <ErrorState message={error} onRetry={() => void load(true)} />
          : !users ? <SkeletonRows rows={6} />
          : users.length === 0 ? <EmptyState>No users found.</EmptyState>
          : shown.length === 0 ? <EmptyState>No users match your filters.</EmptyState>
          : (
            <div className={styles.scroll}>
              <table className={styles.table} style={{ minWidth: 900 }}>
                <thead>
                  <tr><th>Name</th><th>Email</th><th>Phone</th><th>Role</th><th>Status</th><th>Created</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {shown.map((u) => {
                    const self = me !== null && u.user_id.toLowerCase() === me;
                    return (
                      <tr key={u.user_id}>
                        <td className={styles.mono}>{u.full_name} {self && <span className={styles.you}>You</span>}</td>
                        <td>{u.email}</td>
                        <td>{u.contact_number || "—"}</td>
                        <td><span className={styles.tag}>{u.user_role}</span></td>
                        <td><span className={`${styles.tag} ${STATUS_CLASS[u.account_status] ?? ""}`}>{u.account_status}</span></td>
                        <td>{formatDate(u.created_at.slice(0, 10))}</td>
                        <td>
                          <div className={styles.rowActions}>
                            {u.account_status === "active" ? (
                              <Button variant="secondary" size="sm" disabled={self || busy} onClick={() => setPending({ kind: "status", user: u, status: "suspended" })}>Suspend</Button>
                            ) : (
                              <Button variant="secondary" size="sm" disabled={self || busy} onClick={() => setPending({ kind: "status", user: u, status: "active" })}>Activate</Button>
                            )}
                            <select
                              className={styles.field} style={{ height: 36 }} aria-label={`Change role for ${u.full_name}`}
                              value="" disabled={self || busy}
                              onChange={(e) => { if (e.target.value) setPending({ kind: "role", user: u, role: e.target.value as UserRole }); }}
                            >
                              <option value="">Change role…</option>
                              {ROLES.filter((r) => r !== u.user_role).map((r) => <option key={r} value={r}>{r}</option>)}
                            </select>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
      </Card>

      <p className={styles.note}>
        Suspending an account blocks the next sign-in or refresh, but a session that is already signed in can keep working
        until its token expires (up to 1 hour). You cannot suspend or change the role of your own account.
      </p>

      <ConfirmDialog
        open={!!pending}
        title={pending?.kind === "role" ? "Change role?" : pending?.status === "suspended" ? "Suspend account?" : "Activate account?"}
        confirmLabel={pending?.kind === "role" ? "Change role" : pending?.status === "suspended" ? "Suspend" : "Activate"}
        danger={pending?.kind === "status" && pending.status === "suspended"}
        busy={busy}
        onConfirm={() => void confirmAction()}
        onCancel={() => setPending(null)}
      >
        {pending?.kind === "role" ? (
          <p style={{ margin: 0 }}>
            Change <strong>{pending.user.full_name}</strong> from {pending.user.user_role} to <strong>{pending.role}</strong>?
          </p>
        ) : pending ? (
          <>
            <p style={{ margin: 0 }}>
              {pending.status === "suspended" ? "Suspend" : "Activate"} <strong>{pending.user.full_name}</strong>?
            </p>
            {pending.status === "suspended" && (
              <p className={styles.note}>The user is blocked at their next sign-in or refresh; an open session can last up to 1 hour.</p>
            )}
          </>
        ) : null}
        {adminChange && (
          <p className={styles.warn}>
            This {pending?.kind === "role" && pending.role === "admin" ? "grants full administrator access." : "removes administrator access."} Make sure this is intended.
          </p>
        )}
      </ConfirmDialog>

      {creating && <CreateStaffModal onClose={() => setCreating(false)} onCreated={() => load(false)} />}
    </div>
  );
}
