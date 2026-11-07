import { PageStub } from "@/components/ui/PageStub";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PageStub
      title={`Report #${id}`}
      figmaFrame="Dispatcher / Report Review"
      todo={[
        "Photo gallery + map pin + citizen details (only when necessary — RBAC)",
        "AI severity + confidence (or 'Unassessed'); dispatcher confirms/overrides severity",
        "Validate / Reject / Mark duplicate -> PATCH /api/reports/:id/review",
        "Status history timeline (tbl_report_status_history)",
      ]}
    />
  );
}
