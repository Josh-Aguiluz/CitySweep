// SPDX-License-Identifier: HAU
/**
 * Offline report queue (manuscript: Offline Synchronization, Table 2 + Design section).
 * 1. Submit -> naka-save agad sa AsyncStorage yung payload + local photo URIs + clientUuid
 *    (gumagana kahit walang signal).
 * 2. NetInfo listener: pag bumalik yung connection -> flushQueue().
 * 3. Per item, sunod-sunod: i-upload muna yung photos (nilalaktawan yung tapos na),
 *    tapos saka POST /api/reports gamit yung storage paths at yung SAME clientUuid.
 * 4. Tinatanggal lang yung item kapag na-create na talaga yung report.
 * Lahat ng step safe ulitin: parehong storage path lagi yung photo (upsert), at idempotent
 * yung server sa clientUuid, kaya hindi madodoble yung report kahit ilang beses mag-retry.
 *
 * May may-ari yung bawat item (userId ng gumawa). Isang queue lang ito sa phone kahit ilang account
 * ang gumamit, kaya yung items lang ng naka-login ang sine-send at ipinapakita. Yung sa ibang user,
 * naiiwan lang sa phone hanggang sila ulit ang mag-login. Hindi rin binubura ng Log Out yung queue.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import * as FileSystem from "expo-file-system/legacy";
import { api, ApiError, getCurrentUserId, onLogin, onSessionCleared } from "./api";
import { PhotoError, UploadError, uploadPhoto } from "./photoUpload";
import type { QueuedReport, ReportDraft } from "./types";

const QUEUE_KEY = "cs_report_queue";
const RETRY_EVERY_MS = 60 * 1000; // gaano kadalas uulitin yung sync kapag may naiwang "queued"
// Dito kinokopya yung photos ng naka-queue na report. Yung galing sa camera nasa cache folder,
// na pwedeng burahin ng phone anytime, kaya nililipat natin sa documents folder.
const PHOTO_DIR = `${FileSystem.documentDirectory ?? ""}report-queue/`;

// ---------- Storage + listeners ----------
type Listener = (queue: QueuedReport[]) => void;
const listeners = new Set<Listener>();

/** Para sa UI: tatawagin yung listener tuwing nagbabago yung queue. Returns yung unsubscribe. */
export function subscribeQueue(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Para sa lumang items na wala pang userId: kapag may na-upload na siyang photo, nasa storage path
 * yung may-ari ({userId}/{clientUuid}/{index}.jpg). Kapag wala, undefined (hindi natin huhulaan).
 */
function ownerFromPaths(item: QueuedReport): string | undefined {
  const path = item.uploadedPaths?.find((p): p is string => !!p);
  const [owner, folder] = path?.split("/") ?? [];
  return owner && folder === item.clientUuid ? owner : undefined;
}

/** Yung lumang queue, ReportDraft lang mismo ang laman. Binabalot natin para hindi mawala. */
function normalize(raw: unknown): QueuedReport {
  const item = raw as Partial<QueuedReport> & Partial<ReportDraft>;
  if (item.draft) {
    const queued = item as QueuedReport;
    return queued.userId ? queued : { ...queued, userId: ownerFromPaths(queued) };
  }
  const draft = raw as ReportDraft;
  return {
    clientUuid: draft.clientUuid,
    draft,
    uploadedPaths: draft.photos.map(() => null),
    status: "queued",
    attempts: 0,
    queuedAt: draft.createdAt,
  };
}

/** Lahat ng nasa phone, kahit kaninong account. Dito lang sa file na ito ginagamit. */
// Para isang beses lang mag-log kapag sira yung naka-save na queue (tinatawag kasi nang madalas yung readAll).
let warnedCorrupt = false;
function warnCorruptOnce(what: string) {
  if (warnedCorrupt) return;
  warnedCorrupt = true;
  console.warn(`Offline queue: ${what}. Starting from what could be read.`);
}

async function readAll(): Promise<QueuedReport[]> {
  const raw = await AsyncStorage.getItem(QUEUE_KEY);
  if (!raw) return [];
  // Kapag sira yung JSON (hal. naputol yung pag-save nung namatay yung app), dati nagta-throw dito at
  // hindi na gumagana yung buong queue: hindi na makapag-submit kahit bagong report. Ngayon, empty
  // queue na lang ang balik para tuloy pa rin yung app.
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    warnCorruptOnce("saved queue is not valid JSON");
    return [];
  }
  if (!Array.isArray(parsed)) {
    warnCorruptOnce("saved queue is not a list");
    return [];
  }
  // Yung sirang item lang ang nilalaktawan, hindi yung buong queue.
  const queue: QueuedReport[] = [];
  for (const entry of parsed) {
    try {
      const item = normalize(entry);
      if (typeof item.clientUuid !== "string" || !Array.isArray(item.draft?.photos) || !Array.isArray(item.uploadedPaths)) {
        throw new Error("bad_item");
      }
      queue.push(item);
    } catch {
      warnCorruptOnce("a saved report could not be read and was skipped");
    }
  }
  return queue;
}

function ownedBy(queue: QueuedReport[], userId: string | null): QueuedReport[] {
  return userId ? queue.filter((q) => q.userId === userId) : [];
}

/** Yung queue ng naka-login na user lang. Ito yung ginagamit ng mga screen (empty kapag walang login). */
export async function getQueue(): Promise<QueuedReport[]> {
  return ownedBy(await readAll(), await getCurrentUserId());
}

/** Sinasabihan yung mga screen. Yung sariling items lang ng naka-login ang ipinapasa sa kanila. */
async function notify(queue?: QueuedReport[]) {
  const mine = ownedBy(queue ?? (await readAll()), await getCurrentUserId());
  listeners.forEach((listener) => listener(mine));
}

// Lahat ng pagbabago sa queue dumadaan dito nang isa-isa (parang pila), para hindi magka-overwrite
// kapag sabay nag-save yung submit screen at yung background sync.
let writes: Promise<unknown> = Promise.resolve();
function mutate(change: (queue: QueuedReport[]) => QueuedReport[]): Promise<void> {
  const next = writes.then(async () => {
    const queue = change(await readAll());
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
    await notify(queue);
  });
  writes = next.catch(() => undefined);
  return next;
}

function patchItem(clientUuid: string, patch: Partial<QueuedReport>) {
  return mutate((queue) => queue.map((q) => (q.clientUuid === clientUuid ? { ...q, ...patch } : q)));
}

async function removeItem(clientUuid: string) {
  await mutate((queue) => queue.filter((q) => q.clientUuid !== clientUuid));
  // Tapos na yung report, kaya burahin na rin yung kinopyang photos niya.
  await FileSystem.deleteAsync(`${PHOTO_DIR}${clientUuid}/`, { idempotent: true }).catch(() => {});
}

// ---------- Enqueue ----------
/** Kinokopya yung photos sa documents folder. Kapag hindi makopya, yung original URI na lang. */
async function keepPhotos(draft: ReportDraft): Promise<string[]> {
  const dir = `${PHOTO_DIR}${draft.clientUuid}/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const kept: string[] = [];
  for (let i = 0; i < draft.photos.length; i++) {
    const from = draft.photos[i];
    const to = `${dir}${i}.jpg`;
    try {
      if (from !== to) {
        await FileSystem.deleteAsync(to, { idempotent: true });
        await FileSystem.copyAsync({ from, to });
      }
      kept.push(to);
    } catch {
      kept.push(from);
    }
  }
  return kept;
}

export async function enqueueReport(draft: ReportDraft) {
  // Kailangan may may-ari yung item, kung hindi, hindi na ito mase-send kahit kailan.
  const userId = await getCurrentUserId();
  if (!userId) throw new Error("not_logged_in");
  const photos = await keepPhotos(draft);
  const item: QueuedReport = {
    clientUuid: draft.clientUuid,
    userId,
    draft: { ...draft, photos },
    uploadedPaths: photos.map(() => null),
    status: "queued",
    attempts: 0,
    queuedAt: new Date().toISOString(),
  };
  await mutate((queue) => [...queue.filter((q) => q.clientUuid !== draft.clientUuid), item]);
}

// ---------- Flush ----------
type Outcome = "sent" | "retry-later" | "failed";

/**
 * Ano'ng gagawin sa error:
 * - retry-later: walang net, down yung server, or rate limited. Balik sa "queued", uulitin sa susunod.
 * - failed: ni-reject talaga (4xx) or sira/nawala yung photo. Naka-save pa rin, pero kailangan tingnan.
 */
function classify(err: unknown): { outcome: Outcome; message: string } {
  if (err instanceof PhotoError) return { outcome: "failed", message: err.message };
  if (err instanceof ApiError || err instanceof UploadError) {
    if (err.status === 401) return { outcome: "failed", message: "Please log in again, then retry." };
    const temporary = err.status === 0 || err.status === 429 || err.status >= 500;
    return { outcome: temporary ? "retry-later" : "failed", message: err.message };
  }
  // Walang HTTP status = hindi umabot sa server (walang signal, timeout, etc.)
  return { outcome: "retry-later", message: "No connection. Will retry automatically." };
}

async function syncItem(clientUuid: string, userId: string): Promise<Outcome> {
  const item = (await readAll()).find((q) => q.clientUuid === clientUuid);
  if (!item) return "sent"; // natanggal na (hal. na-sync na ng ibang flush)
  // Yung may-ari lang ang pwedeng mag-send. Kapag nag-log out or nagpalit ng account habang
  // nagfa-flush, hinto muna at iwan yung item kung ano siya.
  const stillOwner = async () => item.userId === userId && (await getCurrentUserId()) === userId;
  if (!(await stillOwner())) return "retry-later";
  const pause = async (): Promise<Outcome> => {
    await patchItem(clientUuid, { status: "queued" });
    return "retry-later";
  };
  await patchItem(clientUuid, { status: "syncing", lastError: undefined, attempts: item.attempts + 1 });

  const { draft } = item;
  try {
    // Step 1: photos muna. Nilalaktawan yung may storage path na, at sine-save agad yung progress
    // pagkatapos ng bawat photo, para kapag naputol, hindi na uulitin yung mga tapos na.
    const paths = draft.photos.map((_, i) => item.uploadedPaths[i] ?? null);
    for (let i = 0; i < draft.photos.length; i++) {
      if (paths[i]) continue;
      const path = await uploadPhoto(clientUuid, i, draft.photos[i]);
      // Nasa folder ng nag-upload yung path. Kapag hindi sa may-ari napunta (nagpalit ng account
      // sa gitna ng upload), wag i-save yung path at wag ituloy.
      if (!path.startsWith(`${userId}/`)) return await pause();
      paths[i] = path;
      await patchItem(clientUuid, { uploadedPaths: [...paths] });
    }

    // Step 2: saka pa lang i-create yung report. Same clientUuid, kaya kapag na-create na pala ito
    // dati (hal. namatay yung app bago natin natanggal sa queue), ibabalik lang ng server yung dati.
    // Last check bago mag-POST, para hindi mapunta yung report sa account ng iba.
    if (!(await stillOwner())) return await pause();
    await api("/reports", {
      method: "POST",
      body: JSON.stringify({
        clientUuid: draft.clientUuid,
        latitude: draft.latitude,
        longitude: draft.longitude,
        category: draft.category,
        description: draft.description,
        landmark: draft.landmark,
        photoPaths: paths,
        aiConsent: draft.aiConsent,
      }),
    });

    // Step 3: dito lang tinatanggal sa queue, kasi sure nang na-create yung report.
    await removeItem(clientUuid);
    return "sent";
  } catch (err) {
    if (err instanceof ApiError) {
      const body = err.body as { reportId?: string } | null;
      // 409 na may reportId (galing sa /photo-upload-url) = na-submit na pala yung report na ito.
      if (err.status === 409 && body?.reportId) {
        await removeItem(clientUuid);
        return "sent";
      }
      // Ayaw ng server sa photo paths (hal. ibang account na yung naka-login). I-upload ulit next try.
      if (err.status === 400 && err.message.includes("photoPaths")) {
        await patchItem(clientUuid, { uploadedPaths: draft.photos.map(() => null) });
      }
    }
    const { outcome, message } = classify(err);
    await patchItem(clientUuid, { status: outcome === "failed" ? "failed" : "queued", lastError: message });
    return outcome;
  }
}

async function runFlush(): Promise<{ sent: number; left: number }> {
  // Items lang ng naka-login ang gagalawin. Yung sa ibang user, hindi hinahawakan dito.
  const userId = await getCurrentUserId();
  if (!userId) return { sent: 0, left: 0 };
  let sent = 0;
  for (const item of ownedBy(await readAll(), userId)) {
    const outcome = await syncItem(item.clientUuid, userId);
    if (outcome === "sent") sent++;
    // Walang net or down yung server: wag nang subukan yung iba, mamaya na lang ulit.
    // Kapag "failed" naman, tuloy lang sa susunod para hindi maharangan yung ibang reports.
    if (outcome === "retry-later") break;
  }
  return { sent, left: ownedBy(await readAll(), userId).length };
}

// Isang flush lang at a time. Kapag may tumatakbo pa, pipila yung bago sa likod niya
// (hindi na lang basta "skip"), para tama yung resulta na makikita ng submit screen.
let flushes: Promise<unknown> = Promise.resolve();
export function flushQueue(): Promise<{ sent: number; left: number }> {
  const run = flushes.then(runFlush);
  flushes = run.catch(() => undefined);
  return run;
}

/** Call once from app/_layout.tsx. Returns the unsubscribe function. */
export function startAutoSync() {
  // Kapag namatay yung app habang nagsi-sync, maiiwan na "syncing" yung item. Ibalik sa "queued".
  mutate((queue) => queue.map((q) => (q.status === "syncing" ? { ...q, status: "queued" } : q))).catch(() => {});
  const stopNet = NetInfo.addEventListener((state) => {
    if (state.isConnected && state.isInternetReachable !== false) flushQueue().catch(() => {});
  });
  // Nagbabago yung "akin" kapag nagpalit ng account, kaya sinasabihan ulit yung mga screen.
  // Sa login, sine-send na rin agad yung mga naiwang report ng user na yun (kung may net).
  const stopLogin = onLogin(() => {
    notify().catch(() => {});
    flushQueue().catch(() => {});
  });
  const stopLogout = onSessionCleared(() => {
    notify().catch(() => {});
  });
  // Yung NetInfo listener, tumatakbo lang kapag nagbago yung connection. Kapag may net naman pero
  // pumalya yung sync (down yung server, 429, timeout), walang mag-uulit hangga't hindi pinipindot
  // yung "Retry now". Kaya chine-check natin paminsan-minsan kung may "queued" pa, tapos ulit.
  // Yung "failed" items hindi dahilan para umulit (kailangan muna silang tingnan ng user).
  const retryTimer = setInterval(() => {
    (async () => {
      if (!(await getQueue()).some((q) => q.status === "queued")) return;
      const net = await NetInfo.fetch();
      if (net.isConnected && net.isInternetReachable !== false) await flushQueue();
    })().catch(() => {});
  }, RETRY_EVERY_MS);
  return () => {
    clearInterval(retryTimer);
    stopNet();
    stopLogin();
    stopLogout();
  };
}
