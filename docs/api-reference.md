# CitySweep API reference

Derived only from `server/src/index.ts` and `server/src/routes/*.ts` (plus the middleware those files call). It describes what the code does today, not what is planned.

- Base path: every endpoint below is under `/api`.
- Bodies are JSON, limited to 1 MB.
- Authenticated endpoints need `Authorization: Bearer <token>` (the JWT returned by login / register).
- Roles: `citizen`, `dispatcher`, `driver`, `admin`. "Any" means any logged-in role.

## Contents

1. [Rules that apply to every endpoint](#1-rules-that-apply-to-every-endpoint)
2. [Rate limits](#2-rate-limits)
3. [Health](#3-health)
4. [Auth router: `/api/auth`](#4-auth-router-apiauth)
5. [Reports router: `/api/reports`](#5-reports-router-apireports)
6. [Dispatch router: `/api`](#6-dispatch-router-api)
7. [Admin router: `/api/admin`](#7-admin-router-apiadmin)
8. [Notifications router: `/api/notifications`](#8-notifications-router-apinotifications)
9. [Doc mismatches](#doc-mismatches)

---

## 1. Rules that apply to every endpoint

### Error body shapes

| Shape | When |
|---|---|
| `{ "error": "<message>" }` | Almost every error. |
| `{ "error": { "formErrors": [...], "fieldErrors": { "<field>": [...] } } }` | A body or query failed its zod schema (the endpoint tables call this "validation 400"). |
| `{ "error": "...", "reportId": "<uuid>" }` | 409 from `POST /reports/photo-upload-url`. |
| `{ "error": "...", "invalidReportIds": ["<uuid>", ...] }` | 409 from `POST /routes` and `POST /routes/:id/assign`. |

Unless an endpoint says "strict", unknown body fields are ignored, not rejected.

### Errors any endpoint can return

| Status | Body | Condition |
|---|---|---|
| 400 | `{ "error": "Bad request" }` | Malformed JSON, or a NUL character (`\0`) anywhere in the body or query string. Checked before authentication. |
| 413 | `{ "error": "Bad request" }` | Body larger than 1 MB. |
| 500 | `{ "error": "Internal server error" }` | Any unhandled error. |

### Errors every authenticated endpoint can return

| Status | Body | Condition |
|---|---|---|
| 401 | `{ "error": "Missing token" }` | No `Authorization: Bearer ...` header. |
| 401 | `{ "error": "Invalid or expired token" }` | Bad signature, expired, or issued before the account's last password change. |
| 401 | `{ "error": "Account is not active" }` | The account no longer exists, or is `suspended` / `deactivated`. Checked on every request. |
| 403 | `{ "error": "Forbidden for this role" }` | Logged in, but the role is not in the endpoint's allowed roles. |

The role is read from the database on every request, not from the token, so a role change applies on the next request.

These four are not repeated in the endpoint tables below. Each endpoint lists only its own errors.

### Routing quirk

The dispatch router is mounted on `/api` itself and requires a token for everything that reaches it. A request to an unknown `/api/...` path, or to `/api/admin/...` and `/api/notifications/...`, passes through that token check first. An unknown path without a token therefore answers 401, not 404.

---

## 2. Rate limits

All windows are 15 minutes. A request counts as soon as it reaches the limiter, including requests that then fail validation.

| Limiter | Endpoints | Limit | Counted per | 429 body |
|---|---|---|---|---|
| Auth | `POST /auth/register` and `POST /auth/login` (one shared counter) | 20 | IP address | Default express-rate-limit message (not the `{ error }` shape) |
| Password | `POST /auth/change-password` | 10 | User | `{ "error": "Too many password change attempts. Please try again later." }` |
| Profile | `PATCH /auth/me` | 20 | User | `{ "error": "Too many profile updates. Please try again later." }` |
| Photo upload | `POST /reports/photo-upload-url` | 60 | User | `{ "error": "Too many photo uploads. Please try again later." }` |
| Report submit | `POST /reports` | 20 | User | `{ "error": "Too many reports submitted. Please try again later." }` |

No other endpoint is rate limited.

With `TRUST_PROXY` unset (default 0), the per-IP limiter sees the address of whatever connects to the server directly.

---

## 3. Health

### `GET /api/health`

- Roles: public.
- 200: `{ "ok": true, "service": "citysweep-api" }`

---

## 4. Auth router: `/api/auth`

### `POST /auth/register`

Creates a citizen account. Staff accounts are created by an admin (`POST /admin/users`).

- Roles: public. Rate limit: Auth.

| Body field | Type | Rules |
|---|---|---|
| `fullName` | string | 2 to 100 characters |
| `contactNumber` | string | required, at most 20 characters, no format check |
| `email` | string | valid email, at most 100 characters; stored in lower case |
| `password` | string | at least 8 characters |
| `agreedToPrivacyNotice` | boolean | must be `true` |
| `confirmedAdult` | boolean | must be `true` |

- 201: `{ "token": "<jwt>", "user": { "userId": "<uuid>", "role": "citizen" } }`

| Status | Condition |
|---|---|
| 400 | Validation 400. |
| 409 | `Email already registered`. |
| 429 | Auth limiter. |

### `POST /auth/login`

- Roles: public. Rate limit: Auth.

| Body field | Type | Rules |
|---|---|---|
| `identifier` | string | non-empty; matched against the email (case-insensitive) or the contact number (exact) |
| `password` | string | non-empty |

- 200: `{ "token": "<jwt>", "user": { "userId": "<uuid>", "role": "<role>", "fullName": "<string>" } }`
- Side effect: `login` audit entry.

| Status | Condition |
|---|---|
| 400 | `Missing credentials`: either field is missing, empty, or not a string. |
| 401 | `Incorrect email/phone or password`: no matching account, or wrong password. |
| 403 | `Account is not active`: correct password, but the account is suspended or deactivated. |
| 429 | Auth limiter. |

### `POST /auth/refresh`

Exchanges a still-valid token for a new one. Role and account status are re-read from the database.

- Roles: any. No body.
- 200: `{ "token": "<jwt>", "user": { "userId": "<uuid>", "role": "<role>" } }`

| Status | Condition |
|---|---|
| 401 | `Invalid or expired token`: the token is older than the last password change (re-checked here). |
| 403 | `Account is not active`: the account stopped being active between the token check and this handler. |

### `POST /auth/logout`

Tokens are stateless, so nothing is revoked; the client discards the token.

- Roles: any. No body.
- 200: `{ "ok": true }`
- Side effect: `logout` audit entry.
- No endpoint-specific errors.

### `POST /auth/change-password`

- Roles: any. Rate limit: Password.

| Body field | Type | Rules |
|---|---|---|
| `currentPassword` | string | at least 1 character |
| `newPassword` | string | at least 8 characters |

- 200: `{ "ok": true, "token": "<jwt>" }`. The returned token is the only one that still works: every token issued earlier (including the one used for this request) is now a 401.
- Side effect: `password_changed` audit entry.

| Status | Condition |
|---|---|
| 400 | Validation 400. |
| 400 | `Current password is incorrect` (deliberately not a 401). |
| 400 | `New password must be different from the current password`. |
| 429 | Password limiter. |

### `GET /auth/me`

- Roles: any.
- 200: `{ "user_id", "full_name", "email", "contact_number", "user_role" }`, or `null` if the row is not found.
- No endpoint-specific errors.

### `PATCH /auth/me`

Updates the caller's own name and contact number. The user id always comes from the token.

- Roles: any. Rate limit: Profile.
- Body is **strict**: any field other than the two below is a 400.

| Body field | Type | Rules |
|---|---|---|
| `fullName` | string, optional | trimmed, 2 to 100 characters |
| `contactNumber` | string, optional | trimmed; optional leading `+`, then 7 to 20 characters from digits, space, `(`, `)`, `-` |

At least one of the two must be present. A field that is not sent keeps its old value, so the contact number cannot be cleared.

- 200: same object as `GET /auth/me`.
- Side effect: `profile_updated` audit entry.

| Status | Condition |
|---|---|
| 400 | Validation 400: bad value, unknown field, or neither field sent (`Nothing to update`). |
| 404 | `Account not found`. |
| 409 | `That contact number is already used by another account`. |
| 429 | Profile limiter. |

---

## 5. Reports router: `/api/reports`

Every endpoint here requires a token.

### `POST /reports/photo-upload-url`

Returns a signed URL so the app can upload one photo straight to storage.

- Roles: citizen. Rate limit: Photo upload.

| Body field | Type | Rules |
|---|---|---|
| `clientUuid` | string | UUID |
| `index` | number | integer, 0 to 4 (at most 5 photos per report) |
| `mimeType` | string | `image/jpeg`, `image/png` or `image/webp` |

- 200: `{ "uploadUrl": "<string>", "path": "<userId>/<clientUuid>/<index>.<ext>", "mimeType": "<string>", "maxBytes": 5242880 }`

| Status | Condition |
|---|---|
| 400 | Validation 400. |
| 409 | `Report already submitted`, with `reportId`: the caller already has a report with this `clientUuid`. |
| 429 | Photo upload limiter. |
| 502 | `Could not create the upload URL. Please try again.` |
| 503 | `Photo storage is not configured`. |

### `POST /reports`

Submits a report. Idempotent on `clientUuid` for the same citizen.

- Roles: citizen. Rate limit: Report submit.

| Body field | Type | Rules |
|---|---|---|
| `clientUuid` | string | UUID created on the phone |
| `latitude` | number | -90 to 90 |
| `longitude` | number | -180 to 180 |
| `category` | string | `uncollected`, `illegal_dumping`, `missed_schedule` or `other` |
| `description` | string, optional | at most 2000 characters |
| `landmark` | string, optional | at most 255 characters |
| `photoPaths` | string[] | 1 to 5 items, each at most 200 characters; each must be a path returned by `/reports/photo-upload-url` for this caller and this `clientUuid`; no repeats |
| `aiConsent` | boolean | must be `true` |

- 201: `{ "reportId": "<uuid>" }`. The report starts as `submitted`, with its photos and a first status history row. AI severity classification runs afterwards in the background.
- 200: `{ "reportId": "<uuid>", "duplicateSync": true }` when the caller already has a report with this `clientUuid`. This check runs before the storage and photo checks.

| Status | Condition |
|---|---|
| 400 | Validation 400. |
| 400 | `photoPaths must be photos you uploaded for this report`: a path is outside the caller's folder for this report, or is repeated. |
| 400 | `photoPaths: some photos were not found in storage. Please upload them again.` |
| 409 | `clientUuid is already in use`: the id belongs to another user's report. |
| 429 | Report submit limiter. |
| 502 | `Could not check the uploaded photos. Please try again.` |
| 503 | `Photo storage is not configured`. |

### `GET /reports/mine`

- Roles: citizen.
- 200: array, newest first, no limit: `[{ "report_id", "category", "landmark", "status", "submitted_at", "thumbnail_url" }]`. `thumbnail_url` is a signed link to the first photo, or `null`.
- No endpoint-specific errors.

### `GET /reports`

Report list with filters and optional pagination.

- Roles: dispatcher, admin.

| Query param | Type | Rules |
|---|---|---|
| `status` | string | one or more report statuses: single, repeated (`?status=a&status=b`) or comma-separated (`?status=a,b`); at most 8 values |
| `category` | string | `uncollected`, `illegal_dumping`, `missed_schedule`, `other` |
| `severity` | string | `low`, `medium`, `high`, `unassessed`; matched against the dispatcher-verified severity when set, otherwise the AI severity |
| `from` | string | `YYYY-MM-DD`, a real calendar date, year not `0000`; inclusive |
| `to` | string | same rules as `from`; inclusive |
| `q` | string | at most 100 characters; a leading `#` is dropped; case-insensitive match on report id and landmark; `%` and `_` are literal |
| `sort` | string | `asc` or `desc` by submitted time (default `desc`) |
| `limit` | integer | 1 to 200 (default 200) |
| `offset` | integer | 0 or more (default 0) |

A param sent with an empty value (`?category=`) is treated as not sent.

- 200, when neither `limit` nor `offset` is sent: a plain array of up to 200 reports.
- 200, when either is sent: `{ "total": <int>, "limit": <int>, "offset": <int>, "reports": [...] }`, where `total` counts every report matching the filters.
- Each report: `{ "report_id", "category", "landmark", "status", "ai_severity_level", "ai_confidence_score", "dispatcher_verified_severity", "submitted_at", "latitude", "longitude", "thumbnail_url" }`.

| Status | Condition |
|---|---|
| 400 | Validation 400: any param outside the rules above. |

### `PATCH /reports/:id/review`

Dispatcher sets the verified severity and validates, rejects, or marks a report as a duplicate.

- Roles: dispatcher.
- Path: `id` is a report UUID.

| Body field | Type | Rules |
|---|---|---|
| `verifiedSeverity` | string | `low`, `medium` or `high`; required for every decision |
| `decision` | string | `validated`, `rejected` or `duplicate` |
| `duplicateOf` | string, optional | UUID of the original report; required when `decision` is `duplicate`, ignored otherwise |

- 200: `{ "ok": true }`
- Side effects (one transaction): status history row, `status_change` audit entry, and a citizen notification only when the status actually changed.

| Status | Condition |
|---|---|
| 400 | `Invalid report id`. |
| 400 | Validation 400. |
| 400 | `duplicateOf required`. |
| 400 | `A report cannot be a duplicate of itself`. |
| 404 | `Report not found`. |
| 404 | `duplicateOf report not found`. |
| 409 | `Report is already <status> and can no longer be reviewed`: the report is `assigned`, `in_progress` or `resolved`. |
| 409 | `That report is already marked as a duplicate of this one`: the choice would create a duplicate cycle, directly or through a chain. |

### `GET /reports/heatmap`

- Roles: dispatcher, admin.
- 200: `[{ "lat", "lng", "severity" }]` for reports that are `validated`, `assigned` or `in_progress` and were submitted in the last 30 days. `severity` is the verified severity when set, otherwise the AI severity.
- No endpoint-specific errors.

### `GET /reports/clusters`

DBSCAN clustering of all `validated` reports.

- Roles: dispatcher.

| Query param | Type | Rules |
|---|---|---|
| `eps` | number | cluster distance in metres, 0 to 100000; default 50 |

- 200: `[{ "report_id", "cluster_id" }]`

| Status | Condition |
|---|---|
| 400 | `Invalid eps`: not a number, negative, above 100000, or sent more than once. |

### `GET /reports/:id`

- Roles: any, but only the owning citizen, dispatchers and admins can see a report. Everyone else (drivers, other citizens) gets the same 404 as a missing report.
- Path: `id` is a report UUID.
- 200:

```
{
  "report_id", "citizen_id", "category", "description", "landmark", "status", "duplicate_of",
  "ai_severity_level", "ai_confidence_score", "dispatcher_verified_severity",
  "submitted_at", "updated_at", "latitude", "longitude",
  "photos": [{ "photo_id", "photo_url", "uploaded_at" }],
  "statusHistory": [{ "history_id", "old_status", "new_status", "changed_at", "changed_by_name" }]
}
```

`photo_url` values are signed links. Photos and history are oldest first.

| Status | Condition |
|---|---|
| 400 | `Invalid report id`. |
| 404 | `Report not found`: missing, or the caller may not see it. |

---

## 6. Dispatch router: `/api`

Every endpoint here requires a token.

### `POST /routes`

Creates a draft route. The server orders the stops: the first stop is the highest-priority report (highest severity, then longest waiting), and each next stop is the nearest remaining one. The route line is a straight line through the stops.

- Roles: dispatcher.

| Body field | Type | Rules |
|---|---|---|
| `reportIds` | string[] | 1 to 50 UUIDs; repeats are dropped |

Every report must be `validated` and must not already be a non-skipped stop on a route that is not `completed`.

- 201: `{ "routeId": "<uuid>", "stopOrder": ["<reportId>", ...] }`
- Side effect: `route_created` audit entry. Report statuses do not change.

| Status | Condition |
|---|---|
| 400 | Validation 400. |
| 409 | `Some reports are missing, not validated, or already on an open route`, with `invalidReportIds`. |

### `GET /routes`

- Roles: dispatcher, admin.
- 200: array of the 200 newest routes: `[{ "route_id", "status", "total_distance_km", "created_at", "route_geojson", "stop_count", "done_stop_count", "driver_id", "driver_name", "assignment_status" }]`. `route_geojson` is a GeoJSON string or `null`. `done_stop_count` counts `collected` and `skipped` stops. The three driver fields are `null` for an unassigned route.
- No endpoint-specific errors.

### `GET /routes/:id`

- Roles: dispatcher, admin.
- Path: `id` is a route UUID.
- 200: the same fields as one item of `GET /routes`, plus `"stops": [{ "stop_id", "stop_sequence", "stop_status", "report_id", "category", "landmark", "severity" }]` ordered by `stop_sequence`.

| Status | Condition |
|---|---|
| 400 | `Invalid route id`. |
| 404 | `Route not found`. |

### `GET /drivers`

- Roles: dispatcher, admin.
- 200: active drivers ordered by name: `[{ "user_id", "full_name", "contact_number", "has_active_route" }]`. `has_active_route` is true when the driver has an assignment that is not `completed`.
- No endpoint-specific errors.

### `POST /routes/:id/assign`

Assigns a driver to a draft route and dispatches it.

- Roles: dispatcher.
- Path: `id` is a route UUID.

| Body field | Type | Rules |
|---|---|---|
| `driverId` | string | UUID of an active driver |

- 201: `{ "assignmentId": "<uuid>" }`
- Side effects (one transaction): the route becomes `dispatched`; every report on it becomes `assigned` (status history row and citizen notification each); `route_assigned` audit entry.

| Status | Condition |
|---|---|
| 400 | `Invalid route id or driverId`. |
| 400 | `driverId is not an active driver`. |
| 404 | `Route not found`. |
| 409 | `Route is already dispatched or completed`. |
| 409 | `Driver already has an open route`. |
| 409 | `Some reports on this route are no longer validated. Remove those stops or delete the draft route.`, with `invalidReportIds`. |

### `DELETE /routes/:id`

Deletes a draft route and its stops.

- Roles: dispatcher, admin.
- Path: `id` is a route UUID.
- 200: `{ "ok": true, "reportIds": [...], "releasedReportIds": [...] }`. `reportIds` are all reports that were on the route. `releasedReportIds` are the ones put back to `validated`: only reports that were `assigned` or `in_progress` and not held by another open route.
- Side effect: `route_deleted` audit entry.

| Status | Condition |
|---|---|
| 400 | `Invalid route id`. |
| 404 | `Route not found`. |
| 409 | `Only draft routes can be changed or deleted`. |

### `DELETE /routes/:id/stops/:stopId`

Removes one stop from a draft route, renumbers the remaining stops and recalculates the line and distance.

- Roles: dispatcher, admin.
- Path: `id` is a route UUID, `stopId` is a stop UUID.
- 200: `{ "ok": true, "removedReportId": "<uuid>", "reportReturnedToValidated": <boolean>, "stopCount": <int> }`
- Side effect: `route_stop_removed` audit entry.

| Status | Condition |
|---|---|
| 400 | `Invalid route id or stop id`. |
| 404 | `Route not found`. |
| 404 | `Stop not found on this route`. |
| 409 | `Only draft routes can be changed or deleted`. |
| 409 | `This is the last stop. Delete the route instead.` |

### `GET /driver/route`

The logged-in driver's newest assignment that is not `completed`.

- Roles: driver.
- 200: `null` when there is none, otherwise:

```
{
  "assignment_id", "assignment_status", "route_id", "total_distance_km", "route_geojson",
  "stops": [{
    "stop_id", "stop_sequence", "stop_status", "planned_arrival", "actual_arrival",
    "report_id", "category", "landmark", "description", "severity",
    "photo_url", "latitude", "longitude"
  }]
}
```

`photo_url` is a signed link to the report's first photo, or `null`.

- No endpoint-specific errors.

### `PATCH /driver/stops/:id`

Marks a stop on the driver's own route.

- Roles: driver.
- Path: `id` is a stop UUID.

| Body field | Type | Rules |
|---|---|---|
| `status` | string | `arrived`, `collected` or `skipped` |

- 200: `{ "ok": true, "routeCompleted": <boolean> }`
- Side effects (one transaction):
  - The report becomes `in_progress` (arrived), `resolved` (collected) or `validated` again (skipped), with a status history row and a citizen notification when the status changed.
  - `actual_arrival` is set on arrived / collected if it was empty.
  - The assignment becomes `in_progress`, or `completed` when no stop is left `pending` or `arrived`; in that case the route also becomes `completed`.
  - `stop_arrived` / `stop_collected` / `stop_skipped` audit entry.

| Status | Condition |
|---|---|
| 400 | `Invalid stop id or status`. |
| 404 | `Stop not found`: missing, or not on a route assigned to this driver. |
| 409 | `Stop already collected` / `Stop already skipped`. |

### `GET /activity/mine`

- Roles: dispatcher, admin.
- 200: the caller's own 100 newest audit entries: `[{ "audit_id", "action", "entity_type", "entity_id", "logged_at" }]`
- No endpoint-specific errors.

### `GET /stats`

Dashboard numbers.

- Roles: dispatcher, admin.
- 200:

```
{
  "total_reports", "reports_today", "open_high_severity", "awaiting_review",
  "avg_resolution_hours", "active_drivers",
  "reportsByStatus": { "<report status>": <int> },
  "routesByStatus": { "<route status>": <int> }
}
```

`awaiting_review` counts only `submitted` reports. `open_high_severity` counts `validated` / `assigned` / `in_progress` reports whose effective severity is `high`. `avg_resolution_hours` is `null` when nothing is resolved. Statuses with no rows are absent from the two maps.

- No endpoint-specific errors.

---

## 7. Admin router: `/api/admin`

Every endpoint here requires the `admin` role.

### `GET /admin/users`

- 200: every user, newest first, no limit: `[{ "user_id", "full_name", "email", "contact_number", "user_role", "account_status", "created_at" }]`
- No endpoint-specific errors.

### `PATCH /admin/users/:id/status`

- Path: `id` is a user UUID.

| Body field | Type | Rules |
|---|---|---|
| `status` | string | `active`, `suspended` or `deactivated` |

- 200: `{ "ok": true }`
- Side effect: `user_active` / `user_suspended` / `user_deactivated` audit entry.

| Status | Condition |
|---|---|
| 400 | `Invalid user id`. |
| 400 | `Invalid status`. |
| 403 | `You cannot suspend or deactivate your own account`. |
| 404 | `User not found`. |

### `POST /admin/users`

Creates a staff account.

| Body field | Type | Rules |
|---|---|---|
| `fullName` | string | 2 to 100 characters |
| `email` | string | valid email, at most 100 characters; stored in lower case |
| `contactNumber` | string, optional | at most 20 characters |
| `password` | string | at least 8 characters |
| `role` | string | `dispatcher`, `driver` or `admin` |

- 201: `{ "userId": "<uuid>" }`
- Side effect: `user_created_<role>` audit entry.

| Status | Condition |
|---|---|
| 400 | Validation 400. |
| 409 | `Email already registered`. |

### `PATCH /admin/users/:id/role`

- Path: `id` is a user UUID.

| Body field | Type | Rules |
|---|---|---|
| `role` | string | `citizen`, `dispatcher`, `driver` or `admin` |

- 200: `{ "ok": true }`
- Side effect: `role_changed_<role>` audit entry.

| Status | Condition |
|---|---|
| 400 | `Invalid user id or role`. |
| 403 | `You cannot change your own role`. |
| 404 | `User not found`. |

### `GET /admin/audit-logs`

- 200: the 200 newest audit entries, each with every `tbl_audit_logs` column (`audit_id`, `user_id`, `action`, `entity_type`, `entity_id`, `logged_at`) plus `full_name` of the user.
- No endpoint-specific errors.

---

## 8. Notifications router: `/api/notifications`

Every endpoint here requires a token.

### `GET /notifications`

- Roles: any.
- 200: the caller's 50 newest notifications: `[{ "notification_id", "report_id", "type", "message", "is_read", "sent_at" }]`
- No endpoint-specific errors.

### `PATCH /notifications/:id/read`

- Roles: any.
- Path: `id` is a notification UUID.
- 200: `{ "ok": true }`. Also returned when the id does not exist or belongs to another user; in that case nothing changes.

| Status | Condition |
|---|---|
| 400 | `Invalid notification id`. |

---

## Doc mismatches

Places where `CHECKLIST.md` says something the code does not do. The code is what this document follows. `CLAUDE.md` has no statements about the API, so it has no mismatches.

| # | CHECKLIST.md says | The code does |
|---|---|---|
| 1 | Section 1, "Route generation": stops are ordered by verified severity, then AI severity, unassessed last, ties by waiting time, with `pgr_dijkstra` between consecutive stops. | Only the **first** stop is picked by severity and waiting time. Every later stop is the nearest remaining one. There is no `pgr_dijkstra` call; the line is straight between stops and the distance is its geodesic length. (The item is marked `[~]`, and section 3 does say routes are straight-line estimates.) |
| 2 | Section 1: "Create notifications on every status change". | No notification for the first `submitted` status, and none when a review leaves the status unchanged. |
| 3 | Section 1: "Admin: list users, suspend/activate". | `PATCH /admin/users/:id/status` also accepts `deactivated`. |
| 4 | Section 1: `DELETE /routes/:id` "puts any report still `assigned` / `in_progress` back to `validated`". | Only when no other open route still holds the report. (A later checklist item about race fixes does say this.) |
| 5 | Section 3, "Report Review": controls only show for `submitted` / `under_validation` / `validated` reports. | That is a web-app rule only. The API also accepts a review of a `rejected` or `duplicate` report; it refuses only `assigned`, `in_progress` and `resolved`. |
