import { PageStub } from "@/components/ui/PageStub";

export default function Page() {
  return (
    <PageStub
      title="Audit Logs"
      figmaFrame="Admin / Audit Logs"
      todo={[
        "Table from GET /api/admin/audit-logs with filters",
      ]}
    />
  );
}
