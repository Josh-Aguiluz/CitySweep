"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Card, SectionTitle } from "@/components/ui/Card";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/AsyncState";
import { MapView, type MapCluster } from "@/components/map/MapViewDynamic";
import { heatIntensity, maxSeverity, SEVERITY_COLOR, type MapSeverity } from "@/components/map/geo";
import { ApiError, getClusters, getHeatmap, getReports } from "@/lib/api";
import { shortId } from "@/lib/mappers";
import type { ApiReport, ClusterRow, HeatPoint } from "@/lib/types";
import styles from "@/components/ui/data.module.css";

const EPS_PRESETS = [25, 50, 100, 200];
const MAX_ROUTE_STOPS = 50;

const msg = (r: PromiseRejectedResult, fallback: string) => (r.reason instanceof ApiError ? r.reason.message : fallback);

function buildClusters(rows: ClusterRow[], reports: ApiReport[]): { clusters: MapCluster[]; dropped: number } {
  const byId = new Map(reports.map((r) => [r.report_id, r]));
  const groups = new Map<string, ApiReport[]>();
  let dropped = 0;
  for (const row of rows) {
    const rep = byId.get(row.report_id);
    if (!rep || !Number.isFinite(rep.latitude) || !Number.isFinite(rep.longitude)) { dropped++; continue; }
    // cluster_id null (noise) cannot happen with minpoints 1, but keep such a report as its own group
    const key = row.cluster_id == null ? `solo-${row.report_id}` : `c-${row.cluster_id}`;
    const g = groups.get(key);
    if (g) g.push(rep); else groups.set(key, [rep]);
  }
  const clusters: MapCluster[] = [];
  for (const [key, members] of groups) {
    let sev: MapSeverity = "unassessed";
    let lat = 0;
    let lng = 0;
    for (const m of members) {
      sev = maxSeverity(sev, m.dispatcher_verified_severity ?? m.ai_severity_level);
      lat += m.latitude;
      lng += m.longitude;
    }
    const ids = members.map((m) => m.report_id);
    const routeIds = ids.slice(0, MAX_ROUTE_STOPS);
    clusters.push({
      id: key,
      lat: lat / members.length,
      lng: lng / members.length,
      count: members.length,
      severity: sev,
      members: members.map((m) => ({ id: m.report_id, label: shortId(m.report_id) })),
      createRouteHref: `/dispatcher/routes/new?ids=${routeIds.join(",")}`,
      note: ids.length > MAX_ROUTE_STOPS ? `A route holds at most ${MAX_ROUTE_STOPS} stops; only the first ${MAX_ROUTE_STOPS} reports are preselected.` : undefined,
    });
  }
  return { clusters, dropped };
}

/** "Dispatcher / Map & Heatmap": GET /reports/heatmap, /reports/clusters, /reports?status=validated. */
export default function DispatcherMapPage() {
  const [loading, setLoading] = useState(true);
  const [heat, setHeat] = useState<HeatPoint[]>([]);
  const [heatErr, setHeatErr] = useState<string | null>(null);
  const [rows, setRows] = useState<ClusterRow[]>([]);
  const [clusterErr, setClusterErr] = useState<string | null>(null);
  const [reports, setReports] = useState<ApiReport[]>([]);
  const [reportsErr, setReportsErr] = useState<string | null>(null);
  const [eps, setEps] = useState(50);
  const [showHeat, setShowHeat] = useState(true);
  const [showClusters, setShowClusters] = useState(true);
  const epsRef = useRef(eps);
  const seq = useRef(0);

  const loadAll = useCallback(() => {
    const my = ++seq.current;
    setLoading(true);
    Promise.allSettled([getHeatmap(), getClusters(epsRef.current), getReports("validated")]).then(([h, c, r]) => {
      if (my !== seq.current) return;
      if (h.status === "fulfilled") { setHeat(h.value); setHeatErr(null); } else setHeatErr(msg(h, "Could not load the heatmap."));
      if (c.status === "fulfilled") { setRows(c.value); setClusterErr(null); } else setClusterErr(msg(c, "Could not load clusters."));
      if (r.status === "fulfilled") { setReports(r.value); setReportsErr(null); } else setReportsErr(msg(r, "Could not load validated reports."));
      setLoading(false);
    });
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  function changeEps(next: number) {
    if (next === eps) return;
    setEps(next);
    epsRef.current = next;
    const my = ++seq.current;
    getClusters(next)
      .then((v) => { if (my === seq.current) { setRows(v); setClusterErr(null); } })
      .catch((e: unknown) => { if (my === seq.current) setClusterErr(e instanceof ApiError ? e.message : "Could not load clusters."); });
  }

  const heatTuples = useMemo(
    () => heat.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)).map((p): [number, number, number] => [p.lat, p.lng, heatIntensity(p.severity)]),
    [heat],
  );
  const { clusters, dropped } = useMemo(() => buildClusters(rows, reports), [rows, reports]);
  const fit = useMemo(
    () => [
      ...heatTuples.map((p): [number, number] => [p[0], p[1]]),
      ...reports.filter((r) => Number.isFinite(r.latitude) && Number.isFinite(r.longitude)).map((r): [number, number] => [r.latitude, r.longitude]),
    ],
    [heatTuples, reports],
  );

  const nothing = !loading && !heatErr && !clusterErr && !reportsErr && heat.length === 0 && rows.length === 0;
  const clusterLayerOn = showClusters && !clusterErr && !reportsErr;

  return (
    <div className={styles.stack}>
      <Card>
        <SectionTitle title="Map & Heatmap" />
        <div className={styles.cardPad}>
          <div className={styles.toolbar}>
            <label className={styles.checkLabel}>
              <input type="checkbox" checked={showHeat} onChange={(e) => setShowHeat(e.target.checked)} /> Heatmap
            </label>
            <label className={styles.checkLabel}>
              <input type="checkbox" checked={showClusters} onChange={(e) => setShowClusters(e.target.checked)} /> Clusters
            </label>
            <span className={styles.spacer} />
            <span className={styles.muted} id="eps-label">Cluster radius</span>
            <div className={styles.chips} role="group" aria-labelledby="eps-label">
              {EPS_PRESETS.map((v) => (
                <button
                  key={v} type="button" aria-pressed={eps === v}
                  className={`${styles.chip} ${eps === v ? styles.chipActive : ""}`}
                  onClick={() => changeEps(v)}
                >
                  {v} m
                </button>
              ))}
            </div>
          </div>

          {heatErr && <ErrorState message={`Heatmap: ${heatErr}`} onRetry={loadAll} />}
          {clusterErr && <ErrorState message={`Clusters: ${clusterErr}`} onRetry={loadAll} />}
          {reportsErr && <ErrorState message={`Validated reports (needed for cluster positions): ${reportsErr}`} onRetry={loadAll} />}

          {loading ? <Skeleton height={520} /> : (
            <div className={styles.mapBox}>
              <MapView
                height={520}
                heat={showHeat && !heatErr ? heatTuples : []}
                clusters={clusterLayerOn ? clusters : []}
                fit={fit}
              />
            </div>
          )}

          {nothing && <EmptyState>No validated or in-progress reports to show on the map yet.</EmptyState>}

          <div className={styles.legend}>
            <span className={styles.legendItem}>Heat: <span className={styles.heatBar} /> low to high severity</span>
            {(["high", "medium", "low", "unassessed"] as const).map((s) => (
              <span key={s} className={styles.legendItem}>
                <span className={styles.swatch} style={{ background: SEVERITY_COLOR[s] }} /> Cluster, highest severity: {s}
              </span>
            ))}
          </div>
          <p className={styles.note}>
            The heatmap shows reports that are validated, assigned or in progress from the last 30 days. Clusters show
            validated reports only (the ones that can still be added to a new route), grouped within {eps} m of each other,
            so the two layers cover different sets. Circle size is the number of reports; click a circle for details.
            Heat intensity is derived from severity (high 1.0, medium 0.6, low 0.3, unassessed 0.4).
          </p>
          {dropped > 0 && (
            <p className={styles.warn}>
              {dropped} clustered report{dropped === 1 ? " is" : "s are"} missing from the 200 newest validated reports and is not drawn.
            </p>
          )}
          {!loading && !clusterErr && !reportsErr && reports.length >= 200 && (
            <p className={styles.note}>Only the 200 newest validated reports are available for cluster positions.</p>
          )}
        </div>
      </Card>
    </div>
  );
}
