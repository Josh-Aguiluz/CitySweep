# CitySweep data dictionary

Derived from `server/db/`, applied in this order:

1. `schema.sql`: extensions, enum types, 9 tables, 3 indexes.
2. `migrations/001_perf_indexes.sql`: 3 more indexes.
3. `migrations/002_password_changed_at.sql`: one column on `tbl_users`.

`seed.sql` only inserts demo rows and defines no structure, so it is not covered.

## Conventions

- Every primary key is a `UUID` with default `gen_random_uuid()`.
- "Nullable: no" means the column is `NOT NULL`.
- Foreign keys have no `ON DELETE` rule unless one is shown, so deleting a referenced row is refused.
- A primary key or `UNIQUE` constraint also creates a unique index. Those are listed under "Indexes" as implicit.
- Postgres does not index foreign key columns by itself. Only the indexes listed exist.
- All timestamps are `TIMESTAMP` (without time zone) except `tbl_users.password_changed_at`, which is `TIMESTAMPTZ`.

## Extensions

| Extension | Used for |
|---|---|
| `postgis` | `GEOMETRY` columns and spatial functions |
| `pgrouting` | Installed for later route generation |
| `pgcrypto` | `gen_random_uuid()` |

## Enum types

| Type | Values |
|---|---|
| `user_role` | `citizen`, `dispatcher`, `driver`, `admin` |
| `account_status` | `active`, `suspended`, `deactivated` |
| `report_category` | `uncollected`, `illegal_dumping`, `missed_schedule`, `other` |
| `ai_severity` | `low`, `medium`, `high`, `unassessed` |
| `severity_level` | `low`, `medium`, `high` |
| `report_status` | `submitted`, `under_validation`, `validated`, `rejected`, `duplicate`, `assigned`, `in_progress`, `resolved` |
| `route_status` | `draft`, `dispatched`, `completed` |
| `stop_status` | `pending`, `arrived`, `collected`, `skipped` |
| `assignment_status` | `assigned`, `in_progress`, `completed` |

---

## tbl_users

Purpose: every account (citizens and staff), with role and account status.

| Column | Type | Nullable | Default | Constraints / FK |
|---|---|---|---|---|
| `user_id` | `UUID` | no | `gen_random_uuid()` | Primary key |
| `full_name` | `VARCHAR(100)` | no | | |
| `email` | `VARCHAR(100)` | no | | `UNIQUE` |
| `contact_number` | `VARCHAR(20)` | yes | | Not unique |
| `password_hash` | `VARCHAR(255)` | no | | |
| `user_role` | `user_role` | no | `'citizen'` | |
| `account_status` | `account_status` | no | `'active'` | |
| `created_at` | `TIMESTAMP` | no | `NOW()` | |
| `updated_at` | `TIMESTAMP` | no | `NOW()` | No trigger; set by the application |
| `password_changed_at` | `TIMESTAMPTZ` | yes | | Added by migration 002. `NULL` means never changed |

Indexes: primary key on `user_id` (implicit); unique on `email` (implicit).

## tbl_waste_reports

Purpose: one waste report from a citizen, with its location, severity and current status.

| Column | Type | Nullable | Default | Constraints / FK |
|---|---|---|---|---|
| `report_id` | `UUID` | no | `gen_random_uuid()` | Primary key |
| `citizen_id` | `UUID` | no | | FK → `tbl_users(user_id)` |
| `location_geometry` | `GEOMETRY(Point, 4326)` | no | | |
| `description` | `TEXT` | yes | | |
| `landmark` | `VARCHAR(255)` | yes | | |
| `category` | `report_category` | no | | |
| `ai_severity_level` | `ai_severity` | no | `'unassessed'` | |
| `dispatcher_verified_severity` | `severity_level` | yes | | |
| `ai_confidence_score` | `DECIMAL(3,2)` | yes | | `CHECK (ai_confidence_score BETWEEN 0 AND 1)` |
| `status` | `report_status` | no | `'submitted'` | |
| `duplicate_of` | `UUID` | yes | | FK → `tbl_waste_reports(report_id)` (self-reference) |
| `client_uuid` | `UUID` | yes | | `UNIQUE`; id made on the phone, stops duplicate submissions on retry |
| `submitted_at` | `TIMESTAMP` | no | `NOW()` | |
| `updated_at` | `TIMESTAMP` | no | `NOW()` | No trigger; set by the application |

Table constraint `duplicate_only_when_duplicate`: `CHECK ((status = 'duplicate') = (duplicate_of IS NOT NULL))`. A report has a `duplicate_of` exactly when its status is `duplicate`.

Indexes:

| Index | Columns | Source |
|---|---|---|
| Primary key | `report_id` | implicit |
| Unique | `client_uuid` | implicit |
| `idx_reports_geom` | `location_geometry` (GIST) | `schema.sql` |
| `idx_reports_status` | `status` | `schema.sql` |
| `idx_reports_citizen` | `citizen_id` | `schema.sql` |
| `idx_reports_submitted` | `submitted_at DESC, report_id DESC` | migration 001 |
| `idx_reports_status_submitted` | `status, submitted_at DESC` | migration 001 |

## tbl_report_photos

Purpose: the photos attached to a report (storage path or URL per photo).

| Column | Type | Nullable | Default | Constraints / FK |
|---|---|---|---|---|
| `photo_id` | `UUID` | no | `gen_random_uuid()` | Primary key |
| `report_id` | `UUID` | no | | FK → `tbl_waste_reports(report_id)` `ON DELETE CASCADE` |
| `photo_url` | `VARCHAR(2048)` | no | | |
| `uploaded_at` | `TIMESTAMP` | no | `NOW()` | |

Indexes: primary key on `photo_id` (implicit); `idx_report_photos_report` on `report_id, uploaded_at` (migration 001).

## tbl_report_status_history

Purpose: one row per report status change, with who made it.

| Column | Type | Nullable | Default | Constraints / FK |
|---|---|---|---|---|
| `history_id` | `UUID` | no | `gen_random_uuid()` | Primary key |
| `report_id` | `UUID` | no | | FK → `tbl_waste_reports(report_id)` `ON DELETE CASCADE` |
| `old_status` | `report_status` | yes | | `NULL` on the first row of a report |
| `new_status` | `report_status` | no | | |
| `changed_by` | `UUID` | no | | FK → `tbl_users(user_id)` |
| `changed_at` | `TIMESTAMP` | no | `NOW()` | |

Indexes: primary key on `history_id` (implicit) only.

## tbl_routes

Purpose: a collection route made by a dispatcher, with its line, distance and status.

| Column | Type | Nullable | Default | Constraints / FK |
|---|---|---|---|---|
| `route_id` | `UUID` | no | `gen_random_uuid()` | Primary key |
| `dispatcher_id` | `UUID` | no | | FK → `tbl_users(user_id)` |
| `route_geometry` | `GEOMETRY(LineString, 4326)` | yes | | |
| `total_distance_km` | `DECIMAL(10,2)` | yes | | |
| `status` | `route_status` | no | `'draft'` | |
| `created_at` | `TIMESTAMP` | no | `NOW()` | |

Indexes: primary key on `route_id` (implicit) only.

## tbl_route_stops

Purpose: the ordered stops of a route, each pointing at one report.

| Column | Type | Nullable | Default | Constraints / FK |
|---|---|---|---|---|
| `stop_id` | `UUID` | no | `gen_random_uuid()` | Primary key |
| `route_id` | `UUID` | no | | FK → `tbl_routes(route_id)` `ON DELETE CASCADE` |
| `report_id` | `UUID` | no | | FK → `tbl_waste_reports(report_id)` |
| `stop_sequence` | `INT` | no | | Part of `UNIQUE (route_id, stop_sequence)` |
| `stop_status` | `stop_status` | no | `'pending'` | |
| `planned_arrival` | `TIMESTAMP` | yes | | |
| `actual_arrival` | `TIMESTAMP` | yes | | |

Table constraint: `UNIQUE (route_id, stop_sequence)`.

Indexes: primary key on `stop_id` (implicit); unique on `route_id, stop_sequence` (implicit). There is no index on `report_id` and no constraint that stops one report from being on several routes.

## tbl_dispatch_assignments

Purpose: which driver a route is assigned to, and how far the driver is.

| Column | Type | Nullable | Default | Constraints / FK |
|---|---|---|---|---|
| `assignment_id` | `UUID` | no | `gen_random_uuid()` | Primary key |
| `route_id` | `UUID` | no | | `UNIQUE`; FK → `tbl_routes(route_id)` |
| `driver_id` | `UUID` | no | | FK → `tbl_users(user_id)` |
| `assignment_status` | `assignment_status` | no | `'assigned'` | |
| `assigned_at` | `TIMESTAMP` | no | `NOW()` | |

Indexes: primary key on `assignment_id` (implicit); unique on `route_id` (implicit), so a route has at most one assignment. There is no index on `driver_id`.

## tbl_notifications

Purpose: in-app notifications for a user, usually about one of their reports.

| Column | Type | Nullable | Default | Constraints / FK |
|---|---|---|---|---|
| `notification_id` | `UUID` | no | `gen_random_uuid()` | Primary key |
| `user_id` | `UUID` | no | | FK → `tbl_users(user_id)` |
| `report_id` | `UUID` | yes | | FK → `tbl_waste_reports(report_id)` |
| `type` | `VARCHAR(50)` | no | | |
| `message` | `TEXT` | yes | | Schema comment: not in Appendix H yet |
| `is_read` | `BOOLEAN` | no | `FALSE` | Schema comment: not in Appendix H yet |
| `sent_at` | `TIMESTAMP` | no | `NOW()` | |

Indexes: primary key on `notification_id` (implicit) only.

## tbl_audit_logs

Purpose: a log of who did what to which record.

| Column | Type | Nullable | Default | Constraints / FK |
|---|---|---|---|---|
| `audit_id` | `UUID` | no | `gen_random_uuid()` | Primary key |
| `user_id` | `UUID` | no | | FK → `tbl_users(user_id)` |
| `action` | `VARCHAR(100)` | no | | |
| `entity_type` | `VARCHAR(50)` | no | | |
| `entity_id` | `UUID` | yes | | No foreign key; the target table depends on `entity_type` |
| `logged_at` | `TIMESTAMP` | no | `NOW()` | |

Indexes: primary key on `audit_id` (implicit) only.

---

## Delete behaviour

| Deleting a row in | Effect |
|---|---|
| `tbl_waste_reports` | Its photos and status history rows are deleted with it (`CASCADE`). Refused while a route stop, a notification or another report's `duplicate_of` still points at it. |
| `tbl_routes` | Its stops are deleted with it (`CASCADE`). Refused while an assignment points at it. |
| `tbl_users` | Refused while any report, status history row, route, assignment, notification or audit entry points at the user. |

## Entity relationship diagram

```mermaid
erDiagram
    tbl_users ||--o{ tbl_waste_reports : "citizen_id"
    tbl_users ||--o{ tbl_report_status_history : "changed_by"
    tbl_users ||--o{ tbl_routes : "dispatcher_id"
    tbl_users ||--o{ tbl_dispatch_assignments : "driver_id"
    tbl_users ||--o{ tbl_notifications : "user_id"
    tbl_users ||--o{ tbl_audit_logs : "user_id"
    tbl_waste_reports ||--o{ tbl_waste_reports : "duplicate_of"
    tbl_waste_reports ||--o{ tbl_report_photos : "report_id"
    tbl_waste_reports ||--o{ tbl_report_status_history : "report_id"
    tbl_waste_reports ||--o{ tbl_route_stops : "report_id"
    tbl_waste_reports ||--o{ tbl_notifications : "report_id"
    tbl_routes ||--o{ tbl_route_stops : "route_id"
    tbl_routes ||--o| tbl_dispatch_assignments : "route_id"

    tbl_users {
        uuid user_id PK
        varchar full_name
        varchar email UK
        varchar contact_number
        varchar password_hash
        user_role user_role
        account_status account_status
        timestamp created_at
        timestamp updated_at
        timestamptz password_changed_at
    }
    tbl_waste_reports {
        uuid report_id PK
        uuid citizen_id FK
        geometry location_geometry
        text description
        varchar landmark
        report_category category
        ai_severity ai_severity_level
        severity_level dispatcher_verified_severity
        decimal ai_confidence_score
        report_status status
        uuid duplicate_of FK
        uuid client_uuid UK
        timestamp submitted_at
        timestamp updated_at
    }
    tbl_report_photos {
        uuid photo_id PK
        uuid report_id FK
        varchar photo_url
        timestamp uploaded_at
    }
    tbl_report_status_history {
        uuid history_id PK
        uuid report_id FK
        report_status old_status
        report_status new_status
        uuid changed_by FK
        timestamp changed_at
    }
    tbl_routes {
        uuid route_id PK
        uuid dispatcher_id FK
        geometry route_geometry
        decimal total_distance_km
        route_status status
        timestamp created_at
    }
    tbl_route_stops {
        uuid stop_id PK
        uuid route_id FK
        uuid report_id FK
        int stop_sequence
        stop_status stop_status
        timestamp planned_arrival
        timestamp actual_arrival
    }
    tbl_dispatch_assignments {
        uuid assignment_id PK
        uuid route_id FK
        uuid driver_id FK
        assignment_status assignment_status
        timestamp assigned_at
    }
    tbl_notifications {
        uuid notification_id PK
        uuid user_id FK
        uuid report_id FK
        varchar type
        text message
        boolean is_read
        timestamp sent_at
    }
    tbl_audit_logs {
        uuid audit_id PK
        uuid user_id FK
        varchar action
        varchar entity_type
        uuid entity_id
        timestamp logged_at
    }
```

`tbl_audit_logs.entity_id` has no foreign key, so it has no relationship line other than `user_id`.
