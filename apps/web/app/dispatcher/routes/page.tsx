import { PageStub } from "@/components/ui/PageStub";

export default function Page() {
  return (
    <PageStub
      title="Routes & Dispatch"
      figmaFrame="Dispatcher / Routes & Dispatch"
      todo={[
        "List routes (draft / dispatched / completed)",
        "Create Route button -> /dispatcher/routes/new",
        "Assign driver (POST /api/routes/:id/assign)",
      ]}
    />
  );
}
