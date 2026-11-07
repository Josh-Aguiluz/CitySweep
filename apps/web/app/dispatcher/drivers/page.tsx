import { PageStub } from "@/components/ui/PageStub";

export default function Page() {
  return (
    <PageStub
      title="Drivers"
      figmaFrame="Dispatcher / Drivers"
      todo={[
        "Driver cards with current assignment and progress",
        "Fetch drivers (needs a GET endpoint for users with role=driver)",
      ]}
    />
  );
}
