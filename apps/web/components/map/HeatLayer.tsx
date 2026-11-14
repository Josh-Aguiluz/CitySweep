"use client";

import { useEffect } from "react";
import { useMap } from "react-leaflet";
import type * as Leaflet from "leaflet";

/** [lat, lng, intensity 0..1] */
export type HeatTuple = [number, number, number];

type HeatLayerFactory = (
  points: HeatTuple[],
  options?: { radius?: number; blur?: number; maxZoom?: number; max?: number; minOpacity?: number; gradient?: Record<number, string> },
) => Leaflet.Layer;

/**
 * leaflet.heat is a UMD plugin that expects a global `L`, so Leaflet is imported dynamically,
 * exposed as window.L, and only then is the plugin loaded.
 */
export function HeatLayer({ points }: { points: HeatTuple[] }) {
  const map = useMap();

  useEffect(() => {
    if (points.length === 0) return;
    let cancelled = false;
    let layer: Leaflet.Layer | null = null;

    (async () => {
      const mod = await import("leaflet");
      const L = ((mod as unknown as { default?: typeof Leaflet }).default ?? mod) as typeof Leaflet;
      (window as unknown as { L?: typeof Leaflet }).L = L;
      await import("leaflet.heat");
      if (cancelled) return;
      const factory = (L as unknown as { heatLayer?: HeatLayerFactory }).heatLayer;
      if (!factory) return;
      layer = factory(points, {
        radius: 25,
        blur: 18,
        maxZoom: 17,
        max: 1.0,
        gradient: { 0.2: "#2e9e5b", 0.5: "#d97706", 0.75: "#ea7317", 1.0: "#dc2626" },
      });
      layer.addTo(map);
    })().catch(() => { /* heat layer is optional; the base map still works */ });

    return () => {
      cancelled = true;
      if (layer) map.removeLayer(layer);
    };
  }, [map, points]);

  return null;
}
