import { Pressable, StyleSheet, Text } from "react-native";
import { colors, fonts, radius } from "@/theme";

/** Selectable chip (Waste Category / Severity Level on the Report Details step). */
export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, selected && styles.selected]}>
      <Text style={[styles.text, selected && styles.textSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    height: 43, paddingHorizontal: 16.8, justifyContent: "center",
    backgroundColor: colors.surface, borderWidth: 0.8, borderColor: colors.border, borderRadius: radius.pill,
  },
  selected: { backgroundColor: colors.green, borderColor: colors.green },
  text: { fontFamily: fonts.headingSemi, fontSize: 14, color: colors.ink },
  textSelected: { color: colors.white },
});
