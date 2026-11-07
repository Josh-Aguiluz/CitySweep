-- =============================================================
-- CitySweep — PostgreSQL + PostGIS schema
-- Source: Manuscript Appendix H (Data Dictionary)
-- Run:  psql "$DATABASE_URL" -f db/schema.sql
-- =============================================================

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgrouting;   -- needed later for route generation
CREATE EXTENSION IF NOT EXISTS pgcrypto;    -- gen_random_uuid()

-- ---------- ENUM types ----------
CREATE TYPE user_role        AS ENUM ('citizen', 'dispatcher', 'driver', 'admin');
CREATE TYPE account_status   AS ENUM ('active', 'suspended', 'deactivated');
CREATE TYPE report_category  AS ENUM ('uncollected', 'illegal_dumping', 'missed_schedule', 'other');
CREATE TYPE ai_severity      AS ENUM ('low', 'medium', 'high', 'unassessed');
CREATE TYPE severity_level   AS ENUM ('low', 'medium', 'high');
CREATE TYPE report_status    AS ENUM ('submitted', 'under_validation', 'validated', 'rejected',
                                      'duplicate', 'assigned', 'in_progress', 'resolved');
CREATE TYPE route_status     AS ENUM ('draft', 'dispatched', 'completed');
CREATE TYPE stop_status      AS ENUM ('pending', 'arrived', 'collected', 'skipped');
CREATE TYPE assignment_status AS ENUM ('assigned', 'in_progress', 'completed');

-- ---------- tbl_users ----------
CREATE TABLE tbl_users (
  user_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name       VARCHAR(100) NOT NULL,
  email           VARCHAR(100) NOT NULL UNIQUE,
  contact_number  VARCHAR(20),
  password_hash   VARCHAR(255) NOT NULL,
  user_role       user_role NOT NULL DEFAULT 'citizen',
  account_status  account_status NOT NULL DEFAULT 'active',
  created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ---------- tbl_waste_reports ----------
CREATE TABLE tbl_waste_reports (
  report_id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  citizen_id                    UUID NOT NULL REFERENCES tbl_users(user_id),
  location_geometry             GEOMETRY(Point, 4326) NOT NULL,
  description                   TEXT,
  landmark                      VARCHAR(255),
  category                      report_category NOT NULL,
  ai_severity_level             ai_severity NOT NULL DEFAULT 'unassessed',
  dispatcher_verified_severity  severity_level,
  ai_confidence_score           DECIMAL(3,2) CHECK (ai_confidence_score BETWEEN 0 AND 1),
  status                        report_status NOT NULL DEFAULT 'submitted',
  duplicate_of                  UUID REFERENCES tbl_waste_reports(report_id),
  client_uuid                   UUID UNIQUE,  -- offline-queue id; prevents duplicate submissions on retry
  submitted_at                  TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at                    TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT duplicate_only_when_duplicate
    CHECK ((status = 'duplicate') = (duplicate_of IS NOT NULL))
);
CREATE INDEX idx_reports_geom   ON tbl_waste_reports USING GIST (location_geometry);
CREATE INDEX idx_reports_status ON tbl_waste_reports (status);
CREATE INDEX idx_reports_citizen ON tbl_waste_reports (citizen_id);

-- ---------- tbl_report_photos ----------
CREATE TABLE tbl_report_photos (
  photo_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id    UUID NOT NULL REFERENCES tbl_waste_reports(report_id) ON DELETE CASCADE,
  photo_url    VARCHAR(2048) NOT NULL,
  uploaded_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ---------- tbl_report_status_history ----------
CREATE TABLE tbl_report_status_history (
  history_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id   UUID NOT NULL REFERENCES tbl_waste_reports(report_id) ON DELETE CASCADE,
  old_status  report_status,           -- NULL on the first record
  new_status  report_status NOT NULL,
  changed_by  UUID NOT NULL REFERENCES tbl_users(user_id),
  changed_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ---------- tbl_routes ----------
CREATE TABLE tbl_routes (
  route_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispatcher_id      UUID NOT NULL REFERENCES tbl_users(user_id),
  route_geometry     GEOMETRY(LineString, 4326),
  total_distance_km  DECIMAL(10,2),
  status             route_status NOT NULL DEFAULT 'draft',
  created_at         TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ---------- tbl_route_stops ----------
CREATE TABLE tbl_route_stops (
  stop_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id         UUID NOT NULL REFERENCES tbl_routes(route_id) ON DELETE CASCADE,
  report_id        UUID NOT NULL REFERENCES tbl_waste_reports(report_id),
  stop_sequence    INT NOT NULL,
  stop_status      stop_status NOT NULL DEFAULT 'pending',
  planned_arrival  TIMESTAMP,
  actual_arrival   TIMESTAMP,
  UNIQUE (route_id, stop_sequence)
);

-- ---------- tbl_dispatch_assignments ----------
CREATE TABLE tbl_dispatch_assignments (
  assignment_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id           UUID NOT NULL UNIQUE REFERENCES tbl_routes(route_id),
  driver_id          UUID NOT NULL REFERENCES tbl_users(user_id),
  assignment_status  assignment_status NOT NULL DEFAULT 'assigned',
  assigned_at        TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ---------- tbl_notifications ----------
CREATE TABLE tbl_notifications (
  notification_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES tbl_users(user_id),
  report_id        UUID REFERENCES tbl_waste_reports(report_id),
  type             VARCHAR(50) NOT NULL,
  message          TEXT,       -- not in Appendix H yet; needed by the Alerts screen (add to Data Dictionary)
  is_read          BOOLEAN NOT NULL DEFAULT FALSE,  -- same note as above
  sent_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ---------- tbl_audit_logs ----------
CREATE TABLE tbl_audit_logs (
  audit_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES tbl_users(user_id),
  action       VARCHAR(100) NOT NULL,
  entity_type  VARCHAR(50) NOT NULL,
  entity_id    UUID,
  logged_at    TIMESTAMP NOT NULL DEFAULT NOW()
);
