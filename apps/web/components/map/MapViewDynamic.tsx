"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/AsyncState";
import type { MapViewProps } from "./MapView";

/** Leaflet touches `window`, so the map is only ever loaded in the browser. */
const MapViewClient = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => <Skeleton height={200} />,
});

export function MapView(props: MapViewProps) {
  return <MapViewClient {...props} />;
}
export type { MapCluster, MapViewProps } from "./MapView";
