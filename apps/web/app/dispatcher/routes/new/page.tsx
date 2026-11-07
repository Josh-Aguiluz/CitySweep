import { PageStub } from "@/components/ui/PageStub";

export default function Page() {
  return (
    <PageStub
      title="Create Route"
      figmaFrame="Dispatcher / Create Route (steps)"
      todo={[
        "Pick a cluster on the map -> order stops by severity, ties by waiting time",
        "Call POST /api/routes (pgRouting Dijkstra between consecutive stops)",
        "Show the route line + total km; confirm modal; assign driver",
      ]}
    />
  );
}
