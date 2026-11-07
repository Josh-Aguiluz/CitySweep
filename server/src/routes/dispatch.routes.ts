import { Router } from "express";
import { query } from "../db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

/**
 * Routes & Dispatch + Driver endpoints.
 * Most of this is TODO — see CHECKLIST.md "Routing (pgRouting)".
 */
export const dispatchRouter = Router();
dispatchRouter.use(requireAuth);

// POST /api/routes — Dispatcher creates a route from an approved cluster.
// Steps (manuscript Method): order stops by severity (verified > AI > unassessed last),
// ties by waiting time, then pgr_dijkstra between consecutive stops, save LINESTRING + distance.
dispatchRouter.post("/routes", requireRole("dispatcher"), async (_req, res) => {
  res.status(501).json({ error: "Not implemented yet — pgRouting route generation" });
});

// POST /api/routes/:id/assign — assign a driver (tbl_dispatch_assignments)
dispatchRouter.post("/routes/:id/assign", requireRole("dispatcher"), async (_req, res) => {
  res.status(501).json({ error: "Not implemented yet" });
});

// GET /api/driver/route — the logged-in driver's current assignment with ordered stops
dispatchRouter.get("/driver/route", requireRole("driver"), async (req, res) => {
  const { rows } = await query(
    `SELECT a.assignment_id, a.assignment_status, r.route_id, r.total_distance_km,
            ST_AsGeoJSON(r.route_geometry) AS route_geojson
       FROM tbl_dispatch_assignments a JOIN tbl_routes r ON r.route_id = a.route_id
      WHERE a.driver_id = $1 AND a.assignment_status <> 'completed'
      ORDER BY a.assigned_at DESC LIMIT 1`,
    [req.user!.userId],
  );
  res.json(rows[0] ?? null);
});

// PATCH /api/driver/stops/:id — mark a stop arrived / collected / skipped
dispatchRouter.patch("/driver/stops/:id", requireRole("driver"), async (_req, res) => {
  res.status(501).json({ error: "Not implemented yet" });
});
