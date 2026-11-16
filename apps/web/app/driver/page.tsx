// SPDX-License-Identifier: HAU
"use client";

import Link from "next/link";
import { ChevronRight, Map as MapIcon, RefreshCw, Truck } from "lucide-react";
import { ErrorState, Skeleton } from "@/components/ui/AsyncState";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { StopBadge } from "@/components/driver/StopBadge";
import { isDone, stopName } from "@/components/driver/stops";
import { useDriverRoute } from "@/components/driver/useDriverRoute";
import styles from "@/components/driver/driver.module.css";
import { getUser } from "@/lib/api";
import { shortId } from "@/lib/mappers";
import { CATEGORY_LABEL } from "@/lib/types";

/** Driver Home: yung assigned route ng driver ngayon (status, ilang stops, total km). */
export default function DriverHomePage() {
  const { route, loading, error, reload } = useDriverRoute();
  const firstName = getUser()?.fullName.split(" ")[0] ?? "Driver";

  const stops = route?.stops ?? [];
  const done = stops.filter(isDone).length;
  // Next stop = unang stop (ayon sa stop order) na hindi pa collected o skipped.
  const next = stops.find((s) => !isDone(s));
  const km = route?.total_distance_km == null ? NaN : Number(route.total_distance_km);

  return (
    <>
      <header className={styles.header}>
        <h1 className={styles.title}>Hi, {firstName}</h1>
        <p className={styles.subtitle}>Here is your collection route for today.</p>
      </header>

      {loading && (
        <div aria-busy="true" aria-label="Loading your route" style={{ display: "grid", gap: 12 }}>
          <Skeleton height={190} />
          <Skeleton height={68} />
        </div>
      )}

      {!loading && error && <ErrorState message={error} onRetry={reload} />}

      {/* Empty state: walang open na assignment (wala pang na-assign, o tapos na yung route). */}
      {!loading && !error && !route && (
        <div className={styles.empty}>
          <div className={styles.emptyIcon}><Truck size={28} /></div>
          <h2 className={styles.emptyTitle}>No assigned route</h2>
          <p className={styles.muted}>
            You have no route to collect right now. When the dispatcher assigns one to you, it will show up here.
          </p>
          <Button variant="secondary" icon={RefreshCw} onClick={reload}>Check again</Button>
        </div>
      )}

      {!loading && !error && route && (
        <>
          <section className={styles.card} aria-label="Assigned route">
            <div className={styles.cardHead}>
              <h2 className={styles.cardTitle}>Route {shortId(route.route_id)}</h2>
              {/* "assigned" hanggang wala pang nagagalaw na stop, tapos "in_progress" na. */}
              <StatusBadge status={route.assignment_status === "assigned" ? "assigned" : "in_progress"} />
            </div>

            <div className={styles.stats}>
              <div className={styles.stat}>
                <div className={styles.statValue}>{stops.length}</div>
                <div className={styles.statLabel}>Stops</div>
              </div>
              <div className={styles.stat}>
                <div className={styles.statValue}>{done}/{stops.length}</div>
                <div className={styles.statLabel}>Done</div>
              </div>
              <div className={styles.stat}>
                <div className={styles.statValue}>{Number.isFinite(km) ? km.toFixed(1) : "—"}</div>
                <div className={styles.statLabel}>Total km</div>
              </div>
            </div>

            <div
              className={styles.progress}
              role="progressbar"
              aria-label="Stops done"
              aria-valuemin={0}
              aria-valuemax={stops.length}
              aria-valuenow={done}
            >
              <div className={styles.progressFill} style={{ width: `${stops.length ? (done / stops.length) * 100 : 0}%` }} />
            </div>
            {/* Straight line lang yung distance galing sa server (walang road network), kaya estimate ito. */}
            <p className={styles.muted}>Distance is a straight-line estimate between stops.</p>

            <Button href="/driver/route" icon={MapIcon} block>Open route map</Button>
          </section>

          {next && (
            <section style={{ display: "grid", gap: 8 }}>
              <h2 className={styles.cardTitle}>Next stop</h2>
              <Link href={`/driver/stops/${next.stop_id}`} className={styles.stopRow}>
                <span className={styles.stopNum} style={{ background: "var(--cs-green)" }}>{next.stop_sequence}</span>
                <span className={styles.stopText}>
                  <span className={styles.stopName}>{stopName(next)}</span>
                  <span className={styles.muted}>{CATEGORY_LABEL[next.category]}</span>
                </span>
                <StopBadge status={next.stop_status} />
                <ChevronRight size={18} color="var(--cs-muted)" />
              </Link>
            </section>
          )}
        </>
      )}
    </>
  );
}
