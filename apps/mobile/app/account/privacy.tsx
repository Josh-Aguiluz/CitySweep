// SPDX-License-Identifier: HAU
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScreenHeader } from "@/components/ScreenHeader";
import { colors, fonts, radius } from "@/theme";

// TODO: replace with manuscript wording.
// Placeholder lang lahat ng text dito. Hindi ito yung totoong Data Privacy Notice; kukunin yung
// final na wording sa manuscript (Data Privacy / Ethical Considerations) bago mag-UAT.
const SECTIONS: { heading: string; body: string }[] = [
  { heading: "What we collect", body: "TODO: replace with manuscript wording." },
  { heading: "How we use it", body: "TODO: replace with manuscript wording." },
  { heading: "Photos and AI assessment", body: "TODO: replace with manuscript wording." },
  { heading: "Who can see your reports", body: "TODO: replace with manuscript wording." },
  { heading: "Your rights and who to contact", body: "TODO: replace with manuscript wording." },
];

/** Data Privacy Notice — static screen, placeholder content muna. */
export default function PrivacyNoticeScreen() {
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        <ScreenHeader title="Data Privacy Notice" />

        <Text style={styles.placeholder}>
          Placeholder — TODO: replace with manuscript wording. This is not the final Data Privacy Notice.
        </Text>

        {SECTIONS.map(({ heading, body }) => (
          <View key={heading} style={styles.card}>
            <Text style={styles.heading}>{heading}</Text>
            <Text style={styles.body}>{body}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  container: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 40, gap: 12 },
  placeholder: {
    fontFamily: fonts.bodySemi, fontSize: 13, lineHeight: 19.5, color: "#92400e", backgroundColor: "#fdf1de",
    borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 10, overflow: "hidden",
  },
  card: { padding: 16, gap: 4, backgroundColor: colors.surface, borderWidth: 0.8, borderColor: colors.border, borderRadius: radius.lg },
  heading: { fontFamily: fonts.headingSemi, fontSize: 15, lineHeight: 22, color: colors.ink },
  body: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: colors.muted },
});
