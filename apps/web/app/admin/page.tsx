// SPDX-License-Identifier: HAU
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ClipboardList, Clock, Route, Truck, Users } from "lucide-react";
import { Card, SectionTitle } from "@/components/ui/Card";
import { KpiCard } from "@/components/ui/KpiCard";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/AsyncState";
import { ApiError, getAuditLogs, getStats, getUsers } from "@/lib/api";
import { actionLabel, entityLabel } from "@/lib/auditLabels";
import { formatDateTime } from "@/lib/format";
import type { AccountStatus, ApiAuditLog, ApiStats, ApiUser, UserRole } from "@/lib/types";
import dash from "@/components/dashboard/dashboard.module.css";
import styles from "@/components/ui/data.module.css";

const ROLES: UserRole[] = ["citizen", "dispatcher", "driver", "admin"];
const STATUSES: AccountStatus[] = ["active", "suspended", "deactivated"];
const LATEST_LOGS = 8;

interface DashboardData { stats: ApiStats; users: ApiUser[]; logs: ApiAuditLog[]; }

/** "Admin / Dashboard". Data: GET /stats, /admin/users, /admin/audit-logs. */
export default function AdminDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    setData(null);
    Promise.all([getStats(), getUsers(), getAuditLogs()])
      .then(([stats, users, logs]) => setData({ stats, users, logs }))
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : "Could not load the dashboard."));
  }, []);
  useEffect(() => { load(); }, [load]);

  // Walang "user counts" endpoint, kaya dito na lang natin binibilang galing sa GET /admin/users.
  const counts = useMemo(() => {
    const table = new Map<string, number>();
    for (const u of data?.users ?? []) {
      const key = `${u.user_role}|${u.account_status}`;
      table.set(key, (table.get(key) ?? 0) + 1);
    }
    return (role: UserRole, status: AccountStatus) => table.get(`${role}|${status}`) ?? 0;
  }, [data]);

  if (error) return <Card><ErrorState message={error} onRetry={load} /></Card>;

  const s = data?.stats;
  const val = (v: number | undefined) => (data ? v ?? 0 : "…");
  const rowTotal = (role: UserRole) => STATUSES.reduce((sum, st) => sum + counts(role, st), 0);
  const colTotal = (status: AccountStatus) => ROLES.reduce((sum, r) => sum + counts(r, status), 0);

  return (
    <>
      <div className={dash.kpiGrid}>
        <KpiCard icon={Users} value={val(data?.users.length)} label="Total Users" tone="#6366f1" />
        <KpiCard icon={ClipboardList} value={val(s?.total_reports)} label="Total Reports" tone="#2e9e5b" />
        <KpiCard icon={Clock} value={val(s?.awaiting_review)} label="Awaiting Review" tone="#d97706" />
        <KpiCard icon={Route} value={val(s?.routesByStatus.dispatched)} label="Active Routes" tone="#0d9488" />
        <KpiCard icon={Truck} value={val(s?.active_drivers)} label="Active Drivers" tone="#2e9e5b" />
      </div>

      <div className={dash.stack}>
        <Card flush>
          <div className={dash.cardHead}>
            <SectionTitle title="Users by Role and Status" action={{ label: "Manage users", href: "/admin/users" }} />
          </div>
          {!data ? <SkeletonRows rows={4} />
            : data.users.length === 0 ? <EmptyState>No users found.</EmptyState>
            : (
              <div className={styles.scroll}>
                <table className={styles.table} style={{ minWidth: 520 }}>
                  <thead>
                    <tr><th>Role</th><th>Active</th><th>Suspended</th><th>Deactivated</th><th>Total</th></tr>
                  </thead>
                  <tbody>
                    {ROLES.map((role) => (
                      <tr key={role}>
                        <td><span className={styles.tag}>{role}</span></td>
                        {STATUSES.map((st) => <td key={st}>{counts(role, st)}</td>)}
                        <td className={styles.mono}>{rowTotal(role)}</td>
                      </tr>
                    ))}
                    <tr>
                      <td className={styles.mono}>All roles</td>
                      {STATUSES.map((st) => <td key={st} className={styles.mono}>{colTotal(st)}</td>)}
                      <td className={styles.mono}>{data.users.length}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
        </Card>

        <Card flush>
          <div className={dash.cardHead}>
            <SectionTitle title="Latest Audit Log Entries" action={{ label: "View all", href: "/admin/audit-logs" }} />
          </div>
          {!data ? <SkeletonRows rows={4} />
            : data.logs.length === 0 ? <EmptyState>No audit entries yet.</EmptyState>
            : (
              <div className={styles.scroll}>
                <table className={styles.table} style={{ minWidth: 520 }}>
                  <thead>
                    <tr><th>Time</th><th>Actor</th><th>Action</th><th>Entity type</th></tr>
                  </thead>
                  <tbody>
                    {data.logs.slice(0, LATEST_LOGS).map((l) => (
                      <tr key={l.audit_id}>
                        <td className={styles.muted}>{formatDateTime(l.logged_at)}</td>
                        <td>{l.full_name || "—"}</td>
                        <td>{actionLabel(l.action)}</td>
                        <td>{entityLabel(l.entity_type)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
        </Card>
      </div>
    </>
  );
}
