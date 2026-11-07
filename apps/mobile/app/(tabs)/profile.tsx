import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronRight, CircleHelp, KeyRound, LogOut, ShieldCheck, UserPen, type LucideIcon } from "lucide-react-native";
import { PrimaryButton } from "@/components/PrimaryButton";
import { setToken } from "@/lib/api";
import { mockUser } from "@/lib/mock-data";
import { colors, fonts, radius } from "@/theme";

const MENU: { label: string; icon: LucideIcon }[] = [
  { label: "Edit Profile", icon: UserPen },
  { label: "Change Password", icon: KeyRound },
  { label: "Data Privacy Notice", icon: ShieldCheck },
  { label: "Help / How It Works", icon: CircleHelp },
];

/** Figma: "Profile Page" (node 24:641) */
export default function ProfileScreen() {
  async function logout() {
    await setToken(null);
    router.replace("/(auth)/login");
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 20 }}>
        <Text style={styles.title}>Profile</Text>

        <View style={styles.userCard}>
          <View style={styles.avatar}><Text style={styles.avatarText}>{mockUser.firstName[0]}</Text></View>
          <View>
            <Text style={styles.name}>{mockUser.fullName}</Text>
            <Text style={styles.meta}>{mockUser.email}</Text>
            <Text style={styles.meta}>{mockUser.phone}</Text>
          </View>
        </View>

        <View style={styles.menu}>
          {MENU.map(({ label, icon: Icon }, i) => (
            <Pressable key={label} style={[styles.menuItem, i > 0 && styles.menuDivider]} onPress={() => { /* TODO(team) */ }}>
              <View style={styles.menuIcon}><Icon size={19} color={colors.green} /></View>
              <Text style={styles.menuText}>{label}</Text>
              <ChevronRight size={18} color={colors.muted} />
            </Pressable>
          ))}
        </View>

        <PrimaryButton title="Log Out" icon={LogOut} variant="danger" onPress={logout} />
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
  menu: { backgroundColor: colors.surface, borderWidth: 0.8, borderColor: colors.border, borderRadius: radius.lg, overflow: "hidden" },
  menuItem: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, height: 68 },
  menuDivider: { borderTopWidth: 0.8, borderTopColor: colors.border },
  menuIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.greenSoft, alignItems: "center", justifyContent: "center" },
  menuText: { flex: 1, fontFamily: fonts.headingSemi, fontSize: 15, color: colors.ink },
  version: { textAlign: "center", fontFamily: fonts.body, fontSize: 12, color: colors.muted },
});
