import { PageStub } from "@/components/ui/PageStub";

export default function Page() {
  return (
    <PageStub
      title="My Activity"
      figmaFrame="Dispatcher / My Activity"
      todo={[
        "Dispatcher's own audit-log entries (limited view per RBAC Table 4)",
      ]}
    />
  );
}
