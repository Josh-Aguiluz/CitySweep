// SPDX-License-Identifier: HAU
"use client";

import { useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Truck } from "lucide-react";
import { ErrorState, Skeleton } from "@/components/ui/AsyncState";
import { Button } from "@/components/ui/Button";
import { MapView } from "@/components/map/MapViewDynamic";
import { StopBadge } from "@/components/driver/StopBadge";
import { STOP_COLOR, stopName } from "@/components/driver/stops";
import { useDriverRoute } from "@/components/driver/useDriverRoute";
import styles from "@/components/driver/driver.module.css";
import { CATEGORY_LABEL } from "@/lib/types";

/**
 * Route map: numbered stops + route line, ayon sa stop order.
 * Walang live GPS tracking dito (delimitation sa manuscript), yung planned route lang ang ipinapakita.
 */
export default function DriverRoutePage() {
  const router = useRouter();
  const { route, loading, error, reload } = useDriverRoute();

  // Naka-sort na by stop_sequence galing sa server, pero sino-sort pa rin natin para sigurado na
  // tugma yung number sa map (vertex i = stop i+1) sa listahan sa baba.
  const stops = useMemo(
    () => [...(route?.stops ?? [])].sort((a, b) => a.stop_sequence - b.stop_sequence),
    [route],
  );
  // Leaflet = [lat, lng]. Straight line lang din yung route_geometry sa server (dumadaan sa bawat stop),
  // kaya pareho lang ito ng line na yun pero sigurado tayong naka-align sa stop numbers.
  const line = useMemo<[number, number][]>(() => stops.map((s) => [s.latitude, s.longitude]), [stops]);
  const colors = useMemo(() => stops.map((s) => STOP_COLOR[s.stop_status]), [stops]);
  const openStop = useCallback(
    (i: number) => { if (stops[i]) router.push(`/driver/stops/${stops[i].stop_id}`); },
    [router, stops],
  );

  return (
    <>
      <header className={styles.header}>
        <h1 className={styles.title}>Route map</h1>
        <p className={styles.subtitle}>Tap a numbered stop to open its details.</p>
      </header>

      {loading && (
        <div aria-busy="true" aria-label="Loading route map" style={{ display: "grid", gap: 12 }}>
          <Skeleton height={320} />
          <Skeleton height={68} />
          <Skeleton height={68} />
        </div>
      )}

      {!loading && error && <ErrorState message={error} onRetry={reload} />}

      {!loading && !error && !route && (
        <div className={styles.empty}>
          <div className={styles.emptyIcon}><Truck size={28} /></div>
          <h2 className={styles.emptyTitle}>No assigned route</h2>
          <p className={styles.muted}>There is no route to show on the map yet.</p>
          <Button variant="secondary" href="/driver">Back to Home</Button>
        </div>
      )}

      {!loading && !error && route && (
        <>
          <MapView height={320} line={line} numbered stopColors={colors} onStopClick={openStop} fit={line} />

          <section aria-label="Stops in order" className={styles.stopList}>
            {stops.map((s) => (
              <Link key={s.stop_id} href={`/driver/stops/${s.stop_id}`} className={styles.stopRow}>
                <span className={styles.stopNum} style={{ background: STOP_COLOR[s.stop_status] }}>{s.stop_sequence}</span>
                <span className={styles.stopText}>
                  <span className={styles.stopName}>{stopName(s)}</span>
                  <span className={styles.muted}>{CATEGORY_LABEL[s.category]}</span>
                </span>
                <StopBadge status={s.stop_status} />
                <ChevronRight size={18} color="var(--cs-muted)" />
              </Link>
            ))}
          </section>
        </>
      )}
    </>
  );
}
