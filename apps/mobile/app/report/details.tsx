import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { StepHeader } from "@/components/StepHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Chip } from "@/components/Chip";
import { useReportDraft } from "@/lib/ReportDraftContext";
import type { ReportCategory } from "@/lib/types";
import { colors, fonts, radius } from "@/theme";

const CATEGORIES: { value: ReportCategory; label: string }[] = [
  { value: "uncollected", label: "Uncollected Waste" },
  { value: "illegal_dumping", label: "Illegal Dumping" },
  { value: "missed_schedule", label: "Missed Collection" },
];
const SEVERITIES = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
] as const;

/** Step 3 — Figma: "Report Details" (node 23:270) */
export default function DetailsStep() {
  const { draft, update } = useReportDraft();

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <StepHeader title="Report Details" step={3} />
      <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>Waste Category</Text>
        <View style={styles.chips}>
          {CATEGORIES.map((c) => (
            <Chip key={c.value} label={c.label} selected={draft.category === c.value} onPress={() => update({ category: c.value })} />
          ))}
        </View>

        {/* NOTE: Figma asks the citizen for severity, but the manuscript says severity comes from the AI
            and the dispatcher. Decide as a team — see CHECKLIST.md. Not sent to the API for now. */}
        <Text style={[styles.label, styles.gap]}>Severity Level</Text>
        <View style={styles.chips}>
          {SEVERITIES.map((s) => (
            <Chip key={s.value} label={s.label} selected={draft.severityHint === s.value} onPress={() => update({ severityHint: s.value })} />
          ))}
        </View>

        <Text style={[styles.label, styles.gap]}>Description <Text style={styles.optional}>(optional)</Text></Text>
        <TextInput
          style={[styles.input, styles.textarea]}
          multiline
          placeholder="Describe the issue…"
          placeholderTextColor="rgba(100,114,107,0.7)"
          value={draft.description}
          onChangeText={(description) => update({ description })}
        />

        <Text style={[styles.label, styles.gap]}>Landmark / Notes <Text style={styles.optional}>(optional)</Text></Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. near the basketball court"
          placeholderTextColor="rgba(100,114,107,0.7)"
          value={draft.landmark}
          onChangeText={(landmark) => update({ landmark })}
        />
      </ScrollView>
      <View style={styles.footer}>
        <PrimaryButton title="Next" disabled={!draft.category} onPress={() => router.push("/report/review")} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  label: { fontFamily: fonts.headingSemi, fontSize: 14, lineHeight: 21, color: colors.ink, marginBottom: 10 },
  optional: { fontFamily: fonts.body, color: colors.muted },
  gap: { marginTop: 24 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  input: {
    minHeight: 52, paddingHorizontal: 16.8, paddingVertical: 14, backgroundColor: colors.surface,
    borderWidth: 0.8, borderColor: colors.border, borderRadius: radius.lg, fontFamily: fonts.body, fontSize: 15, color: colors.ink,
  },
  textarea: { height: 124, textAlignVertical: "top" },
  footer: { padding: 16, borderTopWidth: 0.8, borderTopColor: colors.border, backgroundColor: colors.surface },
});
