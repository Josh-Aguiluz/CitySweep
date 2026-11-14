// SPDX-License-Identifier: HAU
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { CircleAlert, CircleCheck, WifiOff } from "lucide-react-native";
import { PendingReports } from "@/components/PendingReports";
import { PrimaryButton } from "@/components/PrimaryButton";
import { colors, fonts } from "@/theme";

type Result = "submitted" | "offline" | "failed";

// Tatlong pwedeng mangyari pagka-submit, at dapat totoo yung ipinapakita natin:
// submitted = nasa server na talaga, offline = walang net kaya naka-queue, failed = may net pero pumalya.
const COPY: Record<Result, { title: string; body: string }> = {
  submitted: {
    title: "Report Submitted!",
    body: "Thank you! The barangay will review your report. You'll get a notification when its status changes.",
  },
  offline: {
    title: "Saved Offline",
    body: "No connection right now. Your report is saved on this phone and will be sent automatically once you're back online.",
  },
  failed: {
    title: "Saved, Not Sent Yet",
    body: "Your report is saved on this phone, but sending it didn't work. You can retry below, and the app will also try again automatically.",
  },
};

/** Figma: "Report Submitted!" and "Saved Offline" screens (row 1, after Submit Report). */
export default function SuccessScreen() {
  // `offline=1` yung lumang param, tinatanggap pa rin para hindi masira yung mga lumang link.
  const params = useLocalSearchParams<{ result?: string; offline?: string }>();
  const result: Result =
    params.result === "offline" || params.result === "failed"
      ? params.result
      : params.offline === "1"
        ? "offline"
        : "submitted";
  const sent = result === "submitted";
  const Icon = sent ? CircleCheck : result === "offline" ? WifiOff : CircleAlert;
  const iconColor = sent ? colors.green : result === "offline" ? "#64748b" : "#b42318";
  const iconBg = sent ? colors.greenSoft : result === "offline" ? "#eef1f5" : "#fdecea";

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.center}>
        <View style={[styles.iconWrap, { backgroundColor: iconBg }]}>
          <Icon size={40} color={iconColor} />
        </View>
        <Text style={styles.title}>{COPY[result].title}</Text>
        <Text style={styles.body}>{COPY[result].body}</Text>
        {/* TODO(team): show the real report number (#CS-xxxx) returned by the API */}
        {/* Lahat ng report na hindi pa naipapadala, with status (queued / syncing / failed) */}
        <PendingReports />
      </ScrollView>
      <View style={styles.footer}>
        <PrimaryButton title={sent ? "View My Reports" : "Back to Home"} onPress={() => router.replace(sent ? "/(tabs)/reports" : "/(tabs)")} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  center: { flexGrow: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32, paddingVertical: 24 },
  iconWrap: { width: 88, height: 88, borderRadius: 44, backgroundColor: colors.greenSoft, alignItems: "center", justifyContent: "center", marginBottom: 20 },
  title: { fontFamily: fonts.heading, fontSize: 24, lineHeight: 36, color: colors.ink, textAlign: "center" },
  body: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: colors.muted, textAlign: "center", marginTop: 8 },
  footer: { padding: 20 },
});
