"use client";

import { useEffect, useMemo } from "react";
import Link from "next/link";
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import { divIcon, latLngBounds } from "leaflet";
import { HeatLayer, type HeatTuple } from "./HeatLayer";
import { DEFAULT_ZOOM, SAPANG_BIABAS_CENTER, SEVERITY_COLOR, type MapSeverity } from "./geo";
import styles from "./map.module.css";

export interface MapCluster {
  id: string;
  lat: number;
  lng: number;
  count: number;
  severity: MapSeverity;
  members: { id: string; label: string }[];
  createRouteHref: string;
  note?: string;
}

export interface MapViewProps {
  /** Explicit container height is required by Leaflet. */
  height: number | string;
  /** false = static preview (no pan/zoom/controls). */
  interactive?: boolean;
  heat?: HeatTuple[];
  clusters?: MapCluster[];
  /** Route line as [lat, lng][]; vertex i is drawn as stop i+1 when `numbered`. */
  line?: [number, number][] | null;
  numbered?: boolean;
  /** Driver PWA: kulay ng bawat numbered stop (same order as `line`). Default is CitySweep green. */
  stopColors?: string[];
  /** Driver PWA: kapag meron nito, tap sa numbered stop = tawag dito (walang popup). */
  onStopClick?: (index: number) => void;
  /** Points to fit the view to; when empty the map stays on the default Sapang Biabas view. */
  fit?: [number, number][];
}

function FitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  const key = JSON.stringify(points);
  useEffect(() => {
    const pts = JSON.parse(key) as [number, number][];
    if (pts.length === 0) return;
    if (pts.length === 1) { map.setView(pts[0], 16); return; }
    map.fitBounds(latLngBounds(pts), { padding: [28, 28], maxZoom: 17 });
  }, [map, key]);
  return null;
}

function clusterIcon(c: MapCluster) {
  const size = Math.round(28 + Math.min(Math.sqrt(c.count) * 6, 36));
  const color = SEVERITY_COLOR[c.severity];
  return divIcon({
    className: "cs-div-icon",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color};opacity:.9;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4);color:#fff;font:700 13px/${size - 4}px sans-serif;text-align:center">${c.count}</div>`,
  });
}

function stopIcon(n: number, color = "#2e9e5b") {
  return divIcon({
    className: "cs-div-icon",
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    html: `<div style="width:26px;height:26px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4);color:#fff;font:700 12px/22px sans-serif;text-align:center">${n}</div>`,
  });
}

/** Leaflet map (client only: load through MapViewDynamic). Reusable by the driver PWA. */
export default function MapView({
  height, interactive = true, heat, clusters, line, numbered, stopColors, onStopClick, fit,
}: MapViewProps) {
  const icons = useMemo(() => (clusters ?? []).map(clusterIcon), [clusters]);
  const stops = useMemo(
    () => (numbered && line ? line.map((_, i) => stopIcon(i + 1, stopColors?.[i])) : []),
    [numbered, line, stopColors],
  );

  return (
    <MapContainer
      center={SAPANG_BIABAS_CENTER}
      zoom={DEFAULT_ZOOM}
      style={{ height, width: "100%", borderRadius: "var(--r-md)", zIndex: 0 }}
      zoomControl={interactive}
      dragging={interactive}
      scrollWheelZoom={interactive}
      doubleClickZoom={interactive}
      touchZoom={interactive}
      boxZoom={interactive}
      keyboard={interactive}
    >
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        maxZoom={19}
      />
      <FitBounds points={fit ?? []} />
      {heat && heat.length > 0 && <HeatLayer points={heat} />}

      {line && line.length >= 2 && <Polyline positions={line} pathOptions={{ color: "#2e9e5b", weight: 4, opacity: 0.85 }} />}
      {line && stops.map((icon, i) => (
        <Marker
          key={i}
          position={line[i]}
          icon={icon}
          interactive={interactive}
          title={`Stop ${i + 1}`}
          eventHandlers={onStopClick ? { click: () => onStopClick(i) } : undefined}
        >
          {!onStopClick && <Popup>Stop {i + 1}</Popup>}
        </Marker>
      ))}

      {(clusters ?? []).map((c, i) => (
        <Marker key={c.id} position={[c.lat, c.lng]} icon={icons[i]} interactive={interactive}>
          <Popup>
            <div className={styles.popup}>
              <div className={styles.popupTitle}>{c.count} report{c.count === 1 ? "" : "s"}</div>
              <div className={styles.popupMeta}>Highest severity: {c.severity}</div>
              <div className={styles.members}>
                {c.members.map((m) => (
                  <Link key={m.id} href={`/dispatcher/reports/${m.id}`} className={styles.member}>{m.label}</Link>
                ))}
              </div>
              <Link href={c.createRouteHref} className={styles.popupBtn}>Create route from cluster</Link>
              {c.note && <div className={styles.popupNote}>{c.note}</div>}
            </div>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
