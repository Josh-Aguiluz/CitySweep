-- SPDX-License-Identifier: HAU
-- =============================================================
-- CitySweep - migration 001: performance indexes (Table 3)
-- Target: heatmap / clusters / reports list queries within 3 s at 1,000 records
--         and 50 concurrent requests.
-- Run:  psql "$DATABASE_URL" -f db/migrations/001_perf_indexes.sql
--
-- Hindi ginalaw yung schema.sql. Dagdag lang ito sa mga index na nandoon na
-- (idx_reports_geom, idx_reports_status, idx_reports_citizen).
-- Naka-IF NOT EXISTS lahat kaya safe ulitin kahit ilang beses.
-- =============================================================

-- 1) Reports list (GET /reports): ORDER BY submitted_at DESC, report_id DESC LIMIT/OFFSET.
--    Kapag walang ganitong index, sino-sort ni Postgres yung buong table bawat request kahit
--    20 rows lang yung kailangan. Gumagana rin ito sa sort=asc (binabasa lang pabaliktad).
CREATE INDEX IF NOT EXISTS idx_reports_submitted
  ON tbl_waste_reports (submitted_at DESC, report_id DESC);

-- 2) Heatmap (GET /reports/heatmap): status IN (validated, assigned, in_progress) AND last 30 days.
--    Pati yung reports list kapag may status filter + date range, at yung clusters
--    (status = 'validated') nakikinabang dito. Yung lumang idx_reports_status ay status lang,
--    kaya kailangan pa ring basahin yung mga lumang row para i-check yung date.
CREATE INDEX IF NOT EXISTS idx_reports_status_submitted
  ON tbl_waste_reports (status, submitted_at DESC);

-- 3) Thumbnail ng reports list: (SELECT photo_url ... WHERE report_id = ? ORDER BY uploaded_at LIMIT 1)
--    tumatakbo kada row ng list. Walang kahit anong index sa report_id ng tbl_report_photos
--    (hindi gumagawa ng index yung foreign key), kaya dati buong photos table yung binabasa kada row.
--    Nakakatulong din ito sa GET /reports/mine, GET /reports/:id at GET /driver/route.
CREATE INDEX IF NOT EXISTS idx_report_photos_report
  ON tbl_report_photos (report_id, uploaded_at);

-- I-update yung statistics para gamitin agad ng planner yung mga bagong index.
ANALYZE tbl_waste_reports;
ANALYZE tbl_report_photos;

-- Notes (walang ginawang index para dito, sadya):
--  * Clusters (GET /reports/clusters): ST_ClusterDBSCAN ay window function sa lahat ng validated
--    na report, kaya walang index na magpapabilis sa mismong clustering. Yung filter niya
--    (status = 'validated') sakop na ng idx_reports_status / idx_reports_status_submitted.
--  * Search (?q=) ay ILIKE '%...%' sa report_id at landmark. Hindi ito nagagamitan ng normal na
--    index (kailangan ng pg_trgm). Sa 1,000 records mabilis pa rin ang sequential scan, kaya
--    hindi muna nilagyan. Balikan kapag umabot na ng sampu-sampung libo yung reports.
