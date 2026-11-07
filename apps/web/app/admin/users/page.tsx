import { PageStub } from "@/components/ui/PageStub";

export default function Page() {
  return (
    <PageStub
      title="User Management"
      figmaFrame="Admin / Users"
      todo={[
        "Users table with role + status; Suspend / Activate buttons (PATCH /api/admin/users/:id/status)",
        "Create dispatcher/driver accounts; change roles",
      ]}
    />
  );
}
