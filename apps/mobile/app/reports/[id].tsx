import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronLeft, MapPin } from "lucide-react-native";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDate, mockMyReports } from "@/lib/mock-data";
import { CATEGORY_LABEL } from "@/lib/types";
import { colors, fonts, radius } from "@/theme";

/**
 * Figma: "Report Details" (node 39:7) — photo header, title, status, timeline.
 * PARTLY BUILT: header + summary only. TODO(team): status timeline from tbl_report_status_history,
 * mini map, photo carousel. Fetch GET /api/reports/:id (endpoint not written yet).
 */
export default function ReportDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const report = mockMyReports.find((r) => r.id === id);
  if (!report) return null;

  return (
    <SafeAreaView style={styles.safe} edges={["bottom"]}>
      <ScrollView>
        <View>
          <Image source={report.thumbnail} style={styles.hero} />
          <SafeAreaView edges={["top"]} style={styles.backWrap}>
            <Pressable style={styles.back} onPress={() => router.back()}><ChevronLeft size={22} color={colors.ink} /></Pressable>
          </SafeAreaView>
        </View>
        <View style={styles.sheet}>
          <View style={styles.titleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{CATEGORY_LABEL[report.category]}</Text>
              <Text style={styles.meta}>#{report.id} · {formatDate(report.submittedAt)}</Text>
            </View>
            <StatusBadge status={report.status} />
          </View>
          <View style={styles.locRow}>
            <MapPin size={14} color={colors.muted} />
            <Text style={styles.meta}>{report.landmark}</Text>
          </View>
          <Text style={styles.section}>Status Timeline</Text>
          <Text style={styles.meta}>Not built yet — see CHECKLIST.md</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  hero: { width: "100%", height: 256, backgroundColor: colors.subtle },
  backWrap: { position: "absolute", left: 16, top: 0 },
  back: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center", marginTop: 8 },
  sheet: { marginTop: -20, backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: 20 },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  title: { fontFamily: fonts.heading, fontSize: 22, lineHeight: 33, color: colors.ink },
  meta: { fontFamily: fonts.body, fontSize: 13, lineHeight: 20, color: colors.muted },
  locRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 8 },
  section: { fontFamily: fonts.heading, fontSize: 16, color: colors.ink, marginTop: 24, marginBottom: 6 },
});
