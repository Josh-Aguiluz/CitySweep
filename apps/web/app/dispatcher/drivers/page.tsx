"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/AsyncState";
import { ApiError, getDrivers, getRoutes } from "@/lib/api";
import { shortId } from "@/lib/mappers";
import type { ApiDriver, ApiRoute } from "@/lib/types";
import styles from "@/components/ui/data.module.css";

/** "Dispatcher / Drivers": GET /drivers joined client-side with GET /routes (kasama na yung done/total stops). */
export default function DriversPage() {
  const [drivers, setDrivers] = useState<ApiDriver[] | null>(null);
  const [routes, setRoutes] = useState<ApiRoute[]>([]);
  const [routesFailed, setRoutesFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    setDrivers(null);
    setRoutesFailed(false);
    Promise.allSettled([getDrivers(), getRoutes()]).then(([d, r]) => {
      if (d.status === "rejected") {
        setError(d.reason instanceof ApiError ? d.reason.message : "Could not load drivers.");
        return;
      }
      setDrivers(d.value);
      if (r.status === "fulfilled") setRoutes(r.value);
      else { setRoutes([]); setRoutesFailed(true); }
    });
  }, []);
  useEffect(() => { load(); }, [load]);

  const activeRoute = (driverId: string) =>
    routes.find((r) => r.driver_id === driverId && r.assignment_status !== null && r.assignment_status !== "completed");

  return (
    <div className={styles.stack}>
      <Card flush>
        {error ? <ErrorState message={error} onRetry={load} />
          : !drivers ? <SkeletonRows rows={4} />
          : drivers.length === 0 ? <EmptyState>No active drivers. Create driver accounts in the admin console.</EmptyState>
          : (
            <div className={styles.scroll}>
              <table className={styles.table}>
                <thead>
                  <tr><th>Driver</th><th>Phone</th><th>Availability</th><th>Active route</th><th>Progress</th></tr>
                </thead>
                <tbody>
                  {drivers.map((d) => {
                    const route = activeRoute(d.user_id);
                    return (
                      <tr key={d.user_id}>
                        <td className={styles.mono}>{d.full_name}</td>
                        <td>{d.contact_number || "—"}</td>
                        <td>
                          <span className={`${styles.tag} ${d.has_active_route ? styles.tagSuspended : styles.tagActive}`}>
                            {d.has_active_route ? "On route" : "Available"}
                          </span>
                        </td>
                        <td>
                          {route ? (
                            <Link className={styles.link} href={`/dispatcher/routes/${route.route_id}`}>Route {shortId(route.route_id)}</Link>
                          ) : d.has_active_route ? (
                            <span className={styles.muted}>{routesFailed ? "Route list unavailable" : "Not in the 200 newest routes"}</span>
                          ) : "—"}
                        </td>
                        {/* done = collected + skipped, galing sa done_stop_count ng GET /routes */}
                        <td>{route ? `${route.done_stop_count ?? 0}/${route.stop_count} stops done` : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
      </Card>
      {routesFailed && <p className={styles.warn}>Could not load routes, so active route links are unavailable.</p>}
      <p className={styles.note}>Only active driver accounts are listed. Progress counts collected and skipped stops; open the route to see each stop.</p>
    </div>
  );
}
