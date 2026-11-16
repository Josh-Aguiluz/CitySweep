// SPDX-License-Identifier: HAU
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { flushQueue, getQueue, subscribeQueue } from "@/lib/offlineQueue";
import { CATEGORY_LABEL, type QueuedReport, type QueueStatus } from "@/lib/types";
import { colors, fonts, radius } from "@/theme";

const STATUS_LABEL: Record<QueueStatus, string> = {
  queued: "Queued",
  syncing: "Syncing…",
  failed: "Failed",
};

const STATUS_COLOR: Record<QueueStatus, { text: string; bg: string }> = {
  queued: { text: "#64748b", bg: "#eef1f5" },
  syncing: { text: colors.green, bg: colors.greenSoft },
  failed: { text: "#b42318", bg: "#fdecea" },
};

/**
 * Live na kopya ng offline queue ng naka-login na user. Nag-a-update mag-isa tuwing may nagbabago.
 * Gamit din ito ng ConnectivityPill para sa bilang ng naka-queue.
 */
export function useQueue(): QueuedReport[] {
  const [queue, setQueue] = useState<QueuedReport[]>([]);
  useEffect(() => {
    let active = true;
    getQueue().then((q) => active && setQueue(q)).catch(() => {});
    const unsubscribe = subscribeQueue((q) => active && setQueue(q));
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);
  return queue;
}

/**
 * Listahan ng mga report na hindi pa naipapadala, with status per report:
 * queued (naghihintay ng net), syncing (ina-upload ngayon), failed (may problema, pwedeng i-retry).
 * Walang ipinapakita kapag walang laman yung queue.
 */
export function PendingReports() {
  const queue = useQueue();
  const [retrying, setRetrying] = useState(false);
  if (queue.length === 0) return null;

  const busy = retrying || queue.some((q) => q.status === "syncing");

  async function retry() {
    setRetrying(true);
    try {
      await flushQueue();
    } catch {
      // Naka-save pa rin sa phone yung reports, kaya okay lang. Makikita sa status per item.
    } finally {
      setRetrying(false);
    }
  }

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>Waiting to be sent ({queue.length})</Text>
        <Pressable onPress={retry} disabled={busy} accessibilityRole="button">
          <Text style={[styles.retry, busy && styles.retryOff]}>{busy ? "Sending…" : "Retry now"}</Text>
        </Pressable>
      </View>
      {queue.map((item) => {
        const tone = STATUS_COLOR[item.status];
        const uploaded = item.uploadedPaths.filter(Boolean).length;
        const name = item.draft.category ? CATEGORY_LABEL[item.draft.category] : "Report";
        return (
          <View key={item.clientUuid} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>
                {item.draft.landmark ? `${name} · ${item.draft.landmark}` : name}
              </Text>
              <Text style={styles.meta}>
                Photos uploaded: {uploaded}/{item.draft.photos.length}
              </Text>
              {/* Yung dahilan, ipinapakita lang kapag failed or kapag may naunang error na */}
              {item.lastError && item.status !== "syncing" && (
                <Text style={[styles.meta, item.status === "failed" && styles.error]}>{item.lastError}</Text>
              )}
            </View>
            <Text style={[styles.pill, { color: tone.text, backgroundColor: tone.bg }]}>{STATUS_LABEL[item.status]}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignSelf: "stretch", backgroundColor: colors.surface, borderWidth: 0.8, borderColor: colors.border, borderRadius: radius.lg, padding: 16, marginTop: 24 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.ink },
  retry: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.green },
  retryOff: { color: colors.muted },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingTop: 12, marginTop: 12, borderTopWidth: 0.8, borderTopColor: colors.border },
  name: { fontFamily: fonts.bodySemi, fontSize: 14, lineHeight: 21, color: colors.ink },
  meta: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: colors.muted },
  error: { color: "#b42318" },
  pill: { fontFamily: fonts.bodySemi, fontSize: 12, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, overflow: "hidden" },
});
