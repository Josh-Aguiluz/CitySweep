// SPDX-License-Identifier: HAU
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, type Href } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronRight, CircleHelp, KeyRound, LogOut, ShieldCheck, UserPen, type LucideIcon } from "lucide-react-native";
import { PrimaryButton } from "@/components/PrimaryButton";
import { getMe, logout } from "@/lib/api";
import { useApiData } from "@/lib/useApiData";
import { colors, fonts, radius } from "@/theme";

// Yung mga screen nito nasa app/account/.
const MENU: { label: string; icon: LucideIcon; href: Href }[] = [
  { label: "Edit Profile", icon: UserPen, href: "/account/edit" },
  { label: "Change Password", icon: KeyRound, href: "/account/change-password" },
  { label: "Data Privacy Notice", icon: ShieldCheck, href: "/account/privacy" },
  { label: "Help / How It Works", icon: CircleHelp, href: "/account/help" },
];

/** Figma: "Profile Page" (node 24:641) */
export default function ProfileScreen() {
  const { data: me, error, loading, retry } = useApiData(getMe);
  const [loggingOut, setLoggingOut] = useState(false);

  async function onLogout() {
    setLoggingOut(true);
    // Binubura yung token sa secure store + yung naka-cache na profile. Gumagana kahit walang net.
    await logout();
    router.replace("/(auth)/login");
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 20 }}>
        <Text style={styles.title}>Profile</Text>

        <View style={styles.userCard}>
          <View style={styles.avatar}>
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.avatarText}>{me ? me.full_name.trim().charAt(0).toUpperCase() : "?"}</Text>
            )}
          </View>
          <View style={{ flex: 1 }}>
            {me ? (
              <>
                <Text style={styles.name}>{me.full_name}</Text>
                <Text style={styles.meta}>{me.email}</Text>
                {me.contact_number ? <Text style={styles.meta}>{me.contact_number}</Text> : null}
              </>
            ) : loading ? (
              <Text style={styles.meta}>Loading your profile…</Text>
            ) : (
              <>
                <Text style={styles.name}>Couldn&apos;t load your profile</Text>
                <Text style={styles.meta}>{error}</Text>
                <Pressable onPress={retry} accessibilityRole="button" style={styles.retry}>
                  <Text style={styles.retryText}>Try again</Text>
                </Pressable>
              </>
            )}
          </View>
        </View>

        <View style={styles.menu}>
          {MENU.map(({ label, icon: Icon, href }, i) => (
            <Pressable key={label} style={[styles.menuItem, i > 0 && styles.menuDivider]} onPress={() => router.push(href)} accessibilityRole="button">
              <View style={styles.menuIcon}><Icon size={19} color={colors.green} /></View>
              <Text style={styles.menuText}>{label}</Text>
              <ChevronRight size={18} color={colors.muted} />
            </Pressable>
          ))}
        </View>

        <PrimaryButton title="Log Out" icon={LogOut} variant="danger" onPress={onLogout} loading={loggingOut} />
        <Text style={styles.version}>CitySweep v1.0.0 · Barangay Sapang Biabas</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  title: { fontFamily: fonts.heading, fontSize: 24, lineHeight: 36, color: colors.ink },
  userCard: { flexDirection: "row", alignItems: "center", gap: 16, padding: 16.8, backgroundColor: colors.surface, borderWidth: 0.8, borderColor: colors.border, borderRadius: radius.lg },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.green, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: fonts.heading, fontSize: 24, color: "#fff" },
  name: { fontFamily: fonts.heading, fontSize: 18, lineHeight: 27, color: colors.ink },
  meta: { fontFamily: fonts.body, fontSize: 13, lineHeight: 20, color: colors.muted },
  retry: { alignSelf: "flex-start", paddingVertical: 6 },
  retryText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.green },
  menu: { backgroundColor: colors.surface, borderWidth: 0.8, borderColor: colors.border, borderRadius: radius.lg, overflow: "hidden" },
  menuItem: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, height: 68 },
  menuDivider: { borderTopWidth: 0.8, borderTopColor: colors.border },
  menuIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.greenSoft, alignItems: "center", justifyContent: "center" },
  menuText: { flex: 1, fontFamily: fonts.headingSemi, fontSize: 15, color: colors.ink },
  version: { textAlign: "center", fontFamily: fonts.body, fontSize: 12, color: colors.muted },
});
