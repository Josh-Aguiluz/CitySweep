# CitySweep — Project Checklist

Legend: `[x]` done in this starter · `[~]` started / UI only (mock data or stub) · `[ ]` not started
Requirement IDs refer to the manuscript (Table 2 functional, Table 3 non-functional, Table 4 RBAC).

---

## ⚠️ Decide first — Figma vs manuscript mismatches
- [ ] **Citizen "Severity Level" chips** (Figma, Report Details step). The manuscript says severity comes from the AI + dispatcher only. Either remove the chips from Figma, or keep them as a "citizen hint" and add a column to Appendix H. *(Code shows them but does not send them.)*
- [ ] **18+ confirmation on Sign Up** — manuscript says only 18+ may register; Figma has no checkbox. *(Added in code; add it to Figma.)*
- [ ] **AI consent checkbox before submit** — required by Ethical Considerations; not in Figma. *(Added on Review step in code; add it to Figma.)*
- [ ] **tbl_notifications** needs `message` and `is_read` for the Alerts screen; **tbl_waste_reports** needs `client_uuid` for safe offline retries. *(Added in `schema.sql`; update Appendix H + ERD.)*
- [ ] Category ENUM has `other`, but Figma only shows 3 chips. Add an "Other" chip or drop the value. *(Web Waste Reports filter now includes "Other" because the API can return it.)*
- [ ] Admin sidebar labels in `apps/web/lib/nav.ts` are a guess — compare with Figma row 3.
- [x] **"Purok / Zone" filter** on Dispatcher / Waste Reports — **decision: dropped** (no purok/zone data in `schema.sql`). Dropdown and `purok` field removed from the web app.

---

## 0. Setup
- [x] Folder structure (mobile / web / server) matching the decoupled architecture
- [x] Design tokens from Figma (colors, fonts, radius) — web `globals.css`, mobile `theme.ts`
- [x] Logo + sample photos exported from Figma
- [ ] Re-export the **logo at 3x** from Figma (current file is only 83 px)
- [ ] Create the GitHub repo, add all 4 members, protect `main`
- [x] PostgreSQL with PostGIS + pgRouting (local or Supabase); run `schema.sql`
- [x] Supabase Storage bucket `report-photos`
- [ ] Gemini API key (server `.env` only — never in the app)
- [ ] Load OpenStreetMap road network of Sapang Biabas into pgRouting (`osm2pgrouting`)
- [ ] Barangay boundary polygon (GeoJSON) for the maps and for rejecting out-of-area reports

## 1. Backend API (`server/`)
- [x] Express app, helmet, CORS, JSON, error handler
- [x] `schema.sql` — all 9 tables from Appendix H with ENUMs, PostGIS geometry, GIST index
- [x] JWT sign/verify + `requireRole()` (Table 4 RBAC) — *Login & Authentication*
- [x] `POST /auth/register`, `POST /auth/login` (email or phone), `GET /auth/me`, rate limiting
- [x] `POST /reports` (idempotent on clientUuid, saves photos + first status history row)
- [x] `POST /reports` checks that every `photoPaths` entry really exists in the `report-photos` bucket (service role list call in `storage.ts`); 400 if any is missing, 502 if storage cannot be reached. *(Type-checked only: not yet run against the real bucket.)*
- [x] `GET /reports/mine`, `GET /reports` (dispatcher), `PATCH /reports/:id/review` (validate/reject/duplicate + severity override)
- [x] `GET /reports/heatmap` (validated + unresolved, last 30 days)
- [~] `GET /reports/clusters` (ST_ClusterDBSCAN) — needs testing with real points
- [~] AI severity service — Gemini call, 10 s timeout, JSON validation, EXIF strip, falls back to `unassessed`. Every AI call now prints one JSON line on the server (`"event":"ai_severity"`, report id, model, duration in ms, severity + confidence or the fallback reason) for the response-time / accuracy test; no schema change. *(Type-checked only: not yet run with a real Gemini key.)* **Still to do: finalize the prompt** with the approved severity guide (Appendix Q A-1) — the guide has not been given yet, so the draft prompt is unchanged
- [x] Admin: list users, suspend/activate, audit log list
- [x] Notifications: list + mark read
- [x] `GET /reports/:id` (detail + photos + status history) — needed by mobile and dispatcher detail pages
- [x] Create notifications on every status change (citizen "Ticket Status Updates")
- [~] **Route generation** — order stops (verified severity → AI severity → unassessed last; ties by waiting time), `pgr_dijkstra` between consecutive stops, save LINESTRING + km
- [x] Assign driver (`tbl_dispatch_assignments`), driver stop updates, auto-resolve reports when collected. Assigning a route is now a 409 if any of its reports is no longer `validated` (e.g. rejected while the route was a draft), and a skipped stop puts its report back to `validated` so it can go on a new route. *(These two: type-checked only.)*
- [x] Admin: create staff accounts, change roles
- [ ] Reject reports outside the barangay boundary (`ST_Within`)
- [~] Token refresh / logout strategy (done, stateless); HTTPS in deployment still to do
- [x] Postman collection for all endpoints (Testing Procedures).
- [x] `POST /auth/change-password` (login required, checks the current password, 10 tries per 15 min per user, `password_changed` audit entry; wrong current password is a 400 so the web app does not log the user out) and `GET /activity/mine` (dispatcher/admin: own latest 100 audit entries). A password change now also signs out every other session: `db/migrations/002_password_changed_at.sql` adds `tbl_users.password_changed_at` (npm script `db:password-changed-at`; `schema.sql` untouched), and `requireAuth` and `POST /auth/refresh` answer 401 for any token issued before it. The response returns a fresh `token` for the current device; **the web and mobile apps do not store it yet, so for now the user is signed out after changing the password.** *(Type-checked only: not yet run against the database. The migration has NOT been run yet and must be applied before the server is restarted.)*
- [x] Review fixes — `duplicateOf` can no longer make a cycle (A → B → A, also through longer chains; 409); re-reviewing a report without changing its status (e.g. validated again to change the severity) no longer sends a second citizen notification; the auth DB lookup now runs once per request instead of twice on `/api/admin/*` and `/api/notifications/*`. *(Type-checked only: not yet run against the database.)*
- [x] `PATCH /auth/me` (login required) — changes full name and contact number only; any other field (email, role…) is a 400; 20 updates per 15 min per user; a contact number already used by another account is a 409; `profile_updated` audit entry. *(Type-checked only: not yet run against the database. The contact number cannot be cleared, and there is no UNIQUE constraint behind the 409 check.)*
- [x] `GET /routes/:id` (dispatcher/admin) — route info plus each stop's order, status, report id, category, severity and landmark; `GET /routes` and `GET /routes/:id` also return `done_stop_count` (collected + skipped). *(Type-checked only: not yet run against the database.)*
- [x] `GET /reports` server-side filters (`status` single / repeated / comma-separated, `category`, `severity`, `from`, `to`, `q`, `sort`), pagination (`limit` 1-200, `offset`) and `thumbnail_url` (signed link of the first photo). Without `limit`/`offset` it still returns the plain array of the 200 newest; with either one it returns `{ total, limit, offset, reports }`. Bad filter values are now a 400. *(Type-checked only: not yet run against the database or the bucket. `from`/`to` compare against the stored timestamp as-is, so check the day boundary once the database timezone is decided.)*
- [x] `DELETE /routes/:id` (dispatcher/admin) — deletes a **draft** route with its stops in one transaction, puts any report still `assigned` / `in_progress` back to `validated`, `route_deleted` audit entry; 409 if the route is dispatched or completed, 404 if missing. *(Type-checked only: not yet run against the database.)*
- [x] `DELETE /routes/:id/stops/:stopId` (dispatcher/admin) — removes one stop from a **draft** route (e.g. a report rejected after the route was made, which blocked the assign forever), closes the gap in the stop order and recalculates the line and distance; a rejected / duplicate report keeps its status; 409 if the route is not a draft or it is the last stop (delete the route instead); `route_stop_removed` audit entry. *(Type-checked only: not yet run against the database.)*
- [x] Skipped report can be re-routed right away — `POST /routes` no longer counts a `skipped` stop as "already on an open route", so the report does not have to wait for the whole old route to be completed. *(Type-checked only: not yet run against the database.)*
- [x] `scripts/route-state-checks.ts` (`npm run check:routes`, dev server must be running) — 5 checks: delete draft → reports validated; rejected report → remove stop → assign works; dispatched route cannot be deleted / changed (and driver role is 403); skip stop → re-route succeeds; last stop cannot be removed. Makes its own tester accounts and reports; remove them with `npm run cleanup:tester`. Postman: "Remove stop from draft route", "Delete draft route", "Update stop: skipped". *(Type-checked only: the script and the Postman requests have NOT been run yet.)*
- [x] Dispatch race fixes (`dispatch.routes.ts`) — (1) `POST /routes`: the availability check now runs inside the transaction with the report rows locked in `report_id` order, so two creates of the same report at the same time give one 201 and one 409; (2) `PATCH /driver/stops/:id` also locks the assignment row, so two stop updates sent together can no longer leave a finished route stuck as not completed; (3) `DELETE /routes/:id` and `DELETE /routes/:id/stops/:stopId` no longer put a report back to `validated` when another open route still holds it. `check:routes` now has 8 checks (6: concurrent double-create, 7: report held by another route, 8: last two stops collected together). Postman: descriptions on "Create route", "Remove stop from draft route", "Update stop: collected". *(Type-checked only: the new checks and the Postman requests have NOT been run yet. Routes that already share a report from before the fix are not cleaned up.)*
- [x] `scripts/regression-checks.ts` (`npm run check:all`, dev server must be running) — (1) RBAC matrix built by reading `src/index.ts` and every file in `src/routes/` (method + path + `requireRole` roles), each endpoint called with no token (401), each disallowed role (403) and each allowed role (not 401/403) using invalid bodies / ids so nothing is created; (2) auth: wrong password 401, change-password kills the old token and returns a working one, `PATCH /auth/me` duplicate contact number 409, tampered JWT 401; (3) reports: `POST /reports` idempotent on `clientUuid`, `photoPaths` of another user / report rejected, `GET /reports` filter and paging counts, `duplicateOf` cycle 409; (4) change-password 429 on the 11th attempt (runs last, locks only its own tester account for 15 min). Makes its own tester accounts (including a tester admin) and reports; remove them with `npm run cleanup:tester`. 7 logins per run against the 20 per 15 min login limit. Check 3 uploads one small JPEG to the bucket and triggers one AI call. Skipped endpoints are printed at the end. *(Type-checked only: the script has NOT been run yet.)*
- [x] Input-validation sweep (`src/middleware/validate.ts`, one shared helper) — malformed input that used to be a 500 is now a 400: `PATCH /notifications/:id/read` with a non-UUID id; `POST /auth/login` with a non-string `identifier` / `password`; `GET /reports/clusters?eps=` negative / not a number / above 100000; `GET /reports?from=|to=0000-..` (no year zero in Postgres); a NUL byte (`\0`) in any body or query string (global `rejectNullBytes` in `src/index.ts`). Success responses are unchanged. `check:all` has a new section 5: every route with an `:id` param is called with `not-a-uuid` and must answer 400 or 404 (never 500), plus the bad query values above. *(Type-checked only: the fixes and section 5 have NOT been run against the server or database yet.)*
- [x] Status-lifecycle fixes (from `docs/status-lifecycle.md` Observations 1, 5, 7) — (1) `PATCH /admin/users/:id/status` (suspend / deactivate) and `PATCH /admin/users/:id/role` (away from driver) are a 409 "This driver still has an open route. Reassign or finish their route first." while the driver has an assignment that is not completed; the user row is locked and checked in the same transaction as the update; activating is always allowed. (2) `PATCH /reports/:id/review` on a `rejected` or `duplicate` report is a 409; re-reviewing a `validated` report still works. (3) A skipped stop now notifies the citizen "Collection for report #… was postponed. The report is back in the queue for the next route." (same `status_update` type). `check:all` has a new section 6 (6a driver with an open route, 6b re-review); `check:routes` check 8 now puts its rejected report back to `validated` in the database instead of through the review API. *(Type-checked only: the fixes and the new checks have NOT been run against the server or database yet. There is still no reassign endpoint, so "reassign" in the message is not possible yet; the route has to be finished.)*
- [x] Performance prep (Table 3) — `db/migrations/001_perf_indexes.sql` (3 new indexes; `schema.sql` untouched), `scripts/perf-seed.ts` (1,000 `[PERF-TEST]` reports), `scripts/perf-cleanup.ts` (removes only those), `scripts/perf-test.ts` (autocannon, 50 connections, heatmap + reports list). npm scripts: `db:indexes`, `perf:seed`, `perf:cleanup`, `perf:test`. *(Type-checked only: the migration and the scripts have NOT been run yet.)*

## 2. Citizen mobile app (`apps/mobile/`) — Figma row 1 (left)
- [x] Login (Figma 18:6)
- [x] Sign Up (19:86) + privacy and 18+ checkboxes
- [x] Home (22:321) — greeting, Report Waste card, stats, recent reports
- [x] My Reports (22:543) — All / Active / Resolved filter, pull to refresh
- [x] Bottom tab bar with raised Report button + Alerts badge
- [x] Step 1 Photo (23:6) — in-app camera, up to 5 photos, delete
- [x] Step 2 Location (23:94) — `react-native-maps` map that starts at the GPS position (falls back to the Sapang Biabas center when GPS is denied; the citizen must then place the pin before Next is enabled), draggable pin, tap the map to move it, lat/lng saved in the report draft. *(Type-checked only: not yet run on a phone. Not compared against the Figma frame. **Android builds need a Google Maps API key** in `app.json` (`android.config.googleMaps.apiKey`) — not added yet; Expo Go works without it. Pin is not limited to the barangay boundary yet.)*
- [x] Step 3 Details (23:270) — category, severity chips, description, landmark
- [x] Step 4 Review & Submit (23:364) + AI consent
- [x] Report Submitted / Saved Offline screens
- [x] Notifications (23:495)
- [x] Profile (24:641) + Log Out
- [x] Report detail (39:7) — header + summary, status timeline from the `statusHistory` of `GET /reports/:id`, swipeable photo carousel using the signed photo links, small read-only map of the report location. *(Type-checked only: not yet run on a phone or against the real API. Not compared against the Figma frame. The map needs the same Google Maps key as Step 2 on Android builds.)*
- [x] Offline queue (`offlineQueue.ts`) — save/flush/auto-sync on reconnect + photo upload: compress → signed upload URL (`POST /reports/photo-upload-url`) → direct upload to the private bucket → `POST /reports` with storage paths; per-report queued / syncing / failed status on the result screen. *(Type-checked only: **not yet run on a phone or against the real bucket** — cover it in the section 6 offline test.)*
- [x] Offline queue owner fix — every queue item is tagged with the `userId` that created it; only the logged-in user's items are flushed and shown, other users' items stay on the phone untouched, Log Out keeps the queue, and a user's leftover items are sent when they log in again. Old untagged items are only adopted when an uploaded photo path proves the owner; otherwise they stay unsent. *(Type-checked only: test with two accounts on one phone.)*
- [x] Replace all mock data with API calls (Home, My Reports, Alerts, Profile) — Home greeting from `/auth/me`, stats + recent reports from `GET /reports/mine`; My Reports with filter, pull to refresh and the offline queue items on top; Alerts from `GET /notifications` with mark-as-read on tap and a live unread badge on the tab; Profile name/email from `/auth/me`; loading, empty and error states on all four. Report detail header + summary now reads `GET /reports/:id`. `mock-data.ts` deleted. *(Type-checked only: not yet run on a phone or against the real API.)*
- [~] Remember login — token saved with `expo-secure-store`, auto-redirect to Home when a saved token is still usable, `/auth/refresh` once half the token lifetime has passed, back to Login on a 401, Log Out clears the saved token and cached profile *(type-checked only)*. **Limit:** `/auth/refresh` only accepts a still-valid token, so after the token fully expires (`JWT_EXPIRES_IN`, default 1h) the citizen has to log in again. **Still to do:** remove the dev "empty login" shortcut before UAT (it only works when `__DEV__` is true).
- [x] Edit Profile, Change Password, Data Privacy Notice, Help / How It Works screens (`app/account/`), all linked from Profile. Edit Profile uses `PATCH /auth/me` and refreshes the cached profile; Change Password uses `POST /auth/change-password` and shows the server's "Current password is incorrect" message; loading, error and success states. *(Type-checked only: not yet run on a phone or against the real API. Not in Figma, so not compared against any frame. **Data Privacy Notice and Help text are placeholders marked "TODO: replace with manuscript wording"** — replace before UAT.)*
- [ ] Forgot password flow
- [x] Connectivity "Online / Offline" pill (Figma status bar) + count of queued reports — `ConnectivityPill` (NetInfo + the offline queue state) on Home and My Reports. *(Type-checked only: not yet run on a phone. Placement not compared against the Figma frame.)*
- [ ] Push notifications (optional — Appendix O item 33)
- [ ] Test on several Android screen sizes (Testing Procedures)

## 3. Dispatcher dashboard (`apps/web/app/dispatcher/`) — Figma row 2
- [x] Sidebar + TopBar shell (collapse, role badge, logged-in user, working Log Out; the "switch" links were removed because roles are strict)
- [x] Dashboard (47:1159) — KPIs, recent reports table, heatmap preview, active routes, quick actions
- [x] Wire dashboard to the API (`GET /stats`, `/reports`, `/routes`). *Note: the API has no "reports this month" / "resolved this week", so those KPI cards are now "Reports Today" and "Resolved" (all-time). The dashboard heatmap preview is now a small non-interactive Leaflet map fed by `GET /reports/heatmap`. Recent-report thumbnails now use the first photo from `GET /reports` (`thumbnail_url`), placeholder when a report has no photo (type-checked only).*
- [~] **Waste Reports** (48:1693) — wired to `GET /reports` with server-side search, category/severity/date filters, status chips, sort by submitted date and pagination (20 per page, total from the server, so no longer limited to the 200 newest), `?status=` from the URL. Thumbnails are the first photo (signed link), placeholder when there is none. *(Type-checked only: not yet tested in a browser.)* IDs shown as `#` + the last 6 chars of the uuid (full uuid still searchable). **Not done:** row "⋮" menu actions
- [x] **Report Review** — photos, AI severity + confidence or "Unassessed", confirm/override, validate/reject/duplicate (Table 2: Validation, Severity Review, Duplicate Handling). Severity must be picked explicitly (no default), Reject/Duplicate ask for confirmation, and controls only show for submitted/under_validation/validated reports
- [x] **Map & Heatmap** — Leaflet + OSM + leaflet.heat (`components/map/`, loaded with `next/dynamic` `ssr:false`), heat layer, DBSCAN clusters with eps presets (25/50/100/200 m) joined client-side to `GET /reports?status=validated`, cluster popup with "Create route from cluster". *No boundary polygon yet (see Setup).* Heatmap performance item below is still open.
- [x] **Routes & Dispatch** — routes list with status filter, Create Route (pick validated reports, server orders stops, confirm dialog), route detail with map and Assign Driver (busy-driver warning). *Routes are straight-line estimates (no pgRouting road network loaded). Route detail now loads `GET /routes/:id` and shows a Stops table (order, report link, category, severity, landmark, stop status) with done/total progress; reload to refresh (type-checked only).*
- [x] **Drivers** page — `GET /drivers` joined with `GET /routes` (Available / On route, link to active route, "done/total stops done" progress from `done_stop_count`). *(Progress column type-checked only.)*
- [x] Notifications (`GET /notifications`, mark as read, link to the report), My Activity (`GET /activity/mine`, latest 100), Profile & Settings (profile from `/auth/me`, read-only because there is no edit-profile endpoint, plus a change-password form) — loading, empty and error states on all three. *(Type-checked only: not yet tested in a browser. Not compared against the Figma frames.)* The top-bar bell links to the Notifications page and shows an unread count from `GET /notifications` (polled every 60 s, hidden when 0, "50+" cap; the server only creates notifications for citizens, so staff normally see none).
- [x] Protect `/dispatcher` (client-side `RoleGuard`: redirects to `/login` without a valid dispatcher session; strict roles, so admins cannot enter)
- [ ] Heatmap/dashboard queries ≤ 3 s at 1,000 records / 50 concurrent requests (Table 3). *Prep is ready (indexes migration + seed / cleanup / autocannon scripts, see section 1) but the test itself has not been run.*

## 4. Admin console (`apps/web/app/admin/`) — Figma row 3
- [x] Shell + routed placeholder pages
- [x] User Management (search/filters, Suspend/Activate, change role, create staff) and Audit Logs (latest 200, filters)
- [x] Admin Dashboard (KPIs from `GET /stats`, users by role and status counted from `GET /admin/users`, latest 8 audit entries), Reports (restricted: read-only list of the 200 newest reports with search and status/category filters, no review actions and no detail page), Profile & Settings (same profile + change-password as the dispatcher; no system settings because the API has none) — loading, empty and error states. *(Type-checked only: not yet tested in a browser. Not compared against the Figma frames. Table 4 is not in `docs/`, so "restricted" was taken as read-only: confirm against the manuscript.)*
- [x] Protect `/admin` (client-side `RoleGuard`, admin only). *Admin Notifications and Data Privacy are still placeholders.*

## 5. Driver PWA (`apps/web/app/driver/`) — Figma row 1 (right)
- [x] Routed placeholder pages + web manifest
- [x] Home with assigned route, Route map (Leaflet), Stop detail with Arrived / Collected / Skipped, confirm modal, Alerts, Profile. *Type-checked only — not yet tested in a browser. Alerts will be empty for now: the server does not create driver notifications yet. `GET /api/driver/route` now also returns each stop's severity, description and first photo.*
- [x] Service worker for installability/offline shell (`public/sw.js`, production builds only). *Type-checked only — not yet tested in a browser or installed on a phone. The 192/512px icons are upscaled from the 83px logo; replace with a proper Figma export.*
- [x] Protect `/driver` (client-side `RoleGuard`, driver only). *Type-checked only.*

## 6. Testing & evaluation (manuscript Objectives 4–5)
- [ ] Postman functional tests (spatial insert, DBSCAN clustering, pgRouting distances)
- [ ] pgRouting distance vs reference distances within ±10% (Objective 4)
- [ ] AI accuracy test — 100 photos vs 5 officials' baseline, ≥ 80% (Appendix Q); 95% of AI calls ≤ 10 s
- [ ] AI fallback tests: bad API key, forced delay > 10 s, malformed response, offline submit
- [ ] JWT expiry + RBAC black-box tests (citizen cannot read others' reports, etc.)
- [ ] Offline disconnect/reconnect test
- [ ] **Phone test focus — offline queue** (the 5 manual scenarios most likely to expose a remaining queue bug; real Android phone, real API + bucket):
  - [ ] 1. Kill mid-upload — airplane mode on, submit a report with 3 photos, airplane mode off, force-close the app while "Photos uploaded" shows 1/3 or 2/3, reopen. Expect: it resumes from the saved count, the item leaves the queue, and My Reports shows exactly **one** report with 3 photos. *(not yet run)*
  - [ ] 2. Lost response — submit online and switch to airplane mode the moment the last photo finishes (while `POST /reports` is in flight), then reconnect. Expect: the item is sent on reconnect, no duplicate report on the server (same `clientUuid`), nothing left in the queue. *(not yet run)*
  - [ ] 3. Two accounts, one phone — as user A queue 2 reports offline, log out, log in as user B while still offline, queue 1 report, reconnect. Expect: only B's report syncs and shows under B; A's 2 are hidden and unsent until A logs in again, then they sync under A. *(not yet run)*
  - [ ] 4. Server down with Wi-Fi up — stop the API server, submit a report (stays "Queued"), start the server again **without** touching Wi-Fi or the app. Expect: it syncs by itself within about a minute (60 s retry timer), without pressing "Retry now". Also check that a request never spins longer than about 30 s. *(not yet run)*
  - [ ] 5. Session expires with items queued — queue 2 reports offline, wait until the token is past `JWT_EXPIRES_IN`, reconnect. Expect: back to Login, both items still on the phone (marked "Please log in again"), and both sync after logging in again. Extra: press Log Out while a sync is running and check the app stays logged out after restarting it. *(not yet run)*
- [ ] **Web review fixes — dispatcher draft routes** (browser, dispatcher account, real API):
  - [ ] 1. Remove a stop — make a draft route with 2+ reports, reject one of its reports, try Assign Driver. Expect: the error names the problem report (`#` + last 6 chars). Press Remove on that stop and confirm. Expect: the stop is gone, the others are renumbered, the distance changes, and Assign Driver now works. *(not yet run)*
  - [ ] 2. Last stop and delete — on a draft with 1 stop the Remove button is disabled. Press Delete draft route and confirm. Expect: back on the Routes list, the route is gone, and its reports can be picked again in Create Route. Dispatched / completed routes show neither button. *(not yet run)*
  - [ ] 3. Busy driver — open Assign Driver on a draft while one driver already has an open route. Expect: that driver is listed as "(on a route, not available)" and cannot be picked. *(not yet run)*
  - [ ] 4. Create Route conflict — put report A on a draft route, then in Create Route pick A plus another report and submit. Expect: a 409 message that names A, A is unchecked by itself, and pressing Create Route again works with what is left. *(not yet run)*
- [ ] **Offline queue with corrupted storage** (phone) — with a report queued, overwrite the `cs_report_queue` AsyncStorage value with broken JSON (dev build), reopen the app. Expect: no crash, one warning in the log, My Reports opens, and a new report can still be submitted. *(not yet run)*
- [ ] **`npm run cleanup:apitest`** (server) — without `--yes` it must only print what it would delete for reports `1cfb95cd…631a` and `0aa6e82c…18db` and change nothing; check the printed counts and storage paths before ever adding `--yes`. *(not yet run)*
- [ ] **Web token refresh** (`apps/web/lib/api.ts`; browser, real API):
  - [ ] 1. No forced logout — set `JWT_EXPIRES_IN=2m` on the server, log in as a driver and use the driver app for 5 minutes (open stops, mark Arrived / Collected, switch tabs at least once a minute). Expect: never sent back to Login, and the Network tab shows `POST /auth/refresh` about once a minute. *(not yet run)*
  - [ ] 2. One refresh at a time — same setting, wait 70 s on the dispatcher dashboard, then reload it (several requests start together). Expect: exactly one `POST /auth/refresh` for that burst, and every request succeeds. *(not yet run)*
  - [ ] 3. Network error is not a logout — same setting, wait 70 s, switch DevTools to Offline, press a button that calls the API. Expect: "Cannot reach the server", still logged in; back online within the 2 minutes the next action works. *(not yet run)*
  - [ ] 4. Real expiry still logs out — same setting, leave the driver app untouched for 3 minutes, then tap something. Expect: back to Login (the refresh itself gets a 401). Also suspend the account from the admin console while logged in: the next request goes to Login. *(not yet run)*
  - [ ] 5. Logout during a refresh — throttle the network to Slow 3G, wait 70 s, trigger a request and press Log Out right away. Expect: stays on Login after a page reload (the late refresh must not log the user back in). *(not yet run)*
- [ ] **Driver last stop, lost response** — on the last open stop, press Collected and cut the network right after the request leaves (DevTools Offline), go back online, press Collected again. Expect: "Route completed" with "already saved as collected", not "not on your current route". Repeat on a stop that is not the last: the stop shows its real state and no error. *(not yet run)*
- [ ] **Review 409 refetch** — open a validated report's review page, assign its route to a driver in another tab, then press Reject. Expect: the status badge changes to Assigned and the review buttons are replaced by the "can no longer be reviewed" note. *(not yet run)*
- [ ] **Login double submit** — on Slow 3G press Enter twice on the login form. Expect: the button is disabled while pending and only one `POST /auth/login` is sent. *(not yet run)*
- [ ] Browser tests: Chrome, Edge, Firefox
- [ ] UAT builds for citizens (30), dispatchers (2), drivers (3); ISO/IEC 25010 checklist for 5 IT experts + admin

## 7. Deployment
- [ ] Web → Vercel
- [ ] API + PostGIS → Render or Supabase
- [ ] Gemini → paid tier before field deployment (Data Privacy section)
- [ ] Android build (EAS) for UAT phones
