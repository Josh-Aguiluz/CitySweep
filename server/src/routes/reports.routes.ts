// SPDX-License-Identifier: HAU
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { pool, query } from "../db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { dateOnly, numberInRange } from "../middleware/validate.js";
import { classifyReport } from "../services/aiSeverity.js";
import { logAudit, logStatusChange } from "../services/audit.js";
import { notifyStatusChange } from "../services/notifications.js";
import { isOwnPhotoPath, MAX_PHOTOS, PHOTO_EXT_BY_MIME, photoPath, type PhotoMime } from "../services/photoUrl.js";
import { createSignedUploadUrl, findMissingPhotos, resolvePhotoUrls, storageConfigured } from "../services/storage.js";

export const reportsRouter = Router();
reportsRouter.use(requireAuth);

// ---------- Photo upload (signed URL) ----------
// Flow: hihingi muna ng signed upload URL yung app dito, tapos diretso na siyang mag-a-upload sa
// Supabase Storage. Hindi dumadaan sa server natin yung mismong file, at hindi rin nakikita ng app
// yung service role key.
const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // same sa limit ng bucket (5 MB)

// Per user yung limit (hindi per IP) kasi naka-login na dito. 60 per 15 mins = kasya sa ilang
// reports na tig-5 photos kahit may mga retry pa.
const uploadUrlLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  keyGenerator: (req) => req.user?.userId ?? "anonymous",
  message: { error: "Too many photo uploads. Please try again later." },
});

const uploadUrlSchema = z.object({
  clientUuid: z.string().uuid(),
  index: z.number().int().min(0).max(MAX_PHOTOS - 1), // max 5 photos, kaya 0 to 4 lang
  mimeType: z.enum(Object.keys(PHOTO_EXT_BY_MIME) as [PhotoMime, ...PhotoMime[]]),
});

// POST /api/reports/photo-upload-url - Citizen asks for a signed upload URL for one photo
reportsRouter.post("/photo-upload-url", requireRole("citizen"), uploadUrlLimiter, async (req, res) => {
  const parsed = uploadUrlSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { clientUuid, index, mimeType } = parsed.data;
  if (!storageConfigured()) return res.status(503).json({ error: "Photo storage is not configured" });

  // Kapag na-submit na yung report, bawal nang palitan yung photos niya. Ibinabalik din natin yung
  // reportId para alam ng offline queue na tapos na pala ito at pwede na niyang tanggalin.
  const existing = await query(
    `SELECT report_id FROM tbl_waste_reports WHERE client_uuid = $1 AND citizen_id = $2`,
    [clientUuid, req.user!.userId],
  );
  if (existing.rows[0]) {
    return res.status(409).json({ error: "Report already submitted", reportId: existing.rows[0].report_id });
  }

  // Laging nasa sariling folder ng user yung path: {userId}/{clientUuid}/{index}.{ext}
  const path = photoPath(req.user!.userId, clientUuid, index, mimeType);
  try {
    const uploadUrl = await createSignedUploadUrl(path);
    return res.json({ uploadUrl, path, mimeType, maxBytes: MAX_PHOTO_BYTES });
  } catch (err) {
    console.error("Signed upload URL failed", (err as Error).message);
    return res.status(502).json({ error: "Could not create the upload URL. Please try again." });
  }
});

// Security review M3: dati walang limit ang POST /reports. Bawat report may Gemini call, storage
// check at pasok sa queue ng dispatcher, kaya kayang ubusin ng isang account yung AI quota at
// punuin yung queue. Per user yung limit (hindi per IP) kasi naka-login na dito, gaya ng
// uploadUrlLimiter. 20 per 15 mins: sobra-sobra na para sa totoong citizen kahit may offline
// queue na nagsi-sync at nagre-retry. Kasama sa bilang yung mga retry (duplicateSync).
const submitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  keyGenerator: (req) => req.user?.userId ?? "anonymous",
  message: { error: "Too many reports submitted. Please try again later." },
});

const createSchema = z.object({
  clientUuid: z.string().uuid(), // id created on the phone when queued offline
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  category: z.enum(["uncollected", "illegal_dumping", "missed_schedule", "other"]),
  description: z.string().max(2000).optional(),
  landmark: z.string().max(255).optional(),
  // Figma: up to 5 photos. Storage paths na ito (galing sa /photo-upload-url), hindi na full URL.
  // Yung ownership check ({userId}/{clientUuid}/...) nasa handler kasi kailangan doon yung req.user.
  photoPaths: z.array(z.string().max(200)).min(1).max(MAX_PHOTOS),
  aiConsent: z.literal(true), // consent box required before submit (Ethical Considerations)
});

// POST /api/reports — Citizen submits (or offline queue syncs) a report
reportsRouter.post("/", requireRole("citizen"), submitLimiter, async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const r = parsed.data;

  // Idempotent: a retried sync returns the existing report instead of creating a duplicate.
  // Scoped to the caller, so another user's clientUuid never returns their report id.
  const existing = await query(
    `SELECT report_id FROM tbl_waste_reports WHERE client_uuid = $1 AND citizen_id = $2`,
    [r.clientUuid, req.user!.userId],
  );
  if (existing.rows[0]) return res.status(200).json({ reportId: existing.rows[0].report_id, duplicateSync: true });

  // Fail closed: kapag walang storage config, walang photo na tatanggapin.
  if (!storageConfigured()) return res.status(503).json({ error: "Photo storage is not configured" });
  // Sariling photos lang ng caller, at para sa report na ito lang. Bawal din yung paulit-ulit na path.
  const ownPaths = r.photoPaths.every((p) => isOwnPhotoPath(p, req.user!.userId, r.clientUuid));
  if (!ownPaths || new Set(r.photoPaths).size !== r.photoPaths.length) {
    return res.status(400).json({ error: "photoPaths must be photos you uploaded for this report" });
  }
  // Tama nga yung itsura ng path, pero baka hindi naman talaga na-upload yung file (hal. naputol
  // yung upload). Kaya chine-check muna natin sa bucket bago i-save yung report.
  // Note: may "photoPaths" sa error message para i-upload ulit ng offline queue yung photos.
  let missingPhotos: string[];
  try {
    missingPhotos = await findMissingPhotos(r.photoPaths);
  } catch (err) {
    console.error("Photo existence check failed", (err as Error).message);
    return res.status(502).json({ error: "Could not check the uploaded photos. Please try again." });
  }
  if (missingPhotos.length > 0) {
    return res.status(400).json({ error: "photoPaths: some photos were not found in storage. Please upload them again." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `INSERT INTO tbl_waste_reports
         (citizen_id, location_geometry, category, description, landmark, client_uuid)
       VALUES ($1, ST_SetSRID(ST_MakePoint($2, $3), 4326), $4, $5, $6, $7)
       ON CONFLICT (client_uuid) DO NOTHING
       RETURNING report_id`,
      [req.user!.userId, r.longitude, r.latitude, r.category, r.description ?? null, r.landmark ?? null, r.clientUuid],
    );
    if (!rows[0]) {
      // The UNIQUE constraint on client_uuid stopped a second insert: either a concurrent retry of
      // this same sync won the race (return that report), or the id belongs to another user (409).
      await client.query("ROLLBACK");
      const winner = await query(
        `SELECT report_id FROM tbl_waste_reports WHERE client_uuid = $1 AND citizen_id = $2`,
        [r.clientUuid, req.user!.userId],
      );
      if (winner.rows[0]) return res.status(200).json({ reportId: winner.rows[0].report_id, duplicateSync: true });
      return res.status(409).json({ error: "clientUuid is already in use" });
    }
    const reportId = rows[0].report_id as string;
    // Storage path yung sine-save sa photo_url column. Sina-sign na lang pag babasahin.
    for (const path of r.photoPaths) {
      await client.query(`INSERT INTO tbl_report_photos (report_id, photo_url) VALUES ($1, $2)`, [reportId, path]);
    }
    await client.query(
      `INSERT INTO tbl_report_status_history (report_id, old_status, new_status, changed_by)
       VALUES ($1, NULL, 'submitted', $2)`,
      [reportId, req.user!.userId],
    );
    await client.query("COMMIT");

    // Fire-and-forget: AI runs after sync and never blocks the citizen.
    classifyReport(reportId).catch((e) => console.error("AI classification failed", e));
    return res.status(201).json({ reportId });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
});

// GET /api/reports/mine — Citizen's own reports (My Reports screen)
reportsRouter.get("/mine", requireRole("citizen"), async (req, res) => {
  const { rows } = await query(
    `SELECT r.report_id, r.category, r.landmark, r.status, r.submitted_at,
            (SELECT photo_url FROM tbl_report_photos p WHERE p.report_id = r.report_id
              ORDER BY uploaded_at LIMIT 1) AS thumbnail_url
       FROM tbl_waste_reports r
      WHERE r.citizen_id = $1
      ORDER BY r.submitted_at DESC`,
    [req.user!.userId],
  );
  // Private yung bucket, kaya signed link yung ibinabalik para sa thumbnail (null kapag walang photo).
  const thumbs = await resolvePhotoUrls(rows.map((row) => row.thumbnail_url ?? ""));
  res.json(rows.map((row, i) => ({ ...row, thumbnail_url: row.thumbnail_url ? thumbs[i] : null })));
});

// ---------- Reports list (filters + pagination) ----------
const REPORT_STATUSES = [
  "submitted", "under_validation", "validated", "rejected", "duplicate", "assigned", "in_progress", "resolved",
] as const;
const MAX_LIST_LIMIT = 200; // dati fixed na 200 newest, kaya ito pa rin yung default at max

// Yung dateOnly (YYYY-MM-DD) nasa middleware/validate.ts na, kasama ng ibang input checks.

const listQuerySchema = z.object({
  // Pwedeng isa (?status=validated), paulit-ulit (?status=a&status=b) or comma-separated (?status=a,b).
  status: z.preprocess(
    (v) => (v === undefined ? undefined : (Array.isArray(v) ? v : [v]).flatMap((s) => String(s).split(",")).filter(Boolean)),
    z.array(z.enum(REPORT_STATUSES)).max(REPORT_STATUSES.length).optional(),
  ),
  category: z.enum(["uncollected", "illegal_dumping", "missed_schedule", "other"]).optional(),
  severity: z.enum(["low", "medium", "high", "unassessed"]).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  q: z.string().max(100).optional(),
  sort: z.enum(["asc", "desc"]).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_LIST_LIMIT).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

// GET /api/reports — Dispatcher list (Waste Reports page). Sa server na yung filter at pagination.
//   ?status=   isa or marami (tingnan sa taas)          ?category=   report category
//   ?severity= verified severity kung meron, kung wala yung AI severity (low/medium/high/unassessed)
//   ?from= / ?to=  submitted date range, YYYY-MM-DD, kasama pareho yung dulo
//   ?q=        hinahanap sa report id at landmark         ?sort=asc|desc  ayon sa submitted_at (default desc)
//   ?limit= (1-200, default 200) at ?offset= (default 0)
// Response: kapag WALANG limit/offset, plain array pa rin (yung 200 newest) para hindi masira yung
// mga lumang tumatawag (dashboard, map, create route, admin). Kapag meron, { total, limit, offset, reports }.
reportsRouter.get("/", requireRole("dispatcher", "admin"), async (req, res) => {
  // Yung walang laman na param (hal. ?category=) tinatrato nating wala, hindi error.
  const raw = Object.fromEntries(Object.entries(req.query).filter(([, v]) => v !== ""));
  const parsed = listQuerySchema.safeParse(raw);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const f = parsed.data;
  const paged = f.limit !== undefined || f.offset !== undefined;
  const limit = f.limit ?? MAX_LIST_LIMIT;
  const offset = f.offset ?? 0;

  // Search: tanggal yung "#" sa unahan (ganun kasi yung display id sa table), tapos i-escape yung
  // % _ \ para literal silang hanapin at hindi maging wildcard ng ILIKE.
  const term = (f.q ?? "").trim().replace(/^#/, "");
  const search = term ? `%${term.replace(/[\\%_]/g, "\\$&")}%` : null;

  const where = `
      WHERE ($1::report_status[] IS NULL OR r.status = ANY($1::report_status[]))
        AND ($2::report_category IS NULL OR r.category = $2::report_category)
        AND ($3::text IS NULL OR COALESCE(r.dispatcher_verified_severity::text, r.ai_severity_level::text) = $3::text)
        AND ($4::date IS NULL OR r.submitted_at >= $4::date)
        AND ($5::date IS NULL OR r.submitted_at < $5::date + 1)
        AND ($6::text IS NULL OR r.report_id::text ILIKE $6::text OR r.landmark ILIKE $6::text)`;
  const params = [f.status?.length ? f.status : null, f.category ?? null, f.severity ?? null, f.from ?? null, f.to ?? null, search];
  // Galing lang sa z.enum yung sort kaya safe ilagay sa SQL. May report_id sa dulo para hindi
  // magpalit-palit ng pwesto yung mga report na sabay na-submit habang nagpe-page.
  const dir = f.sort === "asc" ? "ASC" : "DESC";

  const [list, count] = await Promise.all([
    query(
      `SELECT r.report_id, r.category, r.landmark, r.status, r.ai_severity_level, r.ai_confidence_score,
              r.dispatcher_verified_severity, r.submitted_at,
              ST_Y(r.location_geometry) AS latitude, ST_X(r.location_geometry) AS longitude,
              (SELECT p.photo_url FROM tbl_report_photos p WHERE p.report_id = r.report_id
                ORDER BY p.uploaded_at LIMIT 1) AS thumbnail_url
         FROM tbl_waste_reports r ${where}
        ORDER BY r.submitted_at ${dir}, r.report_id ${dir} LIMIT $7 OFFSET $8`,
      [...params, limit, offset],
    ),
    // Yung total, bilang ng LAHAT ng tumugma sa filters (hindi lang ng page na ito).
    paged ? query<{ total: number }>(`SELECT COUNT(*)::int AS total FROM tbl_waste_reports r ${where}`, params) : null,
  ]);

  // Private yung bucket, kaya signed link yung thumbnail (null kapag walang photo o hindi na-sign).
  // Isang sign call lang ito para sa lahat ng rows ng page.
  const thumbs = await resolvePhotoUrls(list.rows.map((row) => row.thumbnail_url ?? ""));
  const reports = list.rows.map((row, i) => ({ ...row, thumbnail_url: row.thumbnail_url ? thumbs[i] : null }));

  if (!count) return res.json(reports);
  res.json({ total: count.rows[0].total, limit, offset, reports });
});

// PATCH /api/reports/:id/review — Dispatcher confirms/overrides severity and validates/rejects
const reviewSchema = z.object({
  verifiedSeverity: z.enum(["low", "medium", "high"]),
  decision: z.enum(["validated", "rejected", "duplicate"]),
  duplicateOf: z.string().uuid().optional(),
});
reportsRouter.patch("/:id/review", requireRole("dispatcher"), async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ error: "Invalid report id" });
  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { verifiedSeverity, decision, duplicateOf } = parsed.data;
  if (decision === "duplicate" && !duplicateOf) return res.status(400).json({ error: "duplicateOf required" });
  if (decision === "duplicate" && duplicateOf!.toLowerCase() === id.data.toLowerCase()) {
    return res.status(400).json({ error: "A report cannot be a duplicate of itself" });
  }

  // One transaction: the status update, history row, audit row and citizen notification
  // are saved together or not at all.
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Kapag duplicate, nilo-lock natin pareho yung report at yung original niya. Naka-sort sa id
    // yung pag-lock para hindi mag-deadlock kapag sabay na nire-review yung A at B.
    const lockIds = decision === "duplicate" ? [id.data, duplicateOf!] : [id.data];
    const locked = await client.query<{ report_id: string; status: string }>(
      `SELECT report_id, status FROM tbl_waste_reports
        WHERE report_id = ANY($1::uuid[]) ORDER BY report_id FOR UPDATE`,
      [lockIds],
    );
    const oldStatus = locked.rows.find((r) => r.report_id === id.data.toLowerCase())?.status;
    if (!oldStatus) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Report not found" });
    }
    // A report that is already with a driver, or collected, must not be reviewed again:
    // it would undo dispatch state.
    if (["assigned", "in_progress", "resolved"].includes(oldStatus)) {
      await client.query("ROLLBACK");
      return res
        .status(409)
        .json({ error: `Report is already ${oldStatus.replace("_", " ")} and can no longer be reviewed` });
    }
    // Tapos na yung review ng rejected / duplicate na report. Dati pwede pa silang ibalik sa "validated"
    // (o palitan ng ibang decision) kapag diretsong tinawag yung API, kahit tago na yung buttons sa web.
    // Yung "validated" pwede pa ring i-review ulit (hal. papalitan lang yung severity), gaya ng dati.
    if (oldStatus === "rejected" || oldStatus === "duplicate") {
      await client.query("ROLLBACK");
      const label = oldStatus === "duplicate" ? "marked as a duplicate" : "rejected";
      return res.status(409).json({ error: `Report was already ${label} and cannot be reviewed again` });
    }
    if (decision === "duplicate") {
      if (!locked.rows.some((r) => r.report_id === duplicateOf!.toLowerCase())) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "duplicateOf report not found" });
      }
      // Bawal yung paikot: kung yung original (B) ay naka-mark na bilang duplicate ng report na ito (A),
      // diretso man o dumaan sa ibang report (A -> B -> C -> A), hindi pwede. Sinusundan natin yung
      // duplicate_of chain simula sa B; kapag umabot kay A, cycle yun. UNION (hindi UNION ALL) para
      // huminto pa rin yung query kahit may lumang cycle na sa data.
      const cycle = await client.query(
        `WITH RECURSIVE chain AS (
           SELECT report_id, duplicate_of FROM tbl_waste_reports WHERE report_id = $1
           UNION
           SELECT r.report_id, r.duplicate_of
             FROM tbl_waste_reports r JOIN chain c ON r.report_id = c.duplicate_of
         )
         SELECT 1 FROM chain WHERE report_id = $2 LIMIT 1`,
        [duplicateOf, id.data],
      );
      if (cycle.rows[0]) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "That report is already marked as a duplicate of this one" });
      }
    }
    await client.query(
      `UPDATE tbl_waste_reports
          SET dispatcher_verified_severity = $2, status = $3, duplicate_of = $4, updated_at = NOW()
        WHERE report_id = $1`,
      [id.data, verifiedSeverity, decision, decision === "duplicate" ? duplicateOf : null],
    );
    await logStatusChange(id.data, oldStatus, decision, req.user!.userId, client);
    await logAudit(req.user!.userId, "status_change", "waste_report", id.data, client);
    // Kapag hindi naman nagbago yung status (hal. validated na tapos ni-review ulit para palitan
    // lang yung severity), huwag nang mag-send ulit ng parehong notification sa citizen.
    if (oldStatus !== decision) await notifyStatusChange(id.data, decision, client);
    await client.query("COMMIT");
    return res.json({ ok: true });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
});

// GET /api/reports/heatmap — validated + unresolved reports only (Data Needed section)
reportsRouter.get("/heatmap", requireRole("dispatcher", "admin"), async (_req, res) => {
  const { rows } = await query(
    `SELECT ST_Y(location_geometry) AS lat, ST_X(location_geometry) AS lng,
            COALESCE(dispatcher_verified_severity::text, ai_severity_level::text) AS severity
       FROM tbl_waste_reports
      WHERE status IN ('validated', 'assigned', 'in_progress')
        AND submitted_at > NOW() - INTERVAL '30 days'`,
  );
  res.json(rows);
});

// GET /api/reports/clusters — PostGIS DBSCAN clustering (eps ≈ metres; Web Mercator is ~3% off at this latitude)
reportsRouter.get("/clusters", requireRole("dispatcher"), async (req, res) => {
  // Dati Number() lang ito: yung negative eps nag-e-error sa PostGIS (500), at yung hindi number NaN.
  // 0 hanggang 100 km lang yung tinatanggap. Kapag walang ?eps=, 50 meters pa rin yung default.
  const epsMeters = numberInRange(req.query.eps ?? 50, 0, 100_000);
  if (epsMeters === null) return res.status(400).json({ error: "Invalid eps" });
  const { rows } = await query(
    `SELECT report_id, ST_ClusterDBSCAN(ST_Transform(location_geometry, 3857), eps := $1, minpoints := 1)
              OVER () AS cluster_id
       FROM tbl_waste_reports WHERE status = 'validated'`,
    [epsMeters],
  );
  res.json(rows);
});

// GET /api/reports/:id � detail with photos + status history.
// Access: the owning citizen, dispatchers and admins. Others get 404 (don't reveal existence).
// Declared last so it does not shadow /mine, /heatmap and /clusters.
reportsRouter.get("/:id", async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ error: "Invalid report id" });

  const { rows } = await query(
    `SELECT report_id, citizen_id, category, description, landmark, status, duplicate_of,
            ai_severity_level, ai_confidence_score, dispatcher_verified_severity,
            submitted_at, updated_at,
            ST_Y(location_geometry) AS latitude, ST_X(location_geometry) AS longitude
       FROM tbl_waste_reports WHERE report_id = $1`,
    [id.data],
  );
  const report = rows[0];
  const role = req.user!.role;
  const allowed = report && (role === "dispatcher" || role === "admin" || report.citizen_id === req.user!.userId);
  if (!allowed) return res.status(404).json({ error: "Report not found" });

  const [photos, history] = await Promise.all([
    query(`SELECT photo_id, photo_url, uploaded_at FROM tbl_report_photos WHERE report_id = $1 ORDER BY uploaded_at`, [id.data]),
    query(
      `SELECT h.history_id, h.old_status, h.new_status, h.changed_at, u.full_name AS changed_by_name
         FROM tbl_report_status_history h JOIN tbl_users u ON u.user_id = h.changed_by
        WHERE h.report_id = $1 ORDER BY h.changed_at`,
      [id.data],
    ),
  ]);
  // Same dito: gawing signed link yung storage paths bago ibalik. Yung lumang full URL, as is lang.
  const photoUrls = await resolvePhotoUrls(photos.rows.map((p) => p.photo_url));
  res.json({
    ...report,
    photos: photos.rows.map((p, i) => ({ ...p, photo_url: photoUrls[i] })),
    statusHistory: history.rows,
  });
});
