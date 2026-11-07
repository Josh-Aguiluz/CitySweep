import { PageStub } from "@/components/ui/PageStub";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PageStub
      title={`Route #${id}`}
      figmaFrame="Dispatcher / Route Detail"
      todo={["Leaflet map with the route LINESTRING and numbered stops", "Stop list with status; dispatcher can correct driver updates (oversight)"]}
    />
  );
}
