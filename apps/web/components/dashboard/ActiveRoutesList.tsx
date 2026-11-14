import Link from "next/link";
import { Truck } from "lucide-react";
import type { RouteRow } from "@/lib/types";
import { shortId } from "@/lib/mappers";
import { StatusBadge } from "@/components/ui/StatusBadge";
import styles from "./dashboard.module.css";

export function ActiveRoutesList({ routes }: { routes: RouteRow[] }) {
  return (
    <div className={styles.routeList}>
      {routes.map((r) => (
        <Link key={r.id} href={`/dispatcher/routes/${r.id}`} className={styles.routeRow}>
          <span className={styles.routeIcon}><Truck size={18} strokeWidth={2} /></span>
          <span className={styles.routeInfo}>
            <span className={styles.routeId}>{shortId(r.id)}</span>
            <span className={styles.routeDriver}>{r.driverName}</span>
          </span>
          <span className={styles.routeMeta}>
            <StatusBadge status={r.status} shape="tag" />
            <span className={styles.routeStops}>{r.stops} stops</span>
          </span>
        </Link>
      ))}
    </div>
  );
}
