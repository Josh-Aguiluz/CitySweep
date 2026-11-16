// SPDX-License-Identifier: HAU
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CircleCheck, Clock, Truck, CircleX } from "lucide-react-native";
import { EmptyState, ErrorState, LoadingState, StaleBanner } from "@/components/ScreenState";
import { timeAgo } from "@/lib/format";
import { fetchNotifications, markNotificationRead, type AppNotification } from "@/lib/notifications";
import { useApiData } from "@/lib/useApiData";
import { colors, fonts, radius, status } from "@/theme";

const ICONS = {
  progress: { icon: Truck, ...status.in_progress },
  validation: { icon: Clock, ...status.under_validation },
  resolved: { icon: CircleCheck, ...status.resolved },
  rejected: { icon: CircleX, ...status.rejected },
};

/**
 * Iisa lang yung `type` na galing sa server ("status_update"), kaya sa message na lang natin
 * hinuhulaan kung anong icon ang bagay (hal. "...is now Resolved").
 */
function kindOf(message: string): keyof typeof ICONS {
  const text = message.toLowerCase();
  if (text.includes("resolved")) return "resolved";
  if (text.includes("rejected") || text.includes("duplicate")) return "rejected";
  if (text.includes("in progress") || text.includes("assigned")) return "progress";
  return "validation";
}

/** Figma: "Notifications" (node 23:495) */
export default function AlertsScreen() {
  const { data, setData, error, loading, refreshing, reload, refresh, retry } = useApiData(fetchNotifications);

  async function onPress(item: AppNotification) {
    if (item.isRead) return;
    // Markahan agad sa screen para mabilis tingnan, tapos saka sabihan yung server.
    setData((list) => list && list.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
    try {
      await markNotificationRead(item.id);
    } catch {
      reload(); // hindi na-save sa server, kaya ibalik yung totoong state
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>Notifications</Text>
        <Text style={styles.subtitle}>Updates on your reports</Text>
      </View>
      <FlatList
        data={data ?? []}
        keyExtractor={(n) => n.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View>
            <Text style={styles.pull}>Pull down to refresh</Text>
            {error && data && <View style={styles.banner}><StaleBanner message={error} /></View>}
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <LoadingState label="Loading notifications…" />
          ) : !data ? (
            <ErrorState message={error ?? "Could not load notifications."} onRetry={retry} />
          ) : (
            <EmptyState title="No notifications yet" text="You'll get an update here whenever the status of your report changes." />
          )
        }
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.green} colors={[colors.green]} />}
        renderItem={({ item }) => {
          const k = ICONS[kindOf(item.message)];
          const Icon = k.icon;
          return (
            <Pressable
              style={[styles.item, !item.isRead && styles.itemUnread]}
              onPress={() => onPress(item)}
              accessibilityRole="button"
              accessibilityLabel={item.isRead ? item.message : `Unread. ${item.message}. Tap to mark as read.`}
            >
              <View style={[styles.icon, { backgroundColor: k.bg }]}><Icon size={18} color={k.fg} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.text}>{item.message}</Text>
                <Text style={styles.time}>{timeAgo(item.sentAt)}</Text>
              </View>
              {!item.isRead && <View style={styles.dot} />}
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 },
  title: { fontFamily: fonts.heading, fontSize: 24, lineHeight: 36, color: colors.ink },
  subtitle: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  pull: { textAlign: "center", fontFamily: fonts.body, fontSize: 12, color: colors.muted, marginBottom: 12 },
  banner: { marginBottom: 12 },
  list: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 24 },
  item: { flexDirection: "row", gap: 12, padding: 14.8, backgroundColor: colors.surface, borderWidth: 0.8, borderColor: colors.border, borderRadius: radius.lg },
  itemUnread: { backgroundColor: "#f3faf6", borderColor: "#cfe9da" },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  text: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19.5, color: colors.ink },
  time: { fontFamily: fonts.body, fontSize: 12, color: colors.muted, marginTop: 4 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.green, marginTop: 6 },
});
