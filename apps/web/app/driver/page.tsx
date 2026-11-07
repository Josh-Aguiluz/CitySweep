import { PageStub } from "@/components/ui/PageStub";

export default function DriverHomePage() {
  return (
    <PageStub
      title="Driver — Today's Route"
      figmaFrame="Driver / Home (row 1, right side)"
      todo={[
        "Header with driver name + assigned route card (#R-204, stops, km)",
        "Fetch GET /api/driver/route",
        "Bottom tab bar: Home, Route, Alerts, Profile (same style as the citizen app)",
      ]}
    />
  );
}
