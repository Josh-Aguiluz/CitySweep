import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Camera, ChevronRight, MapPin } from "lucide-react-native";
import { ReportCard } from "@/components/ReportCard";
import { mockMyReports, mockUser } from "@/lib/mock-data";
import { colors, fonts, radius, shadow } from "@/theme";

/** Figma: "HOME PAGE" (node 22:321) */
export default function HomeScreen() {
  // TODO(team): replace mock data with GET /api/reports/mine
  const reports = mockMyReports;
  const count = (s: string[]) => reports.filter((r) => s.includes(r.status)).length;
  const stats = [
    { value: count(["submitted", "under_validation", "validated"]), label: "Pending", color: "#64748b" },
    { value: count(["assigned", "in_progress"]), label: "In Progress", color: "#ea7317" },
    { value: count(["resolved"]), label: "Resolved", color: colors.green },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={styles.hero}>
          <View style={{ flex: 1 }}>
            <Text style={styles.hello}>Hello,</Text>
            <Text style={styles.name}>{mockUser.firstName}</Text>
            <View style={styles.locRow}>
              <MapPin size={13} color="rgba(255,255,255,0.8)" />
              <Text style={styles.loc}>Barangay Sapang Biabas, Mabalacat City</Text>
            </View>
          </View>
          <Pressable style={styles.avatar} onPress={() => router.push("/(tabs)/profile")}>
            <Text style={styles.avatarText}>{mockUser.firstName[0]}</Text>
          </Pressable>
        </View>

        <View style={styles.cta}>
          <Pressable style={styles.ctaCard} onPress={() => router.push("/report/photo")}>
            <View style={styles.ctaIcon}><Camera size={28} color="#fff" /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.ctaTitle}>Report Waste</Text>
              <Text style={styles.ctaSub}>Snap a photo and pin the location</Text>
            </View>
            <ChevronRight size={20} color={colors.ink} />
          </Pressable>
        </View>

        <View style={styles.stats}>
          {stats.map((s) => (
            <View key={s.label} style={styles.stat}>
              <Text style={[styles.statValue, { color: s.color }]}>{s.value}</Text>
              <Text style={styles.statLabel}>{s.label}</Text>
            </View>
          ))}
        </View>

        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>Recent Reports</Text>
          <Pressable onPress={() => router.push("/(tabs)/reports")}><Text style={styles.seeAll}>See All</Text></Pressable>
        </View>
        <View style={styles.list}>
          {reports.slice(0, 3).map((r) => (
            <ReportCard key={r.id} report={r} onPress={() => router.push(`/reports/${r.id}`)} />
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.green },
  hero: { backgroundColor: colors.green, paddingHorizontal: 20, paddingTop: 24, paddingBottom: 48, flexDirection: "row", alignItems: "center" },
  hello: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: "rgba(255,255,255,0.85)" },
  name: { fontFamily: fonts.heading, fontSize: 24, lineHeight: 36, color: "#fff" },
  locRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  loc: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: "rgba(255,255,255,0.8)" },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: fonts.heading, fontSize: 18, color: "#fff" },
  cta: { backgroundColor: colors.bg, paddingHorizontal: 20 },
  ctaCard: {
    marginTop: -16, flexDirection: "row", alignItems: "center", gap: 16, padding: 16,
    backgroundColor: colors.surface, borderRadius: radius.xl, ...shadow.card,
  },
  ctaIcon: { width: 56, height: 56, borderRadius: 16, backgroundColor: colors.green, alignItems: "center", justifyContent: "center" },
  ctaTitle: { fontFamily: fonts.heading, fontSize: 17, lineHeight: 25.5, color: colors.ink },
  ctaSub: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19.5, color: colors.muted },
  stats: { flexDirection: "row", gap: 12, paddingHorizontal: 20, paddingTop: 20, backgroundColor: colors.bg },
  stat: { flex: 1, alignItems: "center", padding: 12, backgroundColor: colors.surface, borderWidth: 0.8, borderColor: colors.border, borderRadius: radius.lg },
  statValue: { fontFamily: fonts.heading, fontSize: 22, lineHeight: 33 },
  statLabel: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: colors.muted },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20, paddingTop: 24, backgroundColor: colors.bg },
  sectionTitle: { fontFamily: fonts.heading, fontSize: 17, lineHeight: 25.5, color: colors.ink },
  seeAll: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.green },
  list: { gap: 12, paddingHorizontal: 20, paddingTop: 12, backgroundColor: colors.bg, minHeight: 400 },
});
