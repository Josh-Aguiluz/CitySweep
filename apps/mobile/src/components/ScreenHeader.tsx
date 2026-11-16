// SPDX-License-Identifier: HAU
// Back button + title para sa mga screen na binubuksan galing sa Profile (Edit Profile, etc.).
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { colors, fonts, radius } from "@/theme";

export function ScreenHeader({ title }: { title: string }) {
  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => router.back()}
        style={styles.back}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Go back"
      >
        <ChevronLeft size={22} color={colors.ink} />
      </Pressable>
      <Text style={styles.title} numberOfLines={1}>{title}</Text>
    </View>
  );
}

/** Green (success) or red (error) na message box sa ilalim ng form. */
export function FormMessage({ tone, text }: { tone: "success" | "error"; text: string }) {
  return (
    <Text style={[styles.message, tone === "success" ? styles.success : styles.error]} accessibilityRole="alert">
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  back: {
    width: 36, height: 36, borderRadius: radius.pill, alignItems: "center", justifyContent: "center",
    backgroundColor: colors.surface, borderWidth: 0.8, borderColor: colors.border,
  },
  title: { flex: 1, fontFamily: fonts.heading, fontSize: 22, lineHeight: 33, color: colors.ink },
  message: {
    marginTop: 16, fontFamily: fonts.body, fontSize: 13, lineHeight: 19.5,
    borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 10, overflow: "hidden",
  },
  success: { color: "#1f7a45", backgroundColor: colors.greenSoft },
  error: { color: "#b42318", backgroundColor: "#fdecea" },
});
