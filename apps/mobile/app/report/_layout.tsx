import { Stack } from "expo-router";
import { colors } from "@/theme";

// 4-step report flow: photo -> location -> details -> review -> success
export default function ReportFlowLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
