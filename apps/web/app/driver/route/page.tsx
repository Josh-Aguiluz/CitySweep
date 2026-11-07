import { PageStub } from "@/components/ui/PageStub";

export default function DriverRoutePage() {
  return (
    <PageStub
      title="Route Map"
      figmaFrame="Driver / Route Map"
      todo={[
        "Leaflet map with the route line and numbered stops (no live GPS tracking — delimitation)",
        "Stop list; tap a stop to open /driver/stops/[id]",
      ]}
    />
  );
}
