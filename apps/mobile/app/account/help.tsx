// SPDX-License-Identifier: HAU
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Camera, ClipboardList, MapPin, Send, type LucideIcon } from "lucide-react-native";
import { ScreenHeader } from "@/components/ScreenHeader";
import { colors, fonts, radius } from "@/theme";

// TODO: replace with manuscript wording.
// Sinusundan nito yung 4 steps ng Report Waste flow sa app (Photo, Location, Details, Review).
const STEPS: { title: string; text: string; icon: LucideIcon }[] = [
  { title: "Take a photo", text: "Use the in-app camera to take up to 5 photos of the waste.", icon: Camera },
  { title: "Set the location", text: "Check the pin on the map and move it to the exact spot.", icon: MapPin },
  { title: "Add details", text: "Pick a category, then add a short description and a nearby landmark.", icon: ClipboardList },
  { title: "Submit", text: "Review your report and submit. With no internet, it is saved on your phone and sent when you are back online.", icon: Send },
];

/** Help / How It Works — static na 4-step guide. */
export default function HelpScreen() {
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        <ScreenHeader title="How It Works" />
        <Text style={styles.intro}>Report a waste problem in four steps.</Text>

        {STEPS.map(({ title, text, icon: Icon }, i) => (
          <View key={title} style={styles.card}>
            <View style={styles.icon}><Icon size={20} color={colors.green} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.step}>Step {i + 1}</Text>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.text}>{text}</Text>
            </View>
          </View>
        ))}

        <Text style={styles.note}>
          After you submit, follow the status in My Reports. You will get an alert each time it changes.
        </Text>
        <Text style={styles.todo}>Placeholder — TODO: replace with manuscript wording.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  container: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 40, gap: 12 },
  intro: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: colors.muted },
  card: { flexDirection: "row", gap: 14, padding: 16, backgroundColor: colors.surface, borderWidth: 0.8, borderColor: colors.border, borderRadius: radius.lg },
  icon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.greenSoft, alignItems: "center", justifyContent: "center" },
  step: { fontFamily: fonts.bodySemi, fontSize: 12, lineHeight: 18, color: colors.green },
  title: { fontFamily: fonts.headingSemi, fontSize: 15, lineHeight: 22, color: colors.ink },
  text: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: colors.muted },
  note: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19.5, color: colors.muted },
  todo: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: "#92400e" },
});
