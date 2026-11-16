"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Card, SectionTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/AsyncState";
import { MapView } from "@/components/map/MapViewDynamic";
import { ApiError, assignRoute, getDrivers, getRoute } from "@/lib/api";
import { distanceText, formatDateTime } from "@/lib/format";
import { parseRouteLine, shortId } from "@/lib/mappers";
import { CATEGORY_LABEL, SEVERITY_LABEL } from "@/lib/types";
import type { ApiDriver, ApiRoute, ApiRouteDetail, StopStatus } from "@/lib/types";
import styles from "@/components/ui/data.module.css";

function AssignCard({ route, onChanged }: { route: ApiRoute; onChanged: () => Promise<void> }) {
  const [drivers, setDrivers] = useState<ApiDriver[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [driverId, setDriverId] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadDrivers = useCallback(() => {
    setError(null);
    setDrivers(null);
    getDrivers()
      .then(setDrivers)
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : "Could not load drivers."));
  }, []);
  useEffect(() => { loadDrivers(); }, [loadDrivers]);

  const chosen = drivers?.find((d) => d.user_id === driverId) ?? null;

  async function submit() {
    if (submitting || !chosen) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await assignRoute(route.route_id, chosen.user_id);
      setConfirmOpen(false);
      await onChanged(); // route is no longer a draft, so this card unmounts
      setSubmitting(false);
    } catch (e) {
      setConfirmOpen(false);
      setFormError(e instanceof ApiError ? e.message : "Could not assign the driver. Please try again.");
      if (e instanceof ApiError && e.status === 409) await onChanged();
      loadDrivers();
      setDriverId("");
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <SectionTitle title="Assign Driver" />
      <div className={styles.cardPad} style={{ paddingInline: 0, paddingBottom: 0 }}>
        {error ? <ErrorState message={error} onRetry={loadDrivers} />
          : !drivers ? <SkeletonRows rows={1} />
          : drivers.length === 0 ? <EmptyState>No active drivers are available.</EmptyState>
          : (
            <>
              <select
                className={styles.field} aria-label="Driver" value={driverId} disabled={submitting}
                onChange={(e) => setDriverId(e.target.value)}
              >
                <option value="" disabled>Select a driver</option>
                {drivers.map((d) => (
                  <option key={d.user_id} value={d.user_id}>
                    {d.full_name}{d.has_active_route ? " (on a route)" : ""}
                  </option>
                ))}
              </select>
              {chosen?.has_active_route && (
                <p className={styles.warn}>{chosen.full_name} already has an active route. Assigning another is allowed but not recommended.</p>
              )}
              <div>
                <Button disabled={!chosen || submitting} onClick={() => setConfirmOpen(true)}>Assign Driver</Button>
              </div>
            </>
          )}
        {formError && <p className={styles.err} role="alert">{formError}</p>}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Assign this route?"
        confirmLabel="Assign Driver"
        busy={submitting}
        onConfirm={() => void submit()}
        onCancel={() => setConfirmOpen(false)}
      >
        <p style={{ margin: 0 }}>
          Assign route {shortId(route.route_id)} to <strong>{chosen?.full_name}</strong>? The route will be dispatched.
        </p>
        {chosen?.has_active_route && (
          <p className={styles.warn}>This driver is already on an active route. The server does not block this; confirm only if it is intended.</p>
        )}
      </ConfirmDialog>
    </Card>
  );
}

// Label at kulay ng bawat stop status (gamit yung existing na tag styles para walang bagong CSS).
const STOP_STATUS: Record<StopStatus, { label: string; tag: string }> = {
  pending: { label: "Pending", tag: "" },
  arrived: { label: "Arrived", tag: styles.tagSuspended },
  collected: { label: "Collected", tag: styles.tagActive },
  skipped: { label: "Skipped", tag: styles.tagDeactivated },
};

/** Route detail: kinukuha na sa GET /routes/:id, kaya kasama na yung mga stop at progress nila. */
export default function RouteDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [route, setRoute] = useState<ApiRouteDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (showSpinner: boolean) => {
    if (showSpinner) { setRoute(null); setLoaded(false); }
    setError(null);
    setNotFound(false);
    try {
      setRoute(await getRoute(String(id)));
    } catch (e) {
      // 404 = walang ganung route, 400 = hindi valid na uuid yung nasa URL. Pareho lang "not found" sa user.
      if (e instanceof ApiError && (e.status === 404 || e.status === 400)) { setRoute(null); setNotFound(true); }
      else setError(e instanceof ApiError ? e.message : "Could not load this route.");
    } finally {
      setLoaded(true);
    }
  }, [id]);
  useEffect(() => { void load(true); }, [load]);

  const line = useMemo(() => parseRouteLine(route?.route_geojson ?? null), [route]);

  const back = <Link href="/dispatcher/routes" className={styles.link}><ArrowLeft size={15} style={{ verticalAlign: -2 }} /> Back to Routes</Link>;

  if (error && !route) return <div className={styles.stack}>{back}<Card><ErrorState message={error} onRetry={() => void load(true)} /></Card></div>;
  if (!loaded) return <div className={styles.stack}>{back}<Card flush><SkeletonRows rows={5} height={48} /></Card></div>;
  if (notFound || !route) {
    return (
      <div className={styles.stack}>
        {back}
        <Card><EmptyState>Route not found.</EmptyState></Card>
      </div>
    );
  }

  // Bilang ng stops per status para sa progress line sa taas ng table.
  const count = (s: StopStatus) => route.stops.filter((x) => x.stop_status === s).length;
  const total = route.stops.length;
  const done = count("collected") + count("skipped");

  return (
    <div className={`${styles.stack} ${styles.narrow}`}>
      {back}
      {error && <Card><ErrorState message={error} onRetry={() => void load(false)} /></Card>}

      <Card>
        <SectionTitle title={`Route ${shortId(route.route_id)}`} />
        <dl className={styles.dl} style={{ marginTop: 12 }}>
          <dt>Route ID</dt><dd>{route.route_id}</dd>
          <dt>Status</dt><dd><StatusBadge status={route.status} shape="tag" /></dd>
          <dt>Driver</dt><dd>{route.driver_name ?? "Unassigned"}</dd>
          <dt>Assignment</dt><dd>{route.assignment_status ?? "—"}</dd>
          <dt>Stops</dt><dd>{route.stop_count}</dd>
          <dt>Progress</dt><dd>{done} of {total} stops done</dd>
          <dt>Distance</dt><dd>{distanceText(route.total_distance_km)}</dd>
          <dt>Created</dt><dd>{formatDateTime(route.created_at)}</dd>
        </dl>
      </Card>

      <Card>
        <SectionTitle title="Route map" />
        <div className={styles.cardPad} style={{ paddingInline: 0, paddingBottom: 0 }}>
          <div className={styles.mapBox}>
            <MapView height={380} line={line} numbered fit={line ?? []} />
          </div>
          {!line && (
            <p className={styles.note}>
              {route.stop_count < 2 ? "A route with fewer than 2 stops has no line to draw." : "The route line could not be read."}
            </p>
          )}
          <p className={styles.note}>
            The line is a straight-line estimate between stops in the order chosen by the server, not a road route.
            Numbers mark stops in that order (same numbers as the Stops table below).
          </p>
        </div>
      </Card>

      <Card flush>
        <div className={styles.pad}>
          <SectionTitle title="Stops" />
          <p className={styles.note} style={{ marginTop: 8 }}>
            {done} of {total} done ({count("collected")} collected, {count("skipped")} skipped, {count("arrived")} arrived, {count("pending")} pending).
            {route.status !== "draft" && " Reload the page to see the driver's latest updates."}
          </p>
        </div>
        {total === 0 ? <EmptyState>This route has no stops.</EmptyState> : (
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr><th>#</th><th>Report</th><th>Category</th><th>Severity</th><th>Landmark</th><th>Stop status</th></tr>
              </thead>
              <tbody>
                {route.stops.map((s) => (
                  <tr key={s.stop_id}>
                    <td className={styles.mono}>{s.stop_sequence}</td>
                    <td><Link className={styles.link} href={`/dispatcher/reports/${s.report_id}`}>{shortId(s.report_id)}</Link></td>
                    <td>{CATEGORY_LABEL[s.category] ?? s.category}</td>
                    <td>{SEVERITY_LABEL[s.severity ?? "unassessed"] ?? "Unassessed"}</td>
                    <td className={styles.muted}>{s.landmark || "—"}</td>
                    <td><span className={`${styles.tag} ${STOP_STATUS[s.stop_status]?.tag ?? ""}`}>{STOP_STATUS[s.stop_status]?.label ?? s.stop_status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {route.status === "draft" && <AssignCard route={route} onChanged={() => load(false)} />}
    </div>
  );
}
