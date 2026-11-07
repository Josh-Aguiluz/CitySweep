import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Location from "expo-location";
import { CircleCheck, LocateFixed, MapPin } from "lucide-react-native";
import { StepHeader } from "@/components/StepHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useReportDraft } from "@/lib/ReportDraftContext";
import { colors, fonts, radius } from "@/theme";

/** Step 2 — Figma: "Submiiting Location" (node 23:94) */
export default function LocationStep() {
  const { draft, update } = useReportDraft();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function useMyLocation() {
    setError(null);
    setLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") throw new Error("Location permission denied");
      // Works offline: GPS does not need mobile data.
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      update({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (draft.latitude === undefined) useMyLocation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const coords = draft.latitude !== undefined ? `${draft.latitude.toFixed(4)}, ${draft.longitude!.toFixed(4)}` : "—";

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <StepHeader title="Confirm Location" step={2} />
      <View style={{ flex: 1, padding: 16 }}>
        {/* TODO(team): replace with react-native-maps <MapView> + draggable <Marker>
            (onDragEnd -> update({ latitude, longitude })). Keep it inside the barangay boundary. */}
        <View style={styles.map}>
          <View style={styles.pin}><MapPin size={18} color="#fff" /></View>
          <View style={styles.coordTag}><Text style={styles.coordTagText}>{coords}</Text></View>
        </View>
      </View>
      <View style={styles.footer}>
        <View style={styles.captured}>
          <CircleCheck size={20} color={colors.green} />
          <View style={{ flex: 1 }}>
            <Text style={styles.capturedTitle}>{draft.latitude !== undefined ? "Location captured" : "Getting location…"}</Text>
            <Text style={styles.capturedSub}>{coords} — drag the pin on the map to adjust if needed.</Text>
          </View>
        </View>
        {error && <Text style={styles.error}>{error}</Text>}
        <PrimaryButton title="Use My Current Location" icon={LocateFixed} variant="outline" loading={loading} onPress={useMyLocation} />
        <View style={{ height: 12 }} />
        <PrimaryButton title="Next" disabled={draft.latitude === undefined} onPress={() => router.push("/report/details")} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  map: { flex: 1, borderRadius: radius.xl, backgroundColor: "#dfe9e0", borderWidth: 0.8, borderColor: colors.border, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  pin: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.green, alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: "#fff" },
  coordTag: { position: "absolute", left: 11, bottom: 11, backgroundColor: "rgba(255,255,255,0.9)", borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  coordTagText: { fontFamily: fonts.bodySemi, fontSize: 11, color: colors.ink },
  footer: { padding: 16, backgroundColor: colors.surface, borderTopWidth: 0.8, borderTopColor: colors.border },
  captured: { flexDirection: "row", gap: 12, padding: 14, borderRadius: radius.lg, backgroundColor: colors.greenSoft, marginBottom: 12 },
  capturedTitle: { fontFamily: fonts.headingSemi, fontSize: 14, color: colors.ink },
  capturedSub: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19.5, color: colors.muted },
  error: { fontFamily: fonts.body, color: colors.danger, marginBottom: 8 },
});
