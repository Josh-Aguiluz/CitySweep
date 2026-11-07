/**
 * Offline report queue (manuscript: Offline Synchronization, Table 2 + Design section).
 * 1. Submit -> draft is saved in AsyncStorage (works with no signal).
 * 2. NetInfo listener sees the connection return -> flushQueue().
 * 3. For each item: upload photos to Supabase Storage -> POST /api/reports with photo URLs.
 * 4. Only remove the item after a 2xx. The server is idempotent on clientUuid, so retries are safe.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { api } from "./api";
import type { ReportDraft } from "./types";

const QUEUE_KEY = "cs_report_queue";

export async function getQueue(): Promise<ReportDraft[]> {
  const raw = await AsyncStorage.getItem(QUEUE_KEY);
  return raw ? (JSON.parse(raw) as ReportDraft[]) : [];
}

async function saveQueue(queue: ReportDraft[]) {
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
}

export async function enqueueReport(draft: ReportDraft) {
  const queue = await getQueue();
  await saveQueue([...queue.filter((d) => d.clientUuid !== draft.clientUuid), draft]);
}

/** TODO(team): implement with @supabase/supabase-js storage.from(bucket).upload(...) and return public URLs. */
async function uploadPhotos(_draft: ReportDraft): Promise<string[]> {
  throw new Error("uploadPhotos not implemented yet (Supabase Storage)");
}

let flushing = false;
export async function flushQueue(): Promise<{ sent: number; left: number }> {
  if (flushing) return { sent: 0, left: (await getQueue()).length };
  flushing = true;
  let sent = 0;
  try {
    for (const draft of await getQueue()) {
      try {
        const photoUrls = await uploadPhotos(draft);
        await api("/reports", {
          method: "POST",
          body: JSON.stringify({
            clientUuid: draft.clientUuid,
            latitude: draft.latitude,
            longitude: draft.longitude,
            category: draft.category,
            description: draft.description,
            landmark: draft.landmark,
            photoUrls,
            aiConsent: draft.aiConsent,
          }),
        });
        await saveQueue((await getQueue()).filter((d) => d.clientUuid !== draft.clientUuid));
        sent++;
      } catch {
        break; // keep it in the queue; try again on the next connection change
      }
    }
  } finally {
    flushing = false;
  }
  return { sent, left: (await getQueue()).length };
}

/** Call once from app/_layout.tsx. Returns the unsubscribe function. */
export function startAutoSync() {
  return NetInfo.addEventListener((state) => {
    if (state.isConnected && state.isInternetReachable !== false) flushQueue();
  });
}
