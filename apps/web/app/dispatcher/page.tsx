"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CircleCheck, ClipboardList, Clock, Flame, Route, Timer, TrendingUp } from "lucide-react";
import { Card, SectionTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { KpiCard } from "@/components/ui/KpiCard";
import { EmptyState, ErrorState, Skeleton, SkeletonRows } from "@/components/ui/AsyncState";
import { RecentReportsTable } from "@/components/dashboard/RecentReportsTable";
import { MapView } from "@/components/map/MapViewDynamic";
import { heatIntensity } from "@/components/map/geo";
import { ActiveRoutesList } from "@/components/dashboard/ActiveRoutesList";
import { ApiError, getHeatmap, getReports, getRoutes, getStats } from "@/lib/api";
import { toReportRow } from "@/lib/mappers";
import type { ApiStats, RouteRow, WasteReportRow } from "@/lib/types";
import styles from "@/components/dashboard/dashboard.module.css";

interface DashboardData { stats: ApiStats; recent: WasteReportRow[]; routes: RouteRow[]; }

/** Figma: "Dispatcher / Dashboard" (node 47:1159). Data: GET /stats, /reports, /routes. */
export default function DispatcherDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [heat, setHeat] = useState<[number, number, number][] | null>(null);
  const [heatError, setHeatError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    setData(null);
    setHeat(null);
    setHeatError(null);
    // Heatmap failures must not hide the KPIs, so it is fetched independently
    getHeatmap()
      .then((pts) => setHeat(pts
        .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
        .map((p): [number, number, number] => [p.lat, p.lng, heatIntensity(p.severity)])))
      .catch((e: unknown) => setHeatError(e instanceof ApiError ? e.message : "Could not load the heatmap."));
    Promise.all([getStats(), getReports(), getRoutes()])
      .then(([stats, reports, routes]) => setData({
        stats,
        recent: reports.slice(0, 6).map(toReportRow),
        routes: routes
          .filter((r) => r.status === "dispatched" || r.status === "draft")
          .map((r) => ({
            id: r.route_id,
            driverName: r.driver_name ?? "Unassigned",
            status: r.status,
            stops: r.stop_count,
          })),
      }))
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : "Could not load the dashboard."));
  }, []);

  useEffect(() => { load(); }, [load]);

  const heatFit = useMemo(() => (heat ?? []).map((p): [number, number] => [p[0], p[1]]), [heat]);

  if (error) return <Card><ErrorState message={error} onRetry={load} /></Card>;

  const s = data?.stats;
  const avg = s?.avg_resolution_hours == null ? null : Number(s.avg_resolution_hours);
  const val = (v: number | undefined) => (s ? v ?? 0 : "…");

  return (
    <>
      <div className={styles.kpiGrid}>
        <KpiCard icon={ClipboardList} value={val(s?.reports_today)} label="Reports Today" tone="#2e9e5b" />
        <KpiCard
          icon={Clock}
          value={val((s?.reportsByStatus.submitted ?? 0) + (s?.reportsByStatus.under_validation ?? 0))}
          label="Pending Validation" tone="#d97706"
        />
        <KpiCard icon={Route} value={val(s?.routesByStatus.dispatched)} label="Active Routes" tone="#6366f1" />
        <KpiCard icon={TrendingUp} value={val(s?.reportsByStatus.resolved)} label="Resolved" tone="#2e9e5b" />
        <KpiCard
          icon={Timer}
          value={!s ? "…" : avg != null && Number.isFinite(avg) ? `${Math.round(avg * 10) / 10}h` : "—"}
          label="Avg. Resolution" tone="#0d9488"
        />
      </div>

      <div className={styles.stack}>
        <Card flush>
          <div className={styles.cardHead}>
            <SectionTitle title="Recent Reports" action={{ label: "View all", href: "/dispatcher/reports" }} />
          </div>
          {!data ? <SkeletonRows rows={4} />
            : data.recent.length === 0 ? <EmptyState>No reports yet.</EmptyState>
            : <RecentReportsTable rows={data.recent} />}
        </Card>

        <Card>
          <SectionTitle title="Heatmap Preview" action={{ label: "Open", href: "/dispatcher/map" }} />
          {heatError ? (
            <p className={styles.inlineMsg} role="alert">Heatmap unavailable: {heatError}</p>
          ) : !heat ? (
            <div style={{ marginTop: 12 }}><Skeleton height={160} /></div>
          ) : (
            <>
              <div className={styles.mapPreview}>
                <MapView height={160} interactive={false} heat={heat} fit={heatFit} />
              </div>
              {heat.length === 0 && <p className={styles.inlineMsg}>No active reports in the last 30 days.</p>}
              <div className={styles.legend}>
                <span>Low</span>
                <span className={styles.legendBar} />
                <span>High</span>
              </div>
            </>
          )}
        </Card>

        <Card>
          <SectionTitle title="Active Routes" action={{ label: "All routes", href: "/dispatcher/routes" }} />
          {!data ? <Skeleton height={56} />
            : data.routes.length === 0 ? <EmptyState>No active routes.</EmptyState>
            : <ActiveRoutesList routes={data.routes} />}
        </Card>
      </div>

      <div className={styles.actions}>
        <Button icon={CircleCheck} href="/dispatcher/reports?status=submitted">Review Pending Reports</Button>
        <Button icon={Route} variant="secondary" href="/dispatcher/routes/new">Create Route</Button>
        <Button icon={Flame} variant="secondary" href="/dispatcher/map">View Heatmap</Button>
      </div>
    </>
  );
}
