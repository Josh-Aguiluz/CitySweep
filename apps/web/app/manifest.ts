import type { MetadataRoute } from "next";

// Makes /driver installable as a PWA on the driver's phone (manuscript: Driver PWA).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CitySweep Driver",
    short_name: "CitySweep",
    start_url: "/driver",
    display: "standalone",
    background_color: "#f7f9f7",
    theme_color: "#2e9e5b",
    icons: [{ src: "/images/logo.png", sizes: "83x83", type: "image/png" }],
  };
}
