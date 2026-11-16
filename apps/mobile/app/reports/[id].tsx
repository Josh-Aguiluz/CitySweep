// SPDX-License-Identifier: HAU
import { useCallback, useState } from "react";
import {
  Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions,
  type NativeScrollEvent, type NativeSyntheticEvent,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import MapView, { Marker } from "react-native-maps";
import { ChevronLeft, MapPin } from "lucide-react-native";
import { ErrorState, LoadingState } from "@/components/ScreenState";
import { StatusBadge } from "@/components/StatusBadge";
import { getReport, type StatusHistoryEntry } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { CATEGORY_LABEL } from "@/lib/types";
import { useApiData } from "@/lib/useApiData";
import { colors, fonts, radius, status as statusColors } from "@/theme";

const HERO_HEIGHT = 256;

/** Photos ng report sa taas. Swipe pakaliwa/pakanan kapag higit sa isa, may dots at "1/3" na bilang. */
function PhotoCarousel({ photos }: { photos: string[] }) {
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);

  function onScrollEnd(e: NativeSyntheticEvent<NativeScrollEvent>) {
    setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
  }

  // Walang photo (or hindi na-sign yung link): gray na header lang, gaya ng dati.
  if (photos.length === 0) return <View style={styles.hero} />;

  return (
    <View>
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onScrollEnd}>
        {photos.map((uri) => (
          <Image key={uri} source={{ uri }} style={[styles.hero, { width }]} />
        ))}
      </ScrollView>
      {photos.length > 1 && (
        <>
          <Text style={styles.count}>{index + 1}/{photos.length}</Text>
          <View style={styles.dots} pointerEvents="none">
            {photos.map((uri, i) => (
              <View key={uri} style={[styles.dot, i === index && styles.dotOn]} />
            ))}
          </View>
        </>
      )}
    </View>
  );
}

/** Status history galing sa server, pinakaluma sa taas. Yung huling row yung current status. */
function Timeline({ history }: { history: StatusHistoryEntry[] }) {
  if (history.length === 0) return <Text style={styles.meta}>No status updates yet.</Text>;
  return (
    <View>
      {history.map((entry, i) => {
        const last = i === history.length - 1;
        // Kapag may status na hindi pa kilala ng app, gray na lang at yung raw na pangalan.
        const tone = statusColors[entry.new_status] ?? { fg: colors.muted, label: entry.new_status };
        return (
          <View key={entry.history_id} style={styles.step}>
            <View style={styles.rail}>
              <View style={[styles.stepDot, { backgroundColor: last ? tone.fg : colors.border }]} />
              {!last && <View style={styles.line} />}
            </View>
            <View style={styles.stepBody}>
              <Text style={[styles.stepTitle, last && { color: tone.fg }]}>{tone.label}</Text>
              <Text style={styles.meta}>{formatDateTime(entry.changed_at)}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** Figma: "Report Details" (node 39:7) — photo carousel, title, status, timeline, location map. */
export default function ReportDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: report, error, loading, retry } = useApiData(useCallback(() => getReport(id), [id]));

  // Signed links yung photo_url. null kapag hindi na-sign ng server, kaya tinatanggal muna.
  const photos = (report?.photos ?? []).map((p) => p.photo_url).filter((url): url is string => !!url);

  // Number() kasi minsan string ang balik ng Postgres sa numeric. Walang map kapag hindi valid.
  const latitude = Number(report?.latitude ?? NaN);
  const longitude = Number(report?.longitude ?? NaN);
  const hasLocation = Number.isFinite(latitude) && Number.isFinite(longitude);

  return (
    <SafeAreaView style={styles.safe} edges={["bottom"]}>
      <ScrollView>
        <View>
          <PhotoCarousel photos={photos} />
          <SafeAreaView edges={["top"]} style={styles.backWrap}>
            <Pressable style={styles.back} onPress={() => router.back()}><ChevronLeft size={22} color={colors.ink} /></Pressable>
          </SafeAreaView>
        </View>
        <View style={styles.sheet}>
          {report ? (
            <>
              <View style={styles.titleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{CATEGORY_LABEL[report.category]}</Text>
                  {/* Unang 8 characters ng id, kapareho ng number na nasa notifications */}
                  <Text style={styles.meta}>#{report.report_id.slice(0, 8)} · {formatDate(report.submitted_at)}</Text>
                </View>
                <StatusBadge status={report.status} />
              </View>
              <View style={styles.locRow}>
                <MapPin size={14} color={colors.muted} />
                <Text style={styles.meta}>{report.landmark?.trim() || "No landmark given"}</Text>
              </View>

              <Text style={styles.section}>Status Timeline</Text>
              <Timeline history={report.statusHistory ?? []} />

              <Text style={styles.section}>Location</Text>
              {hasLocation ? (
                // Pang-tingin lang ito: naka-off lahat ng gestures at hindi tumatanggap ng touch,
                // para hindi maagaw yung scroll ng page.
                <View style={styles.map} pointerEvents="none">
                  <MapView
                    style={StyleSheet.absoluteFill}
                    liteMode
                    initialRegion={{ latitude, longitude, latitudeDelta: 0.004, longitudeDelta: 0.004 }}
                    scrollEnabled={false}
                    zoomEnabled={false}
                    rotateEnabled={false}
                    pitchEnabled={false}
                    toolbarEnabled={false}
                  >
                    <Marker coordinate={{ latitude, longitude }} pinColor={colors.green} />
                  </MapView>
                </View>
              ) : (
                <Text style={styles.meta}>No location saved for this report.</Text>
              )}
              {hasLocation && <Text style={[styles.meta, styles.coords]}>{latitude.toFixed(4)}, {longitude.toFixed(4)}</Text>}
            </>
          ) : loading ? (
            <LoadingState label="Loading report…" />
          ) : (
            <ErrorState message={error ?? "Could not load this report."} onRetry={retry} />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  hero: { width: "100%", height: HERO_HEIGHT, backgroundColor: colors.subtle },
  // Nasa taas ng 20px na overlap ng sheet yung dots at bilang, para hindi matakpan.
  count: { position: "absolute", right: 16, bottom: 32, fontFamily: fonts.bodySemi, fontSize: 12, color: "#fff", backgroundColor: "rgba(0,0,0,0.45)", paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill, overflow: "hidden" },
  dots: { position: "absolute", left: 0, right: 0, bottom: 36, flexDirection: "row", justifyContent: "center", gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.55)" },
  dotOn: { width: 16, backgroundColor: "#fff" },
  backWrap: { position: "absolute", left: 16, top: 0 },
  back: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center", marginTop: 8 },
  sheet: { marginTop: -20, backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: 20 },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  title: { fontFamily: fonts.heading, fontSize: 22, lineHeight: 33, color: colors.ink },
  meta: { fontFamily: fonts.body, fontSize: 13, lineHeight: 20, color: colors.muted },
  locRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 8 },
  section: { fontFamily: fonts.heading, fontSize: 16, color: colors.ink, marginTop: 24, marginBottom: 10 },
  step: { flexDirection: "row", gap: 12 },
  rail: { width: 12, alignItems: "center" },
  stepDot: { width: 12, height: 12, borderRadius: 6, marginTop: 4 },
  line: { flex: 1, width: 2, backgroundColor: colors.border, marginTop: 4 },
  stepBody: { flex: 1, paddingBottom: 16 },
  stepTitle: { fontFamily: fonts.bodySemi, fontSize: 14, lineHeight: 21, color: colors.ink },
  map: { height: 160, borderRadius: radius.lg, overflow: "hidden", backgroundColor: "#dfe9e0", borderWidth: 0.8, borderColor: colors.border },
  coords: { marginTop: 6 },
});
