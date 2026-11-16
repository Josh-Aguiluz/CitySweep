// SPDX-License-Identifier: HAU
import { useState } from "react";
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, type Href } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import NetInfo from "@react-native-community/netinfo";
import { Check, Info, MapPin, Send } from "lucide-react-native";
import { StepHeader } from "@/components/StepHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useReportDraft } from "@/lib/ReportDraftContext";
import { enqueueReport, flushQueue, getQueue } from "@/lib/offlineQueue";
import { CATEGORY_LABEL } from "@/lib/types";
import { colors, fonts, radius } from "@/theme";

function Row({ title, value, edit }: { title: string; value: string; edit: Href }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowValue}>{value}</Text>
      </View>
      <Pressable onPress={() => router.push(edit)}><Text style={styles.edit}>Edit</Text></Pressable>
    </View>
  );
}

/** Step 4 — Figma: "Submit Report" (node 23:364) */
export default function ReviewStep() {
  const { draft, update, reset } = useReportDraft();
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    setSubmitting(true);
    const { clientUuid } = draft;
    try {
      await enqueueReport(draft); // always save locally first — never lose a report
    } catch (err) {
      // Hindi na-save sa phone (hal. puno na yung storage). Wag i-reset yung draft para hindi mawala.
      setSubmitting(false);
      // Naka-tag sa user yung bawat naka-queue na report, kaya kailangan may naka-login talaga
      // (hal. yung dev "empty login" shortcut, walang account yun).
      const noLogin = (err as Error).message === "not_logged_in";
      Alert.alert(
        "Could not save the report",
        noLogin ? "Please log in again, then submit the report." : "Please free up some space on your phone and try again.",
      );
      return;
    }

    // Kung ano talaga ang nangyari sa report NA ITO (hindi sa buong queue):
    // submitted = wala na sa queue, ibig sabihin na-upload yung photos at na-create yung report
    // failed    = may net pero may pumalya (naka-save pa rin sa phone)
    // offline   = walang net, naka-queue lang muna
    let result: "submitted" | "offline" | "failed" = "offline";
    const net = await NetInfo.fetch();
    if (net.isConnected && net.isInternetReachable !== false) {
      await flushQueue().catch(() => undefined);
      const mine = (await getQueue()).find((q) => q.clientUuid === clientUuid);
      result = !mine ? "submitted" : mine.status === "failed" ? "failed" : "offline";
    }
    reset();
    setSubmitting(false);
    router.replace({ pathname: "/report/success", params: { result } });
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <StepHeader title="Review & Submit" step={4} />
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        <View style={styles.card}>
          <View style={styles.rowHead}>
            <Text style={styles.rowTitle}>Photos</Text>
            <Pressable onPress={() => router.push("/report/photo")}><Text style={styles.edit}>Edit</Text></Pressable>
          </View>
          <View style={styles.photos}>
            {draft.photos.map((uri) => <Image key={uri} source={{ uri }} style={styles.photo} />)}
          </View>
          <View style={styles.tags}>
            {draft.category && <Text style={styles.tag}>{CATEGORY_LABEL[draft.category]}</Text>}
            {draft.severityHint && <Text style={styles.tag}>Severity: {draft.severityHint[0].toUpperCase() + draft.severityHint.slice(1)}</Text>}
          </View>
          <Row title="Description" value={draft.description || "No description added"} edit="/report/details" />
          <Row title="Landmark" value={draft.landmark || "None"} edit="/report/details" />
          <Row title="Location" value={draft.latitude !== undefined ? `${draft.latitude.toFixed(4)}, ${draft.longitude!.toFixed(4)}` : "—"} edit="/report/location" />
          <View style={styles.miniMap}><MapPin size={18} color={colors.green} /></View>
        </View>

        {/* Required by Ethical Considerations: consent before the photo goes to the external AI service */}
        <Pressable style={styles.consent} onPress={() => update({ aiConsent: !draft.aiConsent })}>
          <View style={[styles.checkbox, draft.aiConsent && styles.checkboxOn]}>{draft.aiConsent && <Check size={16} color="#fff" />}</View>
          <Text style={styles.consentText}>
            I understand my photo will be sent to an external AI service (Google Gemini) to estimate severity. My name and contact details are not sent.
          </Text>
        </Pressable>

        <View style={styles.note}>
          <Info size={14} color={colors.muted} />
          <Text style={styles.noteText}>Your report can&apos;t be edited after submission.</Text>
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <PrimaryButton title="Submit Report" icon={Send} disabled={!draft.aiConsent} loading={submitting} onPress={submit} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  card: { backgroundColor: colors.surface, borderWidth: 0.8, borderColor: colors.border, borderRadius: radius.lg, padding: 16.8 },
  rowHead: { flexDirection: "row", justifyContent: "space-between" },
  rowTitle: { fontFamily: fonts.bodySemi, fontSize: 12, lineHeight: 18, color: colors.muted },
  rowValue: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: colors.ink, marginTop: 2 },
  edit: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.green },
  photos: { flexDirection: "row", gap: 8, marginTop: 12 },
  photo: { width: 64, height: 64, borderRadius: radius.md },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  tag: { fontFamily: fonts.headingSemi, fontSize: 14, color: colors.green, backgroundColor: colors.greenSoft, paddingHorizontal: 16.8, paddingVertical: 11, borderRadius: radius.pill, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "flex-start", paddingVertical: 12, borderTopWidth: 0.8, borderTopColor: colors.border, marginTop: 12 },
  miniMap: { height: 112, borderRadius: radius.md, backgroundColor: "#dfe9e0", alignItems: "center", justifyContent: "center", marginTop: 8 },
  consent: { flexDirection: "row", gap: 12, marginTop: 16, alignItems: "flex-start" },
  checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  checkboxOn: { backgroundColor: colors.green, borderColor: colors.green },
  consentText: { flex: 1, fontFamily: fonts.body, fontSize: 13, lineHeight: 19.5, color: colors.ink },
  note: { flexDirection: "row", gap: 6, justifyContent: "center", alignItems: "center", marginTop: 16 },
  noteText: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  footer: { padding: 16, borderTopWidth: 0.8, borderTopColor: colors.border, backgroundColor: colors.surface },
});
