// SPDX-License-Identifier: HAU
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Location from "expo-location";
import MapView, { Marker, type MapPressEvent, type MarkerDragStartEndEvent } from "react-native-maps";
import { CircleAlert, CircleCheck, LocateFixed } from "lucide-react-native";
import { StepHeader } from "@/components/StepHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useReportDraft } from "@/lib/ReportDraftContext";
import { colors, fonts, radius } from "@/theme";

// Gitna ng Barangay Sapang Biabas. Kinuha sa gitna ng OSM bounding box na gamit din sa
// server/db/seed.sql (lat 15.190-15.210, lon 120.594-120.615). Dito nagsisimula yung map kapag
// walang GPS (hal. hindi pinayagan yung location permission).
const SAPANG_BIABAS = { latitude: 15.2, longitude: 120.6045 };
const ZOOM = { latitudeDelta: 0.004, longitudeDelta: 0.004 }; // mga ilang kanto lang ang kita
const ZOOM_OUT = { latitudeDelta: 0.02, longitudeDelta: 0.02 }; // buong barangay, para sa fallback

type Coords = { latitude: number; longitude: number };

/** Step 2 — Figma: "Submiiting Location" (node 23:94) */
export default function LocationStep() {
  const { draft, update } = useReportDraft();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const mapRef = useRef<MapView>(null);

  const hasPin = draft.latitude !== undefined && draft.longitude !== undefined;
  // Kapag wala pang napiling location, nasa gitna muna ng barangay yung pin (hindi pa ito naka-save sa draft).
  const pin: Coords = hasPin ? { latitude: draft.latitude!, longitude: draft.longitude! } : SAPANG_BIABAS;

  /** Dito dumadaan lahat ng paglipat ng pin (GPS, drag, tap), kaya iisa lang yung nagse-save sa draft. */
  function movePin(coords: Coords) {
    update({ latitude: coords.latitude, longitude: coords.longitude });
  }

  async function useMyLocation() {
    setError(null);
    setLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") throw new Error("Location permission denied.");
      // Works offline: GPS does not need mobile data.
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      movePin(coords);
      mapRef.current?.animateToRegion({ ...coords, ...ZOOM }, 400);
    } catch (e) {
      // Walang GPS: hindi natin ginagalaw yung draft. Yung user na ang maglalagay ng pin sa map.
      setError(`${(e as Error).message} Tap the map or drag the pin to set the location.`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Kapag bumalik lang galing sa Review (Edit), may location na, kaya hindi na kukuha ulit ng GPS.
    if (!hasPin) useMyLocation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const coords = hasPin ? `${pin.latitude.toFixed(4)}, ${pin.longitude.toFixed(4)}` : "—";

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <StepHeader title="Confirm Location" step={2} />
      <View style={{ flex: 1, padding: 16 }}>
        <View style={styles.map}>
          {/* TODO(team): wala pang barangay boundary polygon, kaya hindi pa nahaharang yung pin sa labas ng barangay. */}
          <MapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            initialRegion={{ ...pin, ...(hasPin ? ZOOM : ZOOM_OUT) }}
            onPress={(e: MapPressEvent) => movePin(e.nativeEvent.coordinate)}
            showsUserLocation
            showsMyLocationButton={false}
            toolbarEnabled={false}
            rotateEnabled={false}
            pitchEnabled={false}
          >
            {/* Sa Android, kailangang i-hold muna yung pin bago ito ma-drag. Pwede ring i-tap na lang yung map. */}
            <Marker
              coordinate={pin}
              draggable
              pinColor={colors.green}
              onDragEnd={(e: MarkerDragStartEndEvent) => movePin(e.nativeEvent.coordinate)}
            />
          </MapView>
          <View style={styles.coordTag} pointerEvents="none"><Text style={styles.coordTagText}>{coords}</Text></View>
        </View>
      </View>
      <View style={styles.footer}>
        <View style={[styles.captured, !hasPin && styles.notCaptured]}>
          {hasPin ? <CircleCheck size={20} color={colors.green} /> : <CircleAlert size={20} color={colors.muted} />}
          <View style={{ flex: 1 }}>
            <Text style={styles.capturedTitle}>{hasPin ? "Location captured" : loading ? "Getting location…" : "Location not set yet"}</Text>
            <Text style={styles.capturedSub}>
              {hasPin
                ? `${coords} — tap the map, or hold and drag the pin, to adjust if needed.`
                : "Tap the map where the waste is, or hold and drag the pin."}
            </Text>
          </View>
        </View>
        {error && <Text style={styles.error}>{error}</Text>}
        <PrimaryButton title="Use My Current Location" icon={LocateFixed} variant="outline" loading={loading} onPress={useMyLocation} />
        <View style={{ height: 12 }} />
        <PrimaryButton title="Next" disabled={!hasPin} onPress={() => router.push("/report/details")} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  map: { flex: 1, borderRadius: radius.xl, backgroundColor: "#dfe9e0", borderWidth: 0.8, borderColor: colors.border, overflow: "hidden" },
  coordTag: { position: "absolute", left: 11, bottom: 11, backgroundColor: "rgba(255,255,255,0.9)", borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  coordTagText: { fontFamily: fonts.bodySemi, fontSize: 11, color: colors.ink },
  footer: { padding: 16, backgroundColor: colors.surface, borderTopWidth: 0.8, borderTopColor: colors.border },
  captured: { flexDirection: "row", gap: 12, padding: 14, borderRadius: radius.lg, backgroundColor: colors.greenSoft, marginBottom: 12 },
  notCaptured: { backgroundColor: colors.subtle },
  capturedTitle: { fontFamily: fonts.headingSemi, fontSize: 14, color: colors.ink },
  capturedSub: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19.5, color: colors.muted },
  error: { fontFamily: fonts.body, color: colors.danger, marginBottom: 8 },
});
