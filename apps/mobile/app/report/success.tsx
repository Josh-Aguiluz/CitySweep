import { StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { CircleCheck, WifiOff } from "lucide-react-native";
import { PrimaryButton } from "@/components/PrimaryButton";
import { colors, fonts } from "@/theme";

/** Figma: "Report Submitted!" and "Saved Offline" screens (row 1, after Submit Report). */
export default function SuccessScreen() {
  const { offline } = useLocalSearchParams<{ offline?: string }>();
  const isOffline = offline === "1";
  const Icon = isOffline ? WifiOff : CircleCheck;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.center}>
        <View style={[styles.iconWrap, isOffline && { backgroundColor: "#eef1f5" }]}>
          <Icon size={40} color={isOffline ? "#64748b" : colors.green} />
        </View>
        <Text style={styles.title}>{isOffline ? "Saved Offline" : "Report Submitted!"}</Text>
        <Text style={styles.body}>
          {isOffline
            ? "No connection right now. Your report is saved on this phone and will be sent automatically once you're back online."
            : "Thank you! The barangay will review your report. You'll get a notification when its status changes."}
        </Text>
        {/* TODO(team): show the real report number (#CS-xxxx) returned by the API */}
      </View>
      <View style={styles.footer}>
        <PrimaryButton title={isOffline ? "Back to Home" : "View My Reports"} onPress={() => router.replace(isOffline ? "/(tabs)" : "/(tabs)/reports")} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32 },
  iconWrap: { width: 88, height: 88, borderRadius: 44, backgroundColor: colors.greenSoft, alignItems: "center", justifyContent: "center", marginBottom: 20 },
  title: { fontFamily: fonts.heading, fontSize: 24, lineHeight: 36, color: colors.ink, textAlign: "center" },
  body: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: colors.muted, textAlign: "center", marginTop: 8 },
  footer: { padding: 20 },
});
