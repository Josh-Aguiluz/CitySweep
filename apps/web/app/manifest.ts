import type { MetadataRoute } from "next";

// Makes /driver installable as a PWA on the driver's phone (manuscript: Driver PWA).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CitySweep Driver",
    short_name: "CitySweep",
    id: "/driver",
    start_url: "/driver",
    // "/" yung scope kasi kasama sa flow ng driver yung /login (doon siya napupunta kapag walang session).
    scope: "/",
    display: "standalone",
    background_color: "#f7f9f7",
    theme_color: "#2e9e5b",
    // Kailangan ng Chrome ng 192px at 512px na icon bago lumabas yung "Install app".
    // Pinalaki lang ang mga ito mula sa 83px na logo, kaya medyo malabo. TODO(team): palitan ng
    // maayos na export galing Figma (same filenames).
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/images/logo.png", sizes: "83x83", type: "image/png" },
    ],
  };
}
