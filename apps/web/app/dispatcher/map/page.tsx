import { PageStub } from "@/components/ui/PageStub";

export default function Page() {
  return (
    <PageStub
      title="Map & Heatmap"
      figmaFrame="Dispatcher / Map & Heatmap"
      todo={[
        "Leaflet + OpenStreetMap tiles, load with next/dynamic (ssr:false)",
        "Heat layer from GET /api/reports/heatmap (validated + unresolved only)",
        "Cluster view from GET /api/reports/clusters; Sapang Biabas boundary polygon",
      ]}
    />
  );
}
