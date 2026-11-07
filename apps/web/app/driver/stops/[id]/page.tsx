import { PageStub } from "@/components/ui/PageStub";

export default async function DriverStopPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PageStub
      title={`Stop ${id}`}
      figmaFrame="Driver / Stop Detail + Confirm modal"
      todo={[
        "Photo, landmark, coordinates, severity",
        "Buttons: Arrived / Collected / Skipped -> PATCH /api/driver/stops/:id",
        "'Confirm collection?' modal (as in Figma)",
      ]}
    />
  );
}
