import { useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { ReportCard } from "@/components/ReportCard";
import { mockMyReports } from "@/lib/mock-data";
import { colors, fonts, radius } from "@/theme";

const FILTERS = ["All", "Active", "Resolved"] as const;
type Filter = (typeof FILTERS)[number];

/** Figma: "Reports Page" (node 22:543) */
export default function MyReportsScreen() {
  const [filter, setFilter] = useState<Filter>("All");
  const [refreshing, setRefreshing] = useState(false);

  const data = mockMyReports.filter((r) =>
    filter === "All" ? true : filter === "Resolved" ? r.status === "resolved" : !["resolved", "rejected", "duplicate"].includes(r.status),
  );

  async function onRefresh() {
    setRefreshing(true);
    // TODO(team): refetch GET /api/reports/mine
    setTimeout(() => setRefreshing(false), 600);
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>My Reports</Text>
        <Text style={styles.subtitle}>Only your own reports are shown here</Text>
      </View>
      <View style={styles.segment}>
        {FILTERS.map((f) => (
          <Pressable key={f} style={[styles.segBtn, filter === f && styles.segBtnActive]} onPress={() => setFilter(f)}>
            <Text style={[styles.segText, filter === f && styles.segTextActive]}>{f}</Text>
          </Pressable>
        ))}
      </View>
      <FlatList
        data={data}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={<Text style={styles.pull}>Pull down to refresh</Text>}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.green} />}
        renderItem={({ item }) => <ReportCard report={item} onPress={() => router.push(`/reports/${item.id}`)} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 },
  title: { fontFamily: fonts.heading, fontSize: 24, lineHeight: 36, color: colors.ink },
  subtitle: { fontFamily: fonts.body, fontSize: 13, lineHeight: 20, color: colors.muted },
  segment: { flexDirection: "row", marginHorizontal: 20, padding: 4, backgroundColor: colors.subtle, borderRadius: radius.md },
  segBtn: { flex: 1, height: 41, alignItems: "center", justifyContent: "center", borderRadius: 10 },
  segBtnActive: { backgroundColor: colors.surface, shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  segText: { fontFamily: fonts.headingSemi, fontSize: 14, color: colors.muted },
  segTextActive: { color: colors.green },
  pull: { textAlign: "center", fontFamily: fonts.body, fontSize: 12, color: colors.muted, marginBottom: 12 },
  list: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24 },
});
