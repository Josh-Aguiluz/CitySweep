"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/AsyncState";
import { ApiError, getRoutes } from "@/lib/api";
import { distanceText, formatDateTime } from "@/lib/format";
import { shortId } from "@/lib/mappers";
import type { ApiRoute, RouteStatus } from "@/lib/types";
import styles from "@/components/ui/data.module.css";

const FILTERS: { value: RouteStatus | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "draft", label: "Draft" },
  { value: "dispatched", label: "Dispatched" },
  { value: "completed", label: "Completed" },
];

/** "Dispatcher / Routes & Dispatch": GET /routes (200 newest). */
export default function RoutesPage() {
  const [routes, setRoutes] = useState<ApiRoute[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<RouteStatus | "all">("all");

  const load = useCallback(() => {
    setError(null);
    setRoutes(null);
    getRoutes()
      .then(setRoutes)
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : "Could not load routes."));
  }, []);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => (routes ?? []).filter((r) => filter === "all" || r.status === filter), [routes, filter]);

  return (
    <div className={styles.stack}>
      <div className={styles.toolbar}>
        <div className={styles.chips} role="group" aria-label="Filter by status">
          {FILTERS.map((f) => (
            <button
              key={f.value} type="button" aria-pressed={filter === f.value}
              className={`${styles.chip} ${filter === f.value ? styles.chipActive : ""}`}
              onClick={() => setFilter(f.value)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <span className={styles.spacer} />
        <Button icon={Plus} href="/dispatcher/routes/new">Create Route</Button>
      </div>

      <Card flush>
        {error ? <ErrorState message={error} onRetry={load} />
          : !routes ? <SkeletonRows rows={5} />
          : routes.length === 0 ? (
            <EmptyState>
              <span>No routes yet. Create one from validated reports.</span>
              <Button icon={Plus} href="/dispatcher/routes/new">Create Route</Button>
            </EmptyState>
          )
          : shown.length === 0 ? <EmptyState>No {filter} routes.</EmptyState>
          : (
            <div className={styles.scroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Route</th><th>Driver</th><th>Status</th><th>Stops</th><th>Distance</th><th>Created</th><th />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.route_id}>
                      <td className={styles.mono}>{shortId(r.route_id)}</td>
                      <td className={r.driver_name ? "" : styles.muted}>{r.driver_name ?? "Unassigned"}</td>
                      <td><StatusBadge status={r.status} shape="tag" /></td>
                      <td>{r.stop_count}</td>
                      <td>{distanceText(r.total_distance_km)}</td>
                      <td>{formatDateTime(r.created_at)}</td>
                      <td><Link className={styles.link} href={`/dispatcher/routes/${r.route_id}`}>View</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Card>

      {routes && routes.length >= 200 && (
        <p className={styles.note}>Showing the 200 newest routes. Older routes are not listed.</p>
      )}
    </div>
  );
}
