// SPDX-License-Identifier: HAU
import { useEffect, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { ConnectivityPill } from "@/components/ConnectivityPill";
import { PendingReports } from "@/components/PendingReports";
import { ReportCard } from "@/components/ReportCard";
import { EmptyState, ErrorState, LoadingState, StaleBanner } from "@/components/ScreenState";
import { getMyReports } from "@/lib/api";
import { getQueue, subscribeQueue } from "@/lib/offlineQueue";
import { useApiData } from "@/lib/useApiData";
import { colors, fonts, radius } from "@/theme";

const FILTERS = ["All", "Active", "Resolved"] as const;
type Filter = (typeof FILTERS)[number];

const EMPTY_TEXT: Record<Filter, { title: string; text: string }> = {
  All: { title: "No reports yet", text: "Reports you submit will show up here." },
  Active: { title: "No active reports", text: "Reports that are still being handled will show up here." },
  Resolved: { title: "No resolved reports yet", text: "Reports show up here once the waste is collected." },
};

/** Figma: "Reports Page" (node 22:543) */
export default function MyReportsScreen() {
  const [filter, setFilter] = useState<Filter>("All");
  const { data, error, loading, refreshing, reload, refresh, retry } = useApiData(getMyReports);

  // Kapag nabawasan yung offline queue, ibig sabihin may report na kaka-send lang.
  // I-reload yung list para lumabas agad siya dito.
  const queueLength = useRef<number | null>(null);
  useEffect(() => {
    getQueue().then((q) => { queueLength.current ??= q.length; }).catch(() => {});
    return subscribeQueue((q) => {
      if (queueLength.current !== null && q.length < queueLength.current) reload();
      queueLength.current = q.length;
    });
  }, [reload]);

  const shown = (data ?? []).filter((r) =>
    filter === "All" ? true : filter === "Resolved" ? r.status === "resolved" : !["resolved", "rejected", "duplicate"].includes(r.status),
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>My Reports</Text>
          <ConnectivityPill />
        </View>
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
        data={shown}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View>
            {/* Mga report na nasa phone pa lang (queued / syncing / failed). Wala ito kapag empty yung queue. */}
            <PendingReports />
            <Text style={styles.pull}>Pull down to refresh</Text>
            {error && data && <View style={styles.banner}><StaleBanner message={error} /></View>}
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <LoadingState label="Loading your reports…" />
          ) : !data ? (
            <ErrorState message={error ?? "Could not load your reports."} onRetry={retry} />
          ) : (
            <EmptyState {...EMPTY_TEXT[filter]} />
          )
        }
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.green} colors={[colors.green]} />}
        renderItem={({ item }) => <ReportCard report={item} onPress={() => router.push(`/reports/${item.id}`)} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  title: { fontFamily: fonts.heading, fontSize: 24, lineHeight: 36, color: colors.ink },
  subtitle: { fontFamily: fonts.body, fontSize: 13, lineHeight: 20, color: colors.muted },
  segment: { flexDirection: "row", marginHorizontal: 20, padding: 4, backgroundColor: colors.subtle, borderRadius: radius.md },
  segBtn: { flex: 1, height: 41, alignItems: "center", justifyContent: "center", borderRadius: 10 },
  segBtnActive: { backgroundColor: colors.surface, shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  segText: { fontFamily: fonts.headingSemi, fontSize: 14, color: colors.muted },
  segTextActive: { color: colors.green },
  pull: { textAlign: "center", fontFamily: fonts.body, fontSize: 12, color: colors.muted, marginTop: 16, marginBottom: 12 },
  banner: { marginBottom: 12 },
  list: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 24 },
});
