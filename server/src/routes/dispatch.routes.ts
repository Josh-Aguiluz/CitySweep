// SPDX-License-Identifier: HAU
import { Router } from "express";
import type { PoolClient } from "pg";
import { z } from "zod";
import { pool, query } from "../db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { skippedMessage, statusMessage } from "../services/notifications.js";
import { resolvePhotoUrls } from "../services/storage.js";

/** Routes & Dispatch + Driver endpoints + dashboard stats. */
export const dispatchRouter = Router();
dispatchRouter.use(requireAuth);

/**
 * Changes a report's status inside a transaction: history row + citizen notification.
 * `message` = text ng notification. Default yung karaniwang "is now <status>"; yung skip lang ang
 * nagpapasa ng sarili niyang message.
 */
async function setReportStatus(
  client: PoolClient,
  reportId: string,
  newStatus: string,
  userId: string,
  message: string = statusMessage(reportId, newStatus),
) {
  const cur = await client.query(`SELECT status FROM tbl_waste_reports WHERE report_id = $1 FOR UPDATE`, [reportId]);
  const old = cur.rows[0]?.status as string | undefined;
  if (!old || old === newStatus) return;
  await client.query(`UPDATE tbl_waste_reports SET status = $2, updated_at = NOW() WHERE report_id = $1`, [reportId, newStatus]);
  await client.query(
    `INSERT INTO tbl_report_status_history (report_id, old_status, new_status, changed_by) VALUES ($1, $2, $3, $4)`,
    [reportId, old, newStatus, userId],
  );
  await client.query(
    `INSERT INTO tbl_notifications (user_id, report_id, type, message)
     SELECT citizen_id, report_id, 'status_update', $2 FROM tbl_waste_reports WHERE report_id = $1`,
    [reportId, message],
  );
}

// ---------- Route generation ----------
interface Candidate {
  report_id: string;
  lat: number;
  lng: number;
  severity: string;
  submitted_at: Date;
}
const SEVERITY_RANK: Record<string, number> = { high: 0, medium: 1, low: 2, unassessed: 3 };

function haversine(a: Candidate, b: Candidate) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Nearest-neighbour ordering. The first stop is the highest priority report
 * (verified > AI > unassessed last; ties by longest waiting time); each next stop is
 * the closest remaining one.
 */
function orderStops(items: Candidate[]): Candidate[] {
  const rest = [...items].sort(
    (a, b) =>
      (SEVERITY_RANK[a.severity] ?? 3) - (SEVERITY_RANK[b.severity] ?? 3) ||
      +new Date(a.submitted_at) - +new Date(b.submitted_at),
  );
  const ordered = [rest.shift()!];
  while (rest.length) {
    const last = ordered[ordered.length - 1];
    let best = 0;
    for (let i = 1; i < rest.length; i++) if (haversine(last, rest[i]) < haversine(last, rest[best])) best = i;
    ordered.push(rest.splice(best, 1)[0]);
  }
  return ordered;
}

const createRouteSchema = z.object({ reportIds: z.array(z.string().uuid()).min(1).max(50) });

// POST /api/routes — Dispatcher creates a draft route from validated reports.
// Design: the schema has no road network table (pgr_dijkstra needs one from osm2pgrouting),
// so stops are ordered by nearest-neighbour and the LINESTRING is a straight-line path
// through the stops; total_distance_km is its geodesic length (a lower bound of road distance).
dispatchRouter.post("/routes", requireRole("dispatcher"), async (req, res) => {
  const parsed = createRouteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const ids = [...new Set(parsed.data.reportIds)];

  // "Nasa open route" = may stop sa route na hindi pa completed, PERO hindi kasama yung skipped na
  // stop. Tapos na yung skipped (hindi na babalikan ng driver), kaya hindi na niya hawak yung report
  // kahit bukas pa yung route niya. Dati kasama siya sa bilang, kaya yung na-skip na report hindi
  // maisama sa bagong route hanggang hindi completed yung buong lumang route.
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Race fix: dati nasa labas ng transaction yung availability check, kaya kapag dalawang dispatcher
    // ang sabay gumawa ng route sa iisang report, pareho silang pumapasa at napupunta yung report sa
    // dalawang draft route. Ngayon nilo-lock muna yung mga report (ayon sa report_id, pareho sa assign
    // at review, iwas deadlock) bago mag-check. Yung pangalawang request maghihintay sa lock, tapos
    // makikita na niya yung stop na ginawa ng nauna, kaya 409 na siya.
    // Hiwalay na query yung lock at yung check: kailangang bagong statement yung check para makita
    // niya yung na-commit habang naghihintay siya sa lock (READ COMMITTED).
    await client.query(
      `SELECT report_id FROM tbl_waste_reports WHERE report_id = ANY($1::uuid[]) ORDER BY report_id FOR UPDATE`,
      [ids],
    );
    const { rows } = await client.query<Candidate>(
      `SELECT w.report_id, ST_Y(w.location_geometry) AS lat, ST_X(w.location_geometry) AS lng,
              COALESCE(w.dispatcher_verified_severity::text, w.ai_severity_level::text) AS severity,
              w.submitted_at
         FROM tbl_waste_reports w
        WHERE w.report_id = ANY($1::uuid[]) AND w.status = 'validated'
          AND NOT EXISTS (SELECT 1 FROM tbl_route_stops s JOIN tbl_routes r ON r.route_id = s.route_id
                           WHERE s.report_id = w.report_id AND r.status <> 'completed'
                             AND s.stop_status <> 'skipped')`,
      [ids],
    );
    if (rows.length !== ids.length) {
      await client.query("ROLLBACK");
      const found = new Set(rows.map((r) => r.report_id));
      return res.status(409).json({
        error: "Some reports are missing, not validated, or already on an open route",
        invalidReportIds: ids.filter((i) => !found.has(i)),
      });
    }
    const ordered = orderStops(rows);

    const route = await client.query(`INSERT INTO tbl_routes (dispatcher_id) VALUES ($1) RETURNING route_id`, [
      req.user!.userId,
    ]);
    const routeId = route.rows[0].route_id as string;
    for (let i = 0; i < ordered.length; i++) {
      await client.query(`INSERT INTO tbl_route_stops (route_id, report_id, stop_sequence) VALUES ($1, $2, $3)`, [
        routeId,
        ordered[i].report_id,
        i + 1,
      ]);
    }
    if (ordered.length >= 2) {
      await client.query(
        `UPDATE tbl_routes SET route_geometry = g.geom,
                total_distance_km = ROUND((ST_Length(g.geom::geography) / 1000)::numeric, 2)
           FROM (SELECT ST_MakeLine(w.location_geometry ORDER BY s.stop_sequence) AS geom
                   FROM tbl_route_stops s JOIN tbl_waste_reports w ON w.report_id = s.report_id
                  WHERE s.route_id = $1) g
          WHERE route_id = $1`,
        [routeId],
      );
    } else {
      await client.query(`UPDATE tbl_routes SET total_distance_km = 0 WHERE route_id = $1`, [routeId]);
    }
    await client.query(
      `INSERT INTO tbl_audit_logs (user_id, action, entity_type, entity_id) VALUES ($1, 'route_created', 'route', $2)`,
      [req.user!.userId, routeId],
    );
    await client.query("COMMIT");
    return res.status(201).json({ routeId, stopOrder: ordered.map((o) => o.report_id) });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
});

// "Done" na yung stop kapag collected or skipped na (tapos na siyang puntahan ng driver). Parehong
// bilang ito sa ginagamit ng PATCH /driver/stops/:id para malaman kung tapos na yung buong route.
const DONE_STOP_COUNT_SQL = `(SELECT COUNT(*)::int FROM tbl_route_stops s
                               WHERE s.route_id = r.route_id AND s.stop_status IN ('collected', 'skipped'))`;

// GET /api/routes — route list with stop count, done stop count and assigned driver
dispatchRouter.get("/routes", requireRole("dispatcher", "admin"), async (_req, res) => {
  const { rows } = await query(
    `SELECT r.route_id, r.status, r.total_distance_km, r.created_at, ST_AsGeoJSON(r.route_geometry) AS route_geojson,
            (SELECT COUNT(*)::int FROM tbl_route_stops s WHERE s.route_id = r.route_id) AS stop_count,
            ${DONE_STOP_COUNT_SQL} AS done_stop_count,
            a.driver_id, u.full_name AS driver_name, a.assignment_status
       FROM tbl_routes r
       LEFT JOIN tbl_dispatch_assignments a ON a.route_id = r.route_id
       LEFT JOIN tbl_users u ON u.user_id = a.driver_id
      ORDER BY r.created_at DESC LIMIT 200`,
  );
  res.json(rows);
});

// GET /api/routes/:id — isang route lang, kasama na yung mga stop niya (para sa dispatcher route detail).
// Same fields sa list sa taas, plus `stops` na naka-sort ayon sa stop_sequence.
dispatchRouter.get("/routes/:id", requireRole("dispatcher", "admin"), async (req, res) => {
  const routeId = z.string().uuid().safeParse(req.params.id);
  if (!routeId.success) return res.status(400).json({ error: "Invalid route id" });

  const { rows } = await query(
    `SELECT r.route_id, r.status, r.total_distance_km, r.created_at, ST_AsGeoJSON(r.route_geometry) AS route_geojson,
            (SELECT COUNT(*)::int FROM tbl_route_stops s WHERE s.route_id = r.route_id) AS stop_count,
            ${DONE_STOP_COUNT_SQL} AS done_stop_count,
            a.driver_id, u.full_name AS driver_name, a.assignment_status,
            COALESCE((
              SELECT json_agg(json_build_object(
                       'stop_id', s.stop_id, 'stop_sequence', s.stop_sequence, 'stop_status', s.stop_status,
                       'report_id', w.report_id, 'category', w.category, 'landmark', w.landmark,
                       'severity', COALESCE(w.dispatcher_verified_severity::text, w.ai_severity_level::text))
                     ORDER BY s.stop_sequence)
                FROM tbl_route_stops s JOIN tbl_waste_reports w ON w.report_id = s.report_id
               WHERE s.route_id = r.route_id), '[]'::json) AS stops
       FROM tbl_routes r
       LEFT JOIN tbl_dispatch_assignments a ON a.route_id = r.route_id
       LEFT JOIN tbl_users u ON u.user_id = a.driver_id
      WHERE r.route_id = $1`,
    [routeId.data],
  );
  if (!rows[0]) return res.status(404).json({ error: "Route not found" });
  res.json(rows[0]);
});

// GET /api/drivers — active drivers for the assign dropdown
dispatchRouter.get("/drivers", requireRole("dispatcher", "admin"), async (_req, res) => {
  const { rows } = await query(
    `SELECT u.user_id, u.full_name, u.contact_number,
            EXISTS (SELECT 1 FROM tbl_dispatch_assignments a
                     WHERE a.driver_id = u.user_id AND a.assignment_status <> 'completed') AS has_active_route
       FROM tbl_users u WHERE u.user_role = 'driver' AND u.account_status = 'active'
      ORDER BY u.full_name`,
  );
  res.json(rows);
});

// POST /api/routes/:id/assign — assign a driver (tbl_dispatch_assignments)
const assignSchema = z.object({ driverId: z.string().uuid() });
dispatchRouter.post("/routes/:id/assign", requireRole("dispatcher"), async (req, res) => {
  const routeId = z.string().uuid().safeParse(req.params.id);
  const body = assignSchema.safeParse(req.body);
  if (!routeId.success || !body.success) return res.status(400).json({ error: "Invalid route id or driverId" });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const route = await client.query(`SELECT status FROM tbl_routes WHERE route_id = $1 FOR UPDATE`, [routeId.data]);
    if (!route.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Route not found" });
    }
    if (route.rows[0].status !== "draft") {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "Route is already dispatched or completed" });
    }
    // Lock the driver's row for the rest of the transaction: a suspension or a second assignment
    // for the same driver has to wait, so neither can slip in between this check and the insert.
    const driver = await client.query(
      `SELECT 1 FROM tbl_users WHERE user_id = $1 AND user_role = 'driver' AND account_status = 'active' FOR UPDATE`,
      [body.data.driverId],
    );
    if (!driver.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "driverId is not an active driver" });
    }
    const busy = await client.query(
      `SELECT 1 FROM tbl_dispatch_assignments WHERE driver_id = $1 AND assignment_status <> 'completed' LIMIT 1`,
      [body.data.driverId],
    );
    if (busy.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "Driver already has an open route" });
    }
    // Security review M5: habang draft pa yung route, pwede pang ma-reject o ma-mark as duplicate yung
    // report niya. Dati, pag in-assign yung route, nao-overwrite yung rejection at nagiging "assigned"
    // ulit. Kaya chine-check ulit dito na "validated" pa lahat. Naka-FOR UPDATE para hindi makasingit
    // yung review habang tumatakbo itong transaction.
    const stops = await client.query<{ report_id: string; status: string }>(
      `SELECT w.report_id, w.status
         FROM tbl_route_stops s JOIN tbl_waste_reports w ON w.report_id = s.report_id
        WHERE s.route_id = $1
        ORDER BY w.report_id
          FOR UPDATE OF w`,
      [routeId.data],
    );
    const notValidated = stops.rows.filter((s) => s.status !== "validated").map((s) => s.report_id);
    if (notValidated.length > 0) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        error: "Some reports on this route are no longer validated. Remove those stops or delete the draft route.",
        invalidReportIds: notValidated,
      });
    }
    const a = await client.query(
      `INSERT INTO tbl_dispatch_assignments (route_id, driver_id) VALUES ($1, $2) RETURNING assignment_id`,
      [routeId.data, body.data.driverId],
    );
    await client.query(`UPDATE tbl_routes SET status = 'dispatched' WHERE route_id = $1`, [routeId.data]);
    for (const s of stops.rows) await setReportStatus(client, s.report_id, "assigned", req.user!.userId);
    await client.query(
      `INSERT INTO tbl_audit_logs (user_id, action, entity_type, entity_id) VALUES ($1, 'route_assigned', 'route', $2)`,
      [req.user!.userId, routeId.data],
    );
    await client.query("COMMIT");
    return res.status(201).json({ assignmentId: a.rows[0].assignment_id });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
});

// ---------- Draft route cleanup (delete route / remove stop) ----------
// Lock order sa dalawang endpoint sa baba: route -> stops (ayon sa stop_id) -> reports (ayon sa
// report_id). Pareho ito sa assign (route muna, tapos reports ayon sa report_id) at sa driver stop
// update (stop + assignment muna bago report), kaya walang magkasalungat na pagkaka-lock (iwas deadlock).
// Yung POST /routes, reports lang (ayon sa report_id) yung nilo-lock, tapos puro bagong row na.
// Walang rate limiter dito, gaya ng ibang dispatcher endpoint sa file na ito.

/** Mga status na galing sa pagkaka-route. Ito lang yung ibinabalik sa "validated" kapag inalis sa route. */
const ROUTED_STATUSES = ["assigned", "in_progress"];

/**
 * true kapag may ibang route (hindi completed) na may buhay pang stop (hindi skipped) para sa report.
 * Hindi nagse-set ng "assigned" / "in_progress" yung draft route, kaya kapag ganun yung status ng
 * report sa draft, galing yun sa IBANG route na dispatched na (hal. lumang data mula sa race sa
 * POST /routes). Kapag ibinalik natin sa "validated", mawawala sa ayos yung report habang papunta na
 * yung driver doon, kaya hindi dapat galawin. Tawagin ito habang naka-lock na yung report.
 */
async function heldByAnotherRoute(client: PoolClient, reportId: string, routeId: string): Promise<boolean> {
  const other = await client.query(
    `SELECT 1 FROM tbl_route_stops s JOIN tbl_routes r ON r.route_id = s.route_id
      WHERE s.report_id = $1 AND s.route_id <> $2 AND r.status <> 'completed' AND s.stop_status <> 'skipped'
      LIMIT 1`,
    [reportId, routeId],
  );
  return other.rows.length > 0;
}

/** Nilo-lock yung route at chine-check na draft pa. Null kapag okay, kung hindi yung isasagot na error. */
async function lockDraftRoute(client: PoolClient, routeId: string): Promise<{ code: 404 | 409; error: string } | null> {
  const route = await client.query(`SELECT status FROM tbl_routes WHERE route_id = $1 FOR UPDATE`, [routeId]);
  if (!route.rows[0]) return { code: 404, error: "Route not found" };
  if (route.rows[0].status !== "draft") return { code: 409, error: "Only draft routes can be changed or deleted" };
  return null;
}

// DELETE /api/routes/:id — burahin yung draft route. Dati walang paraan para alisin yung draft, kaya
// yung mga report niya naiipit ("already on an open route") habambuhay.
dispatchRouter.delete("/routes/:id", requireRole("dispatcher", "admin"), async (req, res) => {
  const routeId = z.string().uuid().safeParse(req.params.id);
  if (!routeId.success) return res.status(400).json({ error: "Invalid route id" });
  const userId = req.user!.userId;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const blocked = await lockDraftRoute(client, routeId.data);
    if (blocked) {
      await client.query("ROLLBACK");
      return res.status(blocked.code).json({ error: blocked.error });
    }
    await client.query(`SELECT stop_id FROM tbl_route_stops WHERE route_id = $1 ORDER BY stop_id FOR UPDATE`, [
      routeId.data,
    ]);
    const reports = await client.query<{ report_id: string; status: string }>(
      `SELECT w.report_id, w.status FROM tbl_waste_reports w
        WHERE w.report_id IN (SELECT report_id FROM tbl_route_stops WHERE route_id = $1)
        ORDER BY w.report_id
          FOR UPDATE`,
      [routeId.data],
    );
    // Sa draft, kadalasan "validated" pa yung mga report (nagiging "assigned" lang sila pag na-assign),
    // kaya madalas walang babaguhin dito. Yung rejected / duplicate, hindi natin ginagalaw.
    const released: string[] = [];
    for (const r of reports.rows) {
      if (!ROUTED_STATUSES.includes(r.status)) continue;
      if (await heldByAnotherRoute(client, r.report_id, routeId.data)) continue; // hawak ng ibang route
      await setReportStatus(client, r.report_id, "validated", userId);
      released.push(r.report_id);
    }
    await client.query(`DELETE FROM tbl_route_stops WHERE route_id = $1`, [routeId.data]);
    await client.query(`DELETE FROM tbl_routes WHERE route_id = $1`, [routeId.data]);
    await client.query(
      `INSERT INTO tbl_audit_logs (user_id, action, entity_type, entity_id) VALUES ($1, 'route_deleted', 'route', $2)`,
      [userId, routeId.data],
    );
    await client.query("COMMIT");
    return res.json({ ok: true, reportIds: reports.rows.map((r) => r.report_id), releasedReportIds: released });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
});

// DELETE /api/routes/:id/stops/:stopId — alisin yung isang stop sa draft route. Para ito sa draft na
// may report na na-reject / na-duplicate: 409 lagi yung assign niya, kaya dati wala nang magagawa
// sa route na yun. Ngayon, alisin lang yung stop tapos i-assign ulit.
dispatchRouter.delete("/routes/:id/stops/:stopId", requireRole("dispatcher", "admin"), async (req, res) => {
  const routeId = z.string().uuid().safeParse(req.params.id);
  const stopId = z.string().uuid().safeParse(req.params.stopId);
  if (!routeId.success || !stopId.success) return res.status(400).json({ error: "Invalid route id or stop id" });
  const userId = req.user!.userId;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const blocked = await lockDraftRoute(client, routeId.data);
    if (blocked) {
      await client.query("ROLLBACK");
      return res.status(blocked.code).json({ error: blocked.error });
    }
    const stops = await client.query<{ stop_id: string; report_id: string; stop_sequence: number }>(
      `SELECT stop_id, report_id, stop_sequence FROM tbl_route_stops WHERE route_id = $1 ORDER BY stop_id FOR UPDATE`,
      [routeId.data],
    );
    const stop = stops.rows.find((s) => s.stop_id === stopId.data);
    if (!stop) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Stop not found on this route" });
    }
    if (stops.rows.length === 1) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "This is the last stop. Delete the route instead." });
    }
    const report = await client.query<{ status: string }>(
      `SELECT status FROM tbl_waste_reports WHERE report_id = $1 FOR UPDATE`,
      [stop.report_id],
    );
    // Ibinabalik lang sa "validated" kapag galing sa route yung status niya. Yung rejected / duplicate
    // (yun mismo yung dahilan kung bakit inaalis yung stop) nananatili sa status niya.
    // Hindi rin ibinabalik kapag ibang route (dispatched na) yung may hawak sa report.
    const wasRouted =
      ROUTED_STATUSES.includes(report.rows[0]?.status) &&
      !(await heldByAnotherRoute(client, stop.report_id, routeId.data));
    if (wasRouted) await setReportStatus(client, stop.report_id, "validated", userId);

    await client.query(`DELETE FROM tbl_route_stops WHERE stop_id = $1`, [stopId.data]);
    // Isara yung butas sa stop_sequence. Dalawang hakbang (negative muna) kasi may
    // UNIQUE (route_id, stop_sequence): kapag isang UPDATE lang, pwedeng magbanggaan yung mga row.
    await client.query(
      `UPDATE tbl_route_stops SET stop_sequence = -stop_sequence WHERE route_id = $1 AND stop_sequence > $2`,
      [routeId.data, stop.stop_sequence],
    );
    await client.query(
      `UPDATE tbl_route_stops SET stop_sequence = -stop_sequence - 1 WHERE route_id = $1 AND stop_sequence < 0`,
      [routeId.data],
    );
    // Iba na yung dadaanan, kaya kuwentahin ulit yung linya at layo (isang stop na lang = walang linya).
    await client.query(
      `UPDATE tbl_routes r
          SET route_geometry = CASE WHEN g.n >= 2 THEN g.geom END,
              total_distance_km = CASE WHEN g.n >= 2
                                       THEN ROUND((ST_Length(g.geom::geography) / 1000)::numeric, 2) ELSE 0 END
         FROM (SELECT COUNT(*)::int AS n, ST_MakeLine(w.location_geometry ORDER BY s.stop_sequence) AS geom
                 FROM tbl_route_stops s JOIN tbl_waste_reports w ON w.report_id = s.report_id
                WHERE s.route_id = $1) g
        WHERE r.route_id = $1`,
      [routeId.data],
    );
    await client.query(
      `INSERT INTO tbl_audit_logs (user_id, action, entity_type, entity_id) VALUES ($1, 'route_stop_removed', 'route', $2)`,
      [userId, routeId.data],
    );
    await client.query("COMMIT");
    return res.json({
      ok: true,
      removedReportId: stop.report_id,
      reportReturnedToValidated: wasRouted,
      stopCount: stops.rows.length - 1,
    });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
});

// GET /api/driver/route — the logged-in driver's current assignment with ordered stops
dispatchRouter.get("/driver/route", requireRole("driver"), async (req, res) => {
  const { rows } = await query(
    `SELECT a.assignment_id, a.assignment_status, r.route_id, r.total_distance_km,
            ST_AsGeoJSON(r.route_geometry) AS route_geojson,
            COALESCE((
              SELECT json_agg(json_build_object(
                       'stop_id', s.stop_id, 'stop_sequence', s.stop_sequence, 'stop_status', s.stop_status,
                       'planned_arrival', s.planned_arrival, 'actual_arrival', s.actual_arrival,
                       'report_id', w.report_id, 'category', w.category, 'landmark', w.landmark,
                       'description', w.description,
                       'severity', COALESCE(w.dispatcher_verified_severity::text, w.ai_severity_level::text),
                       'photo_url', (SELECT p.photo_url FROM tbl_report_photos p
                                      WHERE p.report_id = w.report_id ORDER BY p.uploaded_at LIMIT 1),
                       'latitude', ST_Y(w.location_geometry), 'longitude', ST_X(w.location_geometry))
                     ORDER BY s.stop_sequence)
                FROM tbl_route_stops s JOIN tbl_waste_reports w ON w.report_id = s.report_id
               WHERE s.route_id = r.route_id), '[]'::json) AS stops
       FROM tbl_dispatch_assignments a JOIN tbl_routes r ON r.route_id = a.route_id
      WHERE a.driver_id = $1 AND a.assignment_status <> 'completed'
      ORDER BY a.assigned_at DESC LIMIT 1`,
    [req.user!.userId],
  );
  const route = rows[0];
  if (!route) return res.json(null);
  // Hindi nakakabasa ng GET /reports/:id yung driver, kaya dito na natin isinasama yung severity,
  // description at unang photo ng bawat stop. Private yung bucket kaya signed link yung ibinabalik
  // (null kapag walang photo o hindi na-sign).
  const stops = route.stops as { photo_url: string | null }[];
  const links = await resolvePhotoUrls(stops.map((s) => s.photo_url ?? ""));
  stops.forEach((s, i) => { s.photo_url = s.photo_url ? links[i] : null; });
  res.json(route);
});

// PATCH /api/driver/stops/:id — mark a stop arrived / collected / skipped
const stopSchema = z.object({ status: z.enum(["arrived", "collected", "skipped"]) });
dispatchRouter.patch("/driver/stops/:id", requireRole("driver"), async (req, res) => {
  const stopId = z.string().uuid().safeParse(req.params.id);
  const body = stopSchema.safeParse(req.body);
  if (!stopId.success || !body.success) return res.status(400).json({ error: "Invalid stop id or status" });
  const userId = req.user!.userId;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Only the driver assigned to this stop's route may update it.
    // Race fix: naka-lock na rin yung assignment row (hindi lang yung stop). Dati, kapag sabay
    // na-update yung huling dalawang stop (hal. nag-sync yung offline queue ng driver), hindi nakikita
    // ng bawat isa yung hindi pa na-commit na update ng kabila, kaya pareho silang nagbibilang ng
    // "may 1 pang natitira" at hindi na nagiging completed yung route (busy na habambuhay yung driver).
    // Ngayon pila-pila na yung mga update ng iisang route, kaya tama yung bilang sa baba.
    const found = await client.query(
      `SELECT s.stop_id, s.route_id, s.report_id, s.stop_status, a.assignment_id
         FROM tbl_route_stops s JOIN tbl_dispatch_assignments a ON a.route_id = s.route_id
        WHERE s.stop_id = $1 AND a.driver_id = $2 FOR UPDATE OF s, a`,
      [stopId.data, userId],
    );
    const stop = found.rows[0];
    if (!stop) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Stop not found" });
    }
    if (stop.stop_status === "collected" || stop.stop_status === "skipped") {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: `Stop already ${stop.stop_status}` });
    }

    await client.query(
      `UPDATE tbl_route_stops SET stop_status = $2::stop_status,
              actual_arrival = CASE WHEN $2::text = 'skipped' THEN actual_arrival ELSE COALESCE(actual_arrival, NOW()) END
        WHERE stop_id = $1`,
      [stopId.data, body.data.status],
    );
    if (body.data.status === "arrived") await setReportStatus(client, stop.report_id, "in_progress", userId);
    if (body.data.status === "collected") await setReportStatus(client, stop.report_id, "resolved", userId);
    // Security review M4: kapag ni-skip, hindi nakolekta yung basura. Ibinabalik natin sa "validated"
    // (may status history row at notification, gawa ng setReportStatus) para maisama ulit sa bagong
    // route. Dati naiiwan siyang "assigned" / "in_progress" habambuhay.
    // Pwede na siyang isama agad sa bagong draft route kahit bukas pa itong route: hindi na binibilang
    // ng POST /routes yung skipped na stop bilang "nasa open route".
    // Sariling message yung notification dito ("postponed", hindi "is now Validated"). Same type pa rin.
    if (body.data.status === "skipped") {
      await setReportStatus(client, stop.report_id, "validated", userId, skippedMessage(stop.report_id));
    }

    // Assignment / route progress
    const left = await client.query(
      `SELECT COUNT(*)::int AS n FROM tbl_route_stops WHERE route_id = $1 AND stop_status IN ('pending', 'arrived')`,
      [stop.route_id],
    );
    const done = left.rows[0].n === 0;
    await client.query(`UPDATE tbl_dispatch_assignments SET assignment_status = $2::assignment_status WHERE assignment_id = $1`, [
      stop.assignment_id,
      done ? "completed" : "in_progress",
    ]);
    if (done) await client.query(`UPDATE tbl_routes SET status = 'completed' WHERE route_id = $1`, [stop.route_id]);
    await client.query(
      `INSERT INTO tbl_audit_logs (user_id, action, entity_type, entity_id) VALUES ($1, $2, 'route_stop', $3)`,
      [userId, `stop_${body.data.status}`, stopId.data],
    );
    await client.query("COMMIT");
    return res.json({ ok: true, routeCompleted: done });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
});

// GET /api/activity/mine — "My Activity": sariling audit log entries lang ng naka-login na staff
// (latest 100). Yung buong audit log, sa admin lang (GET /api/admin/audit-logs).
dispatchRouter.get("/activity/mine", requireRole("dispatcher", "admin"), async (req, res) => {
  const { rows } = await query(
    `SELECT audit_id, action, entity_type, entity_id, logged_at
       FROM tbl_audit_logs WHERE user_id = $1
      ORDER BY logged_at DESC LIMIT 100`,
    [req.user!.userId],
  );
  res.json(rows);
});

// GET /api/stats — dashboard KPIs
dispatchRouter.get("/stats", requireRole("dispatcher", "admin"), async (_req, res) => {
  const [byStatus, totals, routes, users] = await Promise.all([
    query(`SELECT status, COUNT(*)::int AS count FROM tbl_waste_reports GROUP BY status`),
    query(
      `SELECT COUNT(*)::int AS total_reports,
              COUNT(*) FILTER (WHERE submitted_at >= CURRENT_DATE)::int AS reports_today,
              COUNT(*) FILTER (WHERE status IN ('validated','assigned','in_progress')
                                 AND COALESCE(dispatcher_verified_severity::text, ai_severity_level::text) = 'high')::int AS open_high_severity,
              COUNT(*) FILTER (WHERE status = 'submitted')::int AS awaiting_review,
              ROUND((AVG(EXTRACT(EPOCH FROM (updated_at - submitted_at)) / 3600)
                     FILTER (WHERE status = 'resolved'))::numeric, 1) AS avg_resolution_hours
         FROM tbl_waste_reports`,
    ),
    query(`SELECT status, COUNT(*)::int AS count FROM tbl_routes GROUP BY status`),
    query(`SELECT COUNT(*)::int AS active_drivers FROM tbl_users WHERE user_role = 'driver' AND account_status = 'active'`),
  ]);
  const toMap = (r: { status: string; count: number }[]) => Object.fromEntries(r.map((x) => [x.status, x.count]));
  res.json({
    ...totals.rows[0],
    ...users.rows[0],
    reportsByStatus: toMap(byStatus.rows),
    routesByStatus: toMap(routes.rows),
  });
});
