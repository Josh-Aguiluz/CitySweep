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
import { ApiError, assignRoute, getDrivers, getRoutes } from "@/lib/api";
import { distanceText, formatDateTime } from "@/lib/format";
import { parseRouteLine, shortId } from "@/lib/mappers";
import type { ApiDriver, ApiRoute } from "@/lib/types";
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

/** Route detail. The API has no GET /routes/:id, so the route is looked up in GET /routes. */
export default function RouteDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [routes, setRoutes] = useState<ApiRoute[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (showSpinner: boolean) => {
    if (showSpinner) setRoutes(null);
    setError(null);
    try {
      setRoutes(await getRoutes());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load this route.");
    }
  }, []);
  useEffect(() => { void load(true); }, [load]);

  const route = useMemo(() => routes?.find((r) => r.route_id.toLowerCase() === String(id).toLowerCase()) ?? null, [routes, id]);
  const line = useMemo(() => parseRouteLine(route?.route_geojson ?? null), [route]);

  const back = <Link href="/dispatcher/routes" className={styles.link}><ArrowLeft size={15} style={{ verticalAlign: -2 }} /> Back to Routes</Link>;

  if (error && !routes) return <div className={styles.stack}>{back}<Card><ErrorState message={error} onRetry={() => void load(true)} /></Card></div>;
  if (!routes) return <div className={styles.stack}>{back}<Card flush><SkeletonRows rows={5} height={48} /></Card></div>;
  if (!route) {
    return (
      <div className={styles.stack}>
        {back}
        <Card><EmptyState>Route not found. It may be older than the 200 newest routes.</EmptyState></Card>
      </div>
    );
  }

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
            Numbers mark stops in that order. Per-stop details (report, status) are not available from the API, so none are shown here.
          </p>
        </div>
      </Card>

      {route.status === "draft" && <AssignCard route={route} onChanged={() => load(false)} />}
    </div>
  );
}
