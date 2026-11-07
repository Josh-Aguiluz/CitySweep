import { useRef } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Plus, X } from "lucide-react-native";
import { StepHeader } from "@/components/StepHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useReportDraft } from "@/lib/ReportDraftContext";
import { colors, fonts, radius } from "@/theme";

const MAX_PHOTOS = 5;

/** Step 1 — Figma: "Submitting" (node 23:6) */
export default function PhotoStep() {
  const { draft, update } = useReportDraft();
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);

  async function capture() {
    if (draft.photos.length >= MAX_PHOTOS) return;
    const pic = await camera.current?.takePictureAsync({ quality: 0.6, exif: false });
    if (pic?.uri) update({ photos: [...draft.photos, pic.uri] });
  }
  const remove = (uri: string) => update({ photos: draft.photos.filter((p) => p !== uri) });

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <StepHeader title="Add Photo Evidence" step={1} />
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <View style={styles.viewfinder}>
          {permission?.granted ? (
            <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" />
          ) : (
            <Pressable style={styles.permission} onPress={requestPermission}>
              <Text style={styles.permissionText}>Tap to allow camera access</Text>
            </Pressable>
          )}
          {/* corner guides */}
          {[styles.tl, styles.tr, styles.bl, styles.br].map((pos, i) => <View key={i} style={[styles.corner, pos]} />)}
          <View style={styles.counter}><Text style={styles.counterText}>{draft.photos.length}/{MAX_PHOTOS} photos</Text></View>
          <Pressable style={styles.shutter} onPress={capture} accessibilityLabel="Capture photo">
            <View style={styles.shutterInner} />
          </Pressable>
        </View>

        <Text style={styles.reminder}>Photograph only the waste — avoid faces, plate numbers and private property.</Text>

        <ScrollView horizontal contentContainerStyle={styles.thumbs} showsHorizontalScrollIndicator={false}>
          {draft.photos.map((uri) => (
            <View key={uri}>
              <Image source={{ uri }} style={styles.thumb} />
              <Pressable style={styles.delete} onPress={() => remove(uri)} accessibilityLabel="Delete photo">
                <X size={12} color="#fff" />
              </Pressable>
            </View>
          ))}
          {draft.photos.length < MAX_PHOTOS && (
            <Pressable style={styles.add} onPress={capture}>
              <Plus size={18} color={colors.muted} />
              <Text style={styles.addText}>Add</Text>
            </Pressable>
          )}
        </ScrollView>
      </ScrollView>
      <View style={styles.footer}>
        <PrimaryButton title="Next" disabled={draft.photos.length === 0} onPress={() => router.push("/report/location")} />
      </View>
    </SafeAreaView>
  );
}

const C = 28;
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  viewfinder: { height: 444, borderRadius: radius.xl, overflow: "hidden", backgroundColor: "#1f2a24" },
  permission: { flex: 1, alignItems: "center", justifyContent: "center" },
  permissionText: { fontFamily: fonts.bodySemi, color: "#fff" },
  corner: { position: "absolute", width: C, height: C, borderColor: "#fff" },
  tl: { top: 16, left: 16, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 8 },
  tr: { top: 16, right: 16, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 8 },
  bl: { bottom: 16, left: 16, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 8 },
  br: { bottom: 16, right: 16, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 8 },
  counter: { position: "absolute", top: 12, left: 12, backgroundColor: "rgba(0,0,0,0.5)", borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 4 },
  counterText: { fontFamily: fonts.bodySemi, fontSize: 12, color: "#fff" },
  shutter: { position: "absolute", bottom: 16, alignSelf: "center", width: 64, height: 64, borderRadius: 32, borderWidth: 4, borderColor: "#fff", alignItems: "center", justifyContent: "center" },
  shutterInner: { width: 48, height: 48, borderRadius: 24, backgroundColor: "#fff" },
  reminder: { fontFamily: fonts.body, fontSize: 12, color: colors.muted, marginTop: 10, textAlign: "center" },
  thumbs: { gap: 10, paddingTop: 16 },
  thumb: { width: 64, height: 64, borderRadius: radius.md },
  delete: { position: "absolute", top: 2, right: 2, width: 20, height: 20, borderRadius: 10, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  add: { width: 64, height: 64, borderRadius: radius.md, borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  addText: { fontFamily: fonts.bodySemi, fontSize: 10, color: colors.muted },
  footer: { padding: 16, borderTopWidth: 0.8, borderTopColor: colors.border, backgroundColor: colors.surface },
});
