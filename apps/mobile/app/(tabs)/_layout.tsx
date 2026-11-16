// SPDX-License-Identifier: HAU
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Tabs, router } from "expo-router";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Bell, Camera, ClipboardList, House, User, type LucideIcon } from "lucide-react-native";
import { fetchNotifications, useUnreadCount } from "@/lib/notifications";
import { colors, fonts } from "@/theme";

const UNREAD_POLL_MS = 60_000;

const TABS: Record<string, { label: string; icon: LucideIcon }> = {
  index: { label: "Home", icon: House },
  reports: { label: "My Reports", icon: ClipboardList },
  alerts: { label: "Alerts", icon: Bell },
  profile: { label: "Profile", icon: User },
};

/** "BottomTabBar" from Figma: 4 tabs + raised green Report button in the middle. */
function BottomTabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const unread = useUnreadCount();

  // Kinukuha yung unread count pag-open ng tabs, tuwing lilipat ng tab, at every 60 seconds.
  // Kapag nag-fail (hal. walang net), hayaan lang; yung dating count muna ang naka-display.
  useEffect(() => {
    const check = () => { fetchNotifications().catch(() => {}); };
    check();
    const timer = setInterval(check, UNREAD_POLL_MS);
    return () => clearInterval(timer);
  }, [state.index]);

  const renderTab = (routeName: string) => {
    const index = state.routes.findIndex((r) => r.name === routeName);
    const focused = state.index === index;
    const { label, icon: Icon } = TABS[routeName];
    const color = focused ? colors.green : colors.muted;
    return (
      <Pressable key={routeName} style={styles.tab} onPress={() => navigation.navigate(routeName)}>
        <View>
          <Icon size={24} color={color} strokeWidth={1.8} />
          {routeName === "alerts" && unread > 0 && (
            <View style={styles.badge}><Text style={styles.badgeText}>{unread > 9 ? "9+" : unread}</Text></View>
          )}
        </View>
        <Text style={[styles.label, { color }]}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 4) }]}>
      {renderTab("index")}
      {renderTab("reports")}
      <View style={styles.tab}>
        <Pressable style={styles.fab} onPress={() => router.push("/report/photo")} accessibilityLabel="Report Waste">
          <Camera size={26} color="#fff" />
        </Pressable>
        <Text style={[styles.label, styles.fabLabel]}>Report</Text>
      </View>
      {renderTab("alerts")}
      {renderTab("profile")}
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <BottomTabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="reports" />
      <Tabs.Screen name="alerts" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row", alignItems: "flex-end", paddingHorizontal: 8, paddingTop: 4,
    backgroundColor: "rgba(255,255,255,0.97)", borderTopWidth: 0.8, borderTopColor: colors.border,
  },
  tab: { flex: 1, alignItems: "center", gap: 4, paddingVertical: 8 },
  label: { fontFamily: fonts.headingSemi, fontSize: 11, lineHeight: 16.5 },
  badge: {
    position: "absolute", top: -6, left: 16, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4,
    backgroundColor: colors.danger, alignItems: "center", justifyContent: "center",
  },
  badgeText: { fontFamily: "Inter_700Bold", fontSize: 10, color: "#fff" },
  fab: {
    width: 56, height: 56, marginTop: -28, borderRadius: 16, backgroundColor: colors.green,
    alignItems: "center", justifyContent: "center", borderWidth: 4, borderColor: "#fff",
    shadowColor: colors.green, shadowOpacity: 0.4, shadowRadius: 10, shadowOffset: { width: 0, height: 8 }, elevation: 6,
  },
  fabLabel: { color: colors.green },
});
