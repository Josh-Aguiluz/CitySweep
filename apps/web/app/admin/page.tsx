import { PageStub } from "@/components/ui/PageStub";

export default function Page() {
  return (
    <PageStub
      title="Admin Dashboard"
      figmaFrame="Admin / Dashboard"
      todo={[
        "KPI cards (users, reports, active routes)",
        "Recent audit log entries",
      ]}
    />
  );
}
