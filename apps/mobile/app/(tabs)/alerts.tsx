import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CircleCheck, Clock, Truck, CircleX } from "lucide-react-native";
import { mockNotifications } from "@/lib/mock-data";
import { colors, fonts, radius, status } from "@/theme";

const ICONS = {
  progress: { icon: Truck, ...status.in_progress },
  validation: { icon: Clock, ...status.under_validation },
  resolved: { icon: CircleCheck, ...status.resolved },
  rejected: { icon: CircleX, ...status.rejected },
};

/** Figma: "Notifications" (node 23:495) */
export default function AlertsScreen() {
  // TODO(team): GET /api/notifications, mark as read on tap
  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>Notifications</Text>
        <Text style={styles.subtitle}>Updates on your reports</Text>
      </View>
      <FlatList
        data={mockNotifications}
        keyExtractor={(n) => n.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={<Text style={styles.pull}>Pull down to refresh</Text>}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        renderItem={({ item }) => {
          const k = ICONS[item.kind];
          const Icon = k.icon;
          return (
            <Pressable style={[styles.item, item.unread && styles.itemUnread]}>
              <View style={[styles.icon, { backgroundColor: k.bg }]}><Icon size={18} color={k.fg} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.text}>{item.text}</Text>
                <Text style={styles.time}>{item.time}</Text>
              </View>
              {item.unread && <View style={styles.dot} />}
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
  list: { paddingHorizontal: 20, paddingBottom: 24 },
  item: { flexDirection: "row", gap: 12, padding: 14.8, backgroundColor: colors.surface, borderWidth: 0.8, borderColor: colors.border, borderRadius: radius.lg },
  itemUnread: { backgroundColor: "#f3faf6", borderColor: "#cfe9da" },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  text: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19.5, color: colors.ink },
  time: { fontFamily: fonts.body, fontSize: 12, color: colors.muted, marginTop: 4 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.green, marginTop: 6 },
});
