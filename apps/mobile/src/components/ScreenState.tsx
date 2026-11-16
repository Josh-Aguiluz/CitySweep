// SPDX-License-Identifier: HAU
// Loading / empty / error states na pare-pareho ang itsura sa Home, My Reports, Alerts at Profile.
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, fonts, radius } from "@/theme";

export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <View style={styles.box}>
      <ActivityIndicator color={colors.green} />
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}

export function EmptyState({ title, text }: { title: string; text?: string }) {
  return (
    <View style={styles.box}>
      <Text style={styles.title}>{title}</Text>
      {text ? <Text style={styles.text}>{text}</Text> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.box}>
      <Text style={styles.title}>Something went wrong</Text>
      <Text style={styles.text}>{message}</Text>
      <Pressable style={styles.button} onPress={onRetry} accessibilityRole="button">
        <Text style={styles.buttonText}>Try again</Text>
      </Pressable>
    </View>
  );
}

/** Maliit na babala kapag nag-fail yung refresh pero may lumang data pa namang naka-display. */
export function StaleBanner({ message }: { message: string }) {
  return <Text style={styles.banner}>Couldn&apos;t refresh: {message}</Text>;
}

const styles = StyleSheet.create({
  box: { alignItems: "center", gap: 8, paddingVertical: 32, paddingHorizontal: 16 },
  title: { fontFamily: fonts.headingSemi, fontSize: 15, color: colors.ink, textAlign: "center" },
  text: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19.5, color: colors.muted, textAlign: "center" },
  button: { marginTop: 4, paddingHorizontal: 20, paddingVertical: 10, borderRadius: radius.md, backgroundColor: colors.greenSoft },
  buttonText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.green },
  banner: {
    fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: "#b42318", backgroundColor: "#fdecea",
    borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 8, overflow: "hidden",
  },
});
