# CitySweep server: security and correctness review

Date: 2026-11-15. Read-only review; no code was changed.

**Files reviewed:** `server/src/index.ts`, `config.ts`, `middleware/auth.ts`, `routes/auth.routes.ts`, `routes/reports.routes.ts`, `routes/dispatch.routes.ts`, `routes/notifications.routes.ts`, `routes/users.routes.ts`, `services/storage.ts`, `services/aiSeverity.ts`.

**Not reviewed (outside the requested scope):** `services/photoUrl.ts`, `services/audit.ts`, `services/notifications.ts`, `db.ts`, the SQL schema, and the Supabase bucket settings. Two storage conclusions depend on them; see [Not verified](#not-verified).

## Summary

No Critical findings. One High, seven Medium, and a list of Low items.

What holds up:

- **Role checks.** Every route has one, and the new endpoints are covered (table below).
- **IDOR.** Reports, notifications, profile, driver route and driver stops are all scoped to the caller's id from the token, never from the body or URL.
- **SQL.** Every query is parameterized. The only interpolated pieces are a constant `WHERE` string and a sort direction that comes from `z.enum(["asc","desc"])`.
- **Auth.** Role and account status are read from the database on every request, so suspension and role changes apply immediately.
- **Secrets.** The service role key is only ever placed in outbound headers to Supabase. It is not logged and not returned in any response.
- **Errors.** The central handler returns generic messages; no stack traces reach clients.

### Role coverage

| Endpoint | Guard | Result |
|---|---|---|
| `POST /api/auth/register`, `/login` | public, IP rate limit 20 / 15 min | OK (see M2, L3) |
| `POST /api/auth/refresh`, `/logout`, `GET /api/auth/me` | any signed-in user | OK |
| `POST /api/auth/change-password` | signed-in, 10 / 15 min per user | OK (see H1) |
| `PATCH /api/auth/me` | signed-in, 20 / 15 min per user, strict schema | OK |
| `POST /api/reports/photo-upload-url` | citizen, 60 / 15 min per user | OK |
| `POST /api/reports`, `GET /api/reports/mine` | citizen | OK (see M3) |
| `GET /api/reports`, `/heatmap` | dispatcher, admin | OK |
| `PATCH /api/reports/:id/review`, `GET /clusters` | dispatcher | OK |
| `GET /api/reports/:id` | owner, dispatcher, admin; others 404 | OK |
| `POST /api/routes`, `POST /api/routes/:id/assign` | dispatcher | OK |
| `GET /api/routes`, `/routes/:id`, `/drivers`, `/stats`, `/activity/mine` | dispatcher, admin | OK |
| `GET /api/driver/route`, `PATCH /api/driver/stops/:id` | driver, own assignment only | OK |
| `GET /api/notifications`, `PATCH /:id/read` | signed-in, own rows only | OK (see L5) |
| `/api/admin/*` | admin | OK |

---

## High

### H1. A stolen token survives a password change, and can be refreshed forever

- **Where:** `routes/auth.routes.ts:71-79` (refresh), `routes/auth.routes.ts:124-127` (change password), `middleware/auth.ts:24-36`.
- **Why it matters:** Changing the password is the only thing a user can do when they think their account is compromised. Today it does not end other sessions, and `/auth/refresh` swaps any still-valid token for a new one with no upper limit. An attacker holding one token keeps access indefinitely by refreshing once an hour, even after the victim changes their password.
- **Smallest safe fix:**
  1. Add a `password_changed_at TIMESTAMPTZ` column and set it in the change-password `UPDATE`.
  2. In `requireAuth`, select it in the query that already runs, and return 401 when `payload.iat * 1000 < password_changed_at`.
  3. Return a fresh token from `/change-password` so the current device stays signed in.
  4. Optional: put the original login time in the token as a claim, copy it on refresh, and refuse refresh after 7 days.

---

## Medium

### M1. Rate limits are keyed on the wrong IP behind a proxy

- **Where:** `index.ts:12-15` (no `trust proxy`), `routes/auth.routes.ts:13`.
- **Why it matters:** On a host that puts a proxy in front of the app (Render, Railway, nginx), every request appears to come from the proxy's IP. All users then share one 20 / 15 min bucket for login and register, so one person can lock everyone out of signing in. `express-rate-limit` also logs a validation error on each request that carries `X-Forwarded-For`.
- **Smallest safe fix:** `app.set("trust proxy", 1)` in `index.ts`, with the number set to the real proxy count of the deployment. Do not use `true`; that lets clients spoof their IP.

### M2. Contact numbers are not validated or unique at registration, but are accepted as a login identifier

- **Where:** `routes/auth.routes.ts:17` (register schema), `routes/auth.routes.ts:53-55` (login query), `routes/users.routes.ts:44` (admin create).
- **Why it matters:** `PATCH /auth/me` checks format and uniqueness, but register and admin-create accept any string up to 20 characters. An attacker can register with `contactNumber` set to a victim's phone number, or to a victim's short email address. The login query then matches two rows and takes `LIMIT 1` with no ordering. When it picks the attacker's row, the victim's correct password is rejected. This is a targeted lockout, not an account takeover.
- **Smallest safe fix:**
  1. Reuse the `PATCH /me` regex and the "already used" check in the register and admin-create handlers.
  2. In login, prefer the email match: `ORDER BY (lower(email) = lower($1)) DESC LIMIT 1`.
  3. Later: a partial unique index on `contact_number`.

### M3. `POST /api/reports` has no rate limit

- **Where:** `routes/reports.routes.ts:79`.
- **Why it matters:** Each accepted report triggers a Gemini call (`reports.routes.ts:148`), a storage list call and a dispatcher queue entry. One citizen account can script thousands of reports reusing the photos of one upload per `clientUuid`, which costs API quota and floods the queue.
- **Smallest safe fix:** Add a per-user limiter like `uploadUrlLimiter`, for example 20 reports per 15 minutes, placed after `requireRole("citizen")`.

### M4. Skipped stops leave the report stuck

- **Where:** `routes/dispatch.routes.ts:326-339`.
- **Why it matters:** When a driver skips a stop, the report keeps status `assigned` (or `in_progress` if they arrived first). Once the route completes, that report can no longer be put on a new route (needs `validated`) and can no longer be reviewed (`reports.routes.ts:298` returns 409). The waste is never collected and nobody can fix it from the UI.
- **Smallest safe fix:** In the stop handler add `if (body.data.status === "skipped") await setReportStatus(client, stop.report_id, "validated", userId);` so the report returns to the pool.

### M5. A report can be rejected while it sits on a draft route, then gets assigned anyway

- **Where:** `routes/reports.routes.ts:298` (review only blocks `assigned`, `in_progress`, `resolved`), `routes/dispatch.routes.ts:242-243` (assign does not re-check status).
- **Why it matters:** A dispatcher creates a draft route with report X, then X is reviewed as `rejected` or `duplicate`. Assigning the route calls `setReportStatus(..., "assigned")`, which overwrites the rejection, sends the driver to a rejected report and tells the citizen it was assigned.
- **Smallest safe fix:** In the assign transaction, select the stops' reports `FOR UPDATE` and return 409 if any is not `validated`. Optionally also return 409 from review when the report is on a route that is not completed.

### M6. Upload size and content type are only enforced if the bucket is configured that way

- **Where:** `routes/reports.routes.ts:20,58`, `services/storage.ts:43-55`.
- **Why it matters:** The server returns `maxBytes` and picks the file extension from `mimeType`, but a signed upload URL does not bind either. The phone uploads straight to Supabase, so the real limits are the bucket's `file_size_limit` and `allowed_mime_types`. If those are not set, a citizen can upload any file type at any size under a `.jpg` name, and dispatchers open it through a signed link.
- **Smallest safe fix:** Confirm in the Supabase dashboard that the bucket is private, has a 5 MB limit and allows only the MIME types in `PHOTO_EXT_BY_MIME`. Record those settings in the repo (setup SQL or README) so they are not lost on a rebuild.

### M7. `JWT_SECRET` has no minimum strength check

- **Where:** `config.ts:15`.
- **Why it matters:** Any non-empty value is accepted, including a placeholder copied from `.env.example`. A short HS256 secret can be brute-forced offline from a single token, which lets an attacker mint a token for any user id, including an admin's.
- **Smallest safe fix:** Throw at startup when `JWT_SECRET.length < 32`.

---

## Low

| # | Where | Issue | Smallest safe fix |
|---|---|---|---|
| L1 | `middleware/auth.ts:8,24` | Algorithm is not pinned. `jsonwebtoken` already rejects `none` and defaults to HMAC for a string secret, so this is hardening. | `jwt.sign(..., { algorithm: "HS256" })` and `jwt.verify(token, secret, { algorithms: ["HS256"] })`. |
| L2 | `routes/auth.routes.ts:47-60` | Login body is not type-checked. A non-string `password` makes `bcrypt.compare` throw, which gives 500 when the account exists and 401 when it does not (account enumeration). Response time also differs because bcrypt is skipped for unknown users. | Validate with zod (`identifier` string max 100, `password` string max 200) and return 400. Compare against a fixed dummy hash when no row is found. |
| L3 | `routes/auth.routes.ts:13,25,46` | Login and register share one limiter, and there is no per-account limit, so guessing one account from many IPs is not slowed. | Separate limiters; add a second login limiter keyed on the lowercased identifier. |
| L4 | `routes/auth.routes.ts:19,99`, `users.routes.ts:45` | Passwords have no maximum length. bcrypt only uses the first 72 bytes. | Add `.max(72)`. |
| L5 | `routes/notifications.routes.ts:18-24` | `:id` is not validated, so a non-UUID value causes a Postgres error and a 500. The route also returns `ok: true` when nothing was updated. | Validate with `z.string().uuid()` and return 400; return 404 when `rowCount` is 0. |
| L6 | `routes/reports.routes.ts:363` | `eps` is not validated. `abc`, a negative number or a repeated param reaches PostGIS and can return 500. | `z.coerce.number().min(1).max(5000)` and return 400. |
| L7 | `index.ts:14` | With `CORS_ORIGINS` unset, CORS reflects every origin. Impact is limited because auth uses a Bearer header and not cookies, but it fails open. | Require `CORS_ORIGINS` when `NODE_ENV === "production"`. |
| L8 | `routes/reports.routes.ts:396-397` | Status history returns `changed_by_name`, so a citizen sees the full names of the dispatcher and driver who handled their report. | For the citizen role, return the staff member's role in place of the name. |
| L9 | `routes/dispatch.routes.ts:79-96` | The "validated and not on an open route" check runs outside the transaction. Two dispatchers creating routes at the same moment can put the same report on two routes. | Move the check into the transaction and add `FOR UPDATE OF w`. |
| L10 | `routes/reports.routes.ts:50-58`, `storage.ts:47` | A signed upload URL issued before submission stays valid after it (upsert is on). A citizen can swap the photo after the AI rating or the dispatcher review. | Accept for the capstone, or copy photos to a prefix no upload URL is issued for at submit time. |
| L11 | `index.ts:31`, `reports.routes.ts:148` | `console.error(err)` writes the full error object. Postgres errors can include row values in `detail`, which may be personal data. | Log `err.message`, `err.code` and the stack only. |
| L12 | `services/aiSeverity.ts:75,132,164` | Raw third-party error messages are logged as `fallbackReason`. No key was seen in them, but the content is not under our control. | Map errors to fixed codes (`timeout`, `gemini_error`, `photo_fetch_failed`). |
| L13 | `services/aiSeverity.ts:66-69` | The timeout timer is never cleared and the Gemini call is not aborted on timeout. | Use `AbortSignal.timeout(config.ai.timeoutMs)` in the request config, or `clearTimeout` in a `finally`. |
| L14 | `services/storage.ts:14-22` | `SUPABASE_URL` is accepted with any scheme. With `http://` the service role key travels unencrypted. | Require `new URL(url).protocol === "https:"` in `storageConfigured()`. |
| L15 | `routes/users.routes.ts:21-38,67-82` | Suspending a driver, or changing their role, while they hold an open route leaves that route stuck as dispatched. | Return 409 while the driver has an open assignment, or unassign in the same transaction. |
| L16 | `routes/users.routes.ts:86` | `SELECT a.*` returns every audit column, including any added later. | List the columns. |
| L17 | `routes/reports.routes.ts:373` | The file is not valid UTF-8 (a broken dash in the comment). Some editors and tools refuse to save it. | Re-save as UTF-8 and retype that character. |

---

## Not verified

These need a look at files outside this review's scope:

1. **Path containment at submit.** At upload-URL time the path is built by the server from the token's user id, a zod-validated UUID, an integer 0-4 and an enum, so it cannot leave the caller's folder. At `POST /reports` the check is `isOwnPhotoPath()` in `services/photoUrl.ts`. Confirm it matches the full string against `^{userId}/{clientUuid}/[0-4]\.(ext)$` and does not use `startsWith`, because `storage.ts:36` and `:45` put the path into the URL unencoded and `..` segments would be resolved by `fetch`.
2. **`isStoragePhotoPath()` and `isAllowedPhotoUrl()`** decide what `downloadPhoto` fetches with the service key (`aiSeverity.ts:90-98`). The key only goes to the `SUPABASE_URL` host and redirects are refused, which is good; the path strictness is the open part.
3. **Bucket settings** (M6) and whether `tbl_users.contact_number` has any constraint (M2).

---

## API checks for the tester subagent

Setup: tokens for citizen A, citizen B, a dispatcher, a driver with a route, a second driver, and an admin. Citizen A owns report `RA` and notification `NA`. Never print tokens or signed URLs in the output; report status codes only. Run the 429 checks last because they exhaust the limiters for 15 minutes.

"Now" is the status the current code is expected to return. Where "After fix" differs, the check documents a finding above.

### Authentication

| # | Request | Now | After fix |
|---|---|---|---|
| A1 | `GET /api/auth/me` with no token | 401 | |
| A2 | `GET /api/auth/me` with a token whose signature is altered | 401 | |
| A3 | `GET /api/auth/me` with an `alg: none` token | 401 | |
| A4 | `GET /api/auth/me` with an expired token | 401 | |
| A5 | Suspend citizen B as admin, then `GET /api/auth/me` with B's old token | 401 | |
| A6 | `POST /api/auth/login` as suspended B with the right password | 403 | |
| A7 | Change B's role to dispatcher as admin, then `GET /api/reports` with B's old citizen token | 200 | |
| A8 | `POST /api/auth/login` with a wrong password | 401 | |
| A9 | `POST /api/auth/login` with `{"identifier": "<existing email>", "password": 12345}` | 500 | 400 (L2) |
| A10 | `POST /api/auth/login` with body `{}` | 400 | |
| A11 | `POST /api/auth/register` without `agreedToPrivacyNotice` | 400 | |
| A12 | `POST /api/auth/register` with an existing email | 409 | |
| A13 | `POST /api/auth/register` with `contactNumber: "not a number!!"` | 201 | 400 (M2) |
| A14 | Change A's password, then `GET /api/auth/me` with a token issued before the change | 200 | 401 (H1) |

### Change password and profile

| # | Request | Now |
|---|---|---|
| P1 | `POST /api/auth/change-password` with no token | 401 |
| P2 | Wrong `currentPassword` | 400 |
| P3 | `newPassword` of 7 characters | 400 |
| P4 | `newPassword` equal to `currentPassword` | 400 |
| P5 | Valid change | 200, and login with the new password returns 200 |
| P6 | `PATCH /api/auth/me` with `{"role": "admin"}` | 400 |
| P7 | `PATCH /api/auth/me` with `{"email": "x@y.com"}` | 400 |
| P8 | `PATCH /api/auth/me` with `{"fullName": "New Name", "userId": "<B's id>"}` | 400 |
| P9 | `PATCH /api/auth/me` with `{}` | 400 |
| P10 | `PATCH /api/auth/me` with `{"contactNumber": "abc"}` | 400 |
| P11 | `PATCH /api/auth/me` as A with B's contact number | 409 |
| P12 | `PATCH /api/auth/me` with a valid `fullName` | 200; `GET /api/auth/me` for B is unchanged |

### Reports: roles and IDOR

| # | Request | Now |
|---|---|---|
| R1 | `GET /api/reports` as citizen | 403 |
| R2 | `GET /api/reports` as driver | 403 |
| R3 | `GET /api/reports/mine` as dispatcher | 403 |
| R4 | `GET /api/reports/RA` as citizen A | 200 |
| R5 | `GET /api/reports/RA` as citizen B | 404 |
| R6 | `GET /api/reports/RA` as driver | 404 |
| R7 | `GET /api/reports/RA` as dispatcher and as admin | 200 |
| R8 | `GET /api/reports/not-a-uuid` | 400 |
| R9 | `PATCH /api/reports/RA/review` as citizen, driver and admin | 403 |
| R10 | `POST /api/reports` as dispatcher | 403 |
| R11 | `POST /api/reports` as B with `photoPaths` pointing into A's folder | 400 |
| R12 | `POST /api/reports` as B with `photoPaths: ["<B id>/<uuid>/../../<A id>/<uuid>/0.jpg"]` | 400 |
| R13 | `POST /api/reports` as B reusing A's `clientUuid` with B's own valid photos | 409, and no `reportId` in the body |
| R14 | `POST /api/reports` twice with the same valid body | 201, then 200 with `duplicateSync: true` |
| R15 | `POST /api/reports` with a correctly shaped path that was never uploaded | 400 |
| R16 | `PATCH /api/reports/RA/review` with `decision: "duplicate"` and `duplicateOf: RA` | 400 |
| R17 | `GET /api/reports/heatmap` as citizen; `GET /api/reports/clusters` as admin | 403 |

### Reports list filters

All as dispatcher.

| # | Request | Now | After fix |
|---|---|---|---|
| F1 | `?status=bogus` | 400 | |
| F2 | `?status=validated,rejected` and `?status=validated&status=rejected` | 200 | |
| F3 | `?category=x`, `?severity=critical` | 400 | |
| F4 | `?sort=submitted_at;DROP TABLE tbl_users` | 400 | |
| F5 | `?sort=asc` | 200, oldest first | |
| F6 | `?limit=0`, `?limit=201`, `?limit=abc`, `?offset=-1` | 400 | |
| F7 | `?limit=5&offset=0` | 200 with `{ total, limit, offset, reports }` | |
| F8 | No `limit` or `offset` | 200 with a plain array | |
| F9 | `?from=2026-02-31`, `?from=01/02/2026` | 400 | |
| F10 | `?q=` followed by 101 characters | 400 | |
| F11 | `?q=' OR 1=1 --` | 200 with an empty list | |
| F12 | `?q=%` and `?q=_` | 200; only rows that contain the literal character | |
| F13 | `?q[]=a&q[]=b` | 400 | |
| F14 | `GET /api/reports/clusters?eps=abc` and `?eps=-5` | 500 expected | 400 (L6) |

### Photo upload URL

| # | Request | Now |
|---|---|---|
| U1 | `POST /api/reports/photo-upload-url` as dispatcher, driver and admin | 403 |
| U2 | `clientUuid: "abc"` | 400 |
| U3 | `index: 5`, `index: -1`, `index: 1.5`, `index: "0"` | 400 |
| U4 | `mimeType: "text/html"` and `"image/svg+xml"` | 400 |
| U5 | Valid request as citizen A | 200; `path` starts with A's user id; the body contains no service key |
| U6 | Same `clientUuid` after the report was submitted | 409 with `reportId` |
| U7 | B uses A's submitted `clientUuid` | 200, with a path under B's id and not A's |
| U8 | PUT a 6 MB file to the returned URL | Rejected by Supabase (4xx). If accepted, M6 applies |
| U9 | PUT an HTML file to a `.jpg` upload URL | Rejected by Supabase (4xx). If accepted, M6 applies |

### Routes, drivers, activity

| # | Request | Now | After fix |
|---|---|---|---|
| D1 | `GET /api/routes` and `GET /api/routes/:id` as citizen and as driver | 403 | |
| D2 | `GET /api/routes/not-a-uuid` as dispatcher | 400 | |
| D3 | `GET /api/routes/<random uuid>` as dispatcher | 404 | |
| D4 | `GET /api/routes/:id` as dispatcher and as admin | 200 with `stops` | |
| D5 | `POST /api/routes` and `POST /api/routes/:id/assign` as admin, driver and citizen | 403 | |
| D6 | `POST /api/routes` with a report that is not validated | 409 | |
| D7 | `POST /api/routes/:id/assign` with a citizen's id as `driverId` | 400 | |
| D8 | Assign a second route to a driver who already has an open one | 409 | |
| D9 | `GET /api/driver/route` as citizen, dispatcher and admin | 403 | |
| D10 | `GET /api/driver/route` as a driver with no route | 200 with `null` | |
| D11 | `PATCH /api/driver/stops/:id` as the second driver, on the first driver's stop | 404 | |
| D12 | `PATCH /api/driver/stops/:id` with `status: "done"` | 400 | |
| D13 | Mark a collected stop again | 409 | |
| D14 | Skip a stop, finish the route, then `GET /api/reports/:id` for the skipped report | status `assigned` | status `validated` (M4) |
| D15 | Reject a report that is on a draft route, then assign the route | 201, report becomes `assigned` | 409 (M5) |
| D16 | `GET /api/activity/mine` as citizen and as driver | 403 | |
| D17 | `GET /api/activity/mine` as dispatcher | 200; rows only for that dispatcher's own actions | |
| D18 | `GET /api/stats` and `GET /api/drivers` as citizen and as driver | 403 | |

### Notifications and admin

| # | Request | Now | After fix |
|---|---|---|---|
| N1 | `GET /api/notifications` as B | 200; none of A's rows | |
| N2 | `PATCH /api/notifications/NA/read` as B, then `GET` as A | 200, and `NA` is still unread | 404 (L5) |
| N3 | `PATCH /api/notifications/abc/read` | 500 | 400 (L5) |
| N4 | `GET /api/admin/users` and `/api/admin/audit-logs` as dispatcher, driver and citizen | 403 | |
| N5 | `GET /api/admin/users` as admin | 200; no `password_hash` field | |
| N6 | Admin sets own status to `suspended` | 403 | |
| N7 | Admin changes own role | 403 | |
| N8 | `PATCH /api/admin/users/:id/status` with `status: "banned"` | 400 | |
| N9 | `POST /api/admin/users` with `role: "citizen"` | 400 | |

### Errors, headers, limits

| # | Request | Now |
|---|---|---|
| E1 | `POST /api/auth/login` with malformed JSON | 400 `{"error":"Bad request"}`, no stack trace |
| E2 | `POST /api/auth/login` with a 2 MB body | 413, no stack trace |
| E3 | `GET /api/nope` without a token | 401 |
| E4 | `GET /api/health` | 200; includes `X-Content-Type-Options: nosniff`; no `X-Powered-By` |
| E5 | Any request with `Origin: https://evil.example` while `CORS_ORIGINS` is set | No `Access-Control-Allow-Origin` header |
| E6 | Search every response body collected above for `service_role`, `apikey`, `password_hash` and `at ` stack lines | No matches |
| E7 | 11 `POST /api/auth/change-password` calls with a wrong current password inside 15 minutes | 400 ten times, then 429 |
| E8 | 21 `POST /api/auth/login` calls from one IP inside 15 minutes | 429 on the 21st |
| E9 | 21 `PATCH /api/auth/me` calls inside 15 minutes | 429 on the 21st |
| E10 | 61 `POST /api/reports/photo-upload-url` calls inside 15 minutes | 429 on the 61st |
