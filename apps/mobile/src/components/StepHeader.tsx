import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { colors, fonts } from "@/theme";

/** Header of the 4-step report flow: back button, title, "Step X of 4", 4-segment progress bar. */
export function StepHeader({ title, step, total = 4 }: { title: string; step: number; total?: number }) {
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Pressable onPress={() => router.back()} style={styles.back} hitSlop={8}>
          <ChevronLeft size={22} color={colors.ink} />
        </Pressable>
        <View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.step}>Step {step} of {total}</Text>
        </View>
      </View>
      <View style={styles.bar}>
        {Array.from({ length: total }, (_, i) => (
          <View key={i} style={[styles.segment, { backgroundColor: i < step ? colors.green : colors.border }]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.surface, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, borderBottomWidth: 0.8, borderBottomColor: colors.border },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  back: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.headingSemi, fontSize: 16, lineHeight: 24, color: colors.ink },
  step: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: colors.muted },
  bar: { flexDirection: "row", gap: 6, marginTop: 12 },
  segment: { flex: 1, height: 6, borderRadius: 3 },
});
