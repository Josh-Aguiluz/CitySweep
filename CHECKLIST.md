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
- [ ] PostgreSQL with PostGIS + pgRouting (local or Supabase); run `schema.sql`
- [ ] Supabase Storage bucket `report-photos`
- [ ] Gemini API key (server `.env` only — never in the app)
- [ ] Load OpenStreetMap road network of Sapang Biabas into pgRouting (`osm2pgrouting`)
- [ ] Barangay boundary polygon (GeoJSON) for the maps and for rejecting out-of-area reports

## 1. Backend API (`server/`)
- [x] Express app, helmet, CORS, JSON, error handler
- [x] `schema.sql` — all 9 tables from Appendix H with ENUMs, PostGIS geometry, GIST index
- [x] JWT sign/verify + `requireRole()` (Table 4 RBAC) — *Login & Authentication*
- [x] `POST /auth/register`, `POST /auth/login` (email or phone), `GET /auth/me`, rate limiting
- [x] `POST /reports` (idempotent on clientUuid, saves photos + first status history row)
- [x] `GET /reports/mine`, `GET /reports` (dispatcher), `PATCH /reports/:id/review` (validate/reject/duplicate + severity override)
- [x] `GET /reports/heatmap` (validated + unresolved, last 30 days)
- [~] `GET /reports/clusters` (ST_ClusterDBSCAN) — needs testing with real points
- [~] AI severity service — Gemini call, 10 s timeout, JSON validation, EXIF strip, falls back to `unassessed`. **Finalize the prompt** with the approved severity guide (Appendix Q A-1); log response times for the accuracy test
- [x] Admin: list users, suspend/activate, audit log list
- [x] Notifications: list + mark read
- [x] `GET /reports/:id` (detail + photos + status history) — needed by mobile and dispatcher detail pages
- [x] Create notifications on every status change (citizen "Ticket Status Updates")
- [~] **Route generation** — order stops (verified severity → AI severity → unassessed last; ties by waiting time), `pgr_dijkstra` between consecutive stops, save LINESTRING + km
- [x] Assign driver (`tbl_dispatch_assignments`), driver stop updates, auto-resolve reports when collected
- [x] Admin: create staff accounts, change roles
- [ ] Reject reports outside the barangay boundary (`ST_Within`)
- [~] Token refresh / logout strategy (done, stateless); HTTPS in deployment still to do
- [x] Postman collection for all endpoints (Testing Procedures)

## 2. Citizen mobile app (`apps/mobile/`) — Figma row 1 (left)
- [x] Login (Figma 18:6)
- [x] Sign Up (19:86) + privacy and 18+ checkboxes
- [x] Home (22:321) — greeting, Report Waste card, stats, recent reports
- [x] My Reports (22:543) — All / Active / Resolved filter, pull to refresh
- [x] Bottom tab bar with raised Report button + Alerts badge
- [x] Step 1 Photo (23:6) — in-app camera, up to 5 photos, delete
- [~] Step 2 Location (23:94) — GPS works; **map + draggable pin not built** (react-native-maps)
- [x] Step 3 Details (23:270) — category, severity chips, description, landmark
- [x] Step 4 Review & Submit (23:364) + AI consent
- [x] Report Submitted / Saved Offline screens
- [x] Notifications (23:495)
- [x] Profile (24:641) + Log Out
- [~] Report detail (39:7) — header + summary only; **status timeline, map, photo carousel not built**
- [x] Offline queue (`offlineQueue.ts`) — save/flush/auto-sync on reconnect + photo upload: compress → signed upload URL (`POST /reports/photo-upload-url`) → direct upload to the private bucket → `POST /reports` with storage paths; per-report queued / syncing / failed status on the result screen. *(Type-checked only: **not yet run on a phone or against the real bucket** — cover it in the section 6 offline test.)*
- [ ] Replace all mock data with API calls (Home, My Reports, Alerts, Profile)
- [ ] Remember login (auto-redirect if a token is saved); remove the dev "empty login" shortcut before UAT
- [ ] Edit Profile, Change Password, Data Privacy Notice, Help / How It Works screens
- [ ] Forgot password flow
- [ ] Connectivity "Online / Offline" pill (Figma status bar) + count of queued reports
- [ ] Push notifications (optional — Appendix O item 33)
- [ ] Test on several Android screen sizes (Testing Procedures)

## 3. Dispatcher dashboard (`apps/web/app/dispatcher/`) — Figma row 2
- [x] Sidebar + TopBar shell (collapse, role badge, logged-in user, working Log Out; the "switch" links were removed because roles are strict)
- [x] Dashboard (47:1159) — KPIs, recent reports table, heatmap preview, active routes, quick actions
- [x] Wire dashboard to the API (`GET /stats`, `/reports`, `/routes`). *Note: the API has no "reports this month" / "resolved this week", so those KPI cards are now "Reports Today" and "Resolved" (all-time). The dashboard heatmap preview is now a small non-interactive Leaflet map fed by `GET /reports/heatmap`. Recent-report thumbnails are a placeholder image because `GET /reports` returns no photo.*
- [~] **Waste Reports** (48:1693) — wired to `GET /reports`; search, category/severity/date filters, status chips, sort by submitted date, pagination, `?status=` from the URL, all filtered client-side (so limited to the 200 newest reports; no server filters/pagination). Thumbnails are a placeholder (list has no photo); IDs shown as `#` + the last 6 chars of the uuid (full uuid still searchable). **Not done:** row "⋮" menu actions
- [x] **Report Review** — photos, AI severity + confidence or "Unassessed", confirm/override, validate/reject/duplicate (Table 2: Validation, Severity Review, Duplicate Handling). Severity must be picked explicitly (no default), Reject/Duplicate ask for confirmation, and controls only show for submitted/under_validation/validated reports
- [x] **Map & Heatmap** — Leaflet + OSM + leaflet.heat (`components/map/`, loaded with `next/dynamic` `ssr:false`), heat layer, DBSCAN clusters with eps presets (25/50/100/200 m) joined client-side to `GET /reports?status=validated`, cluster popup with "Create route from cluster". *No boundary polygon yet (see Setup).* Heatmap performance item below is still open.
- [x] **Routes & Dispatch** — routes list with status filter, Create Route (pick validated reports, server orders stops, confirm dialog), route detail with map and Assign Driver (busy-driver warning). *Routes are straight-line estimates (no pgRouting road network loaded). Dispatchers see no per-stop details because there is no `GET /routes/:id`.*
- [x] **Drivers** page — `GET /drivers` joined with `GET /routes` (Available / On route, link to active route). No per-stop progress available from the API.
- [~] Notifications, My Activity, Profile & Settings — pages are still stubs. The top-bar bell now links to the Notifications page and shows an unread count from `GET /notifications` (polled every 60 s, hidden when 0, "50+" cap; the server only creates notifications for citizens, so staff normally see none).
- [x] Protect `/dispatcher` (client-side `RoleGuard`: redirects to `/login` without a valid dispatcher session; strict roles, so admins cannot enter)
- [ ] Heatmap/dashboard queries ≤ 3 s at 1,000 records / 50 concurrent requests (Table 3)

## 4. Admin console (`apps/web/app/admin/`) — Figma row 3
- [x] Shell + routed placeholder pages
- [x] User Management (search/filters, Suspend/Activate, change role, create staff) and Audit Logs (latest 200, filters)
- [ ] Admin Dashboard, Reports (restricted), Settings — still stubs
- [x] Protect `/admin` (client-side `RoleGuard`, admin only). *Only Users and Audit Logs are built; the other admin pages are placeholders.*

## 5. Driver PWA (`apps/web/app/driver/`) — Figma row 1 (right)
- [x] Routed placeholder pages + web manifest
- [ ] Home with assigned route, Route map (Leaflet), Stop detail with Arrived / Collected / Skipped, confirm modal, Alerts, Profile
- [ ] Service worker for installability/offline shell
- [ ] Protect `/driver`

## 6. Testing & evaluation (manuscript Objectives 4–5)
- [ ] Postman functional tests (spatial insert, DBSCAN clustering, pgRouting distances)
- [ ] pgRouting distance vs reference distances within ±10% (Objective 4)
- [ ] AI accuracy test — 100 photos vs 5 officials' baseline, ≥ 80% (Appendix Q); 95% of AI calls ≤ 10 s
- [ ] AI fallback tests: bad API key, forced delay > 10 s, malformed response, offline submit
- [ ] JWT expiry + RBAC black-box tests (citizen cannot read others' reports, etc.)
- [ ] Offline disconnect/reconnect test
- [ ] Browser tests: Chrome, Edge, Firefox
- [ ] UAT builds for citizens (30), dispatchers (2), drivers (3); ISO/IEC 25010 checklist for 5 IT experts + admin

## 7. Deployment
- [ ] Web → Vercel
- [ ] API + PostGIS → Render or Supabase
- [ ] Gemini → paid tier before field deployment (Data Privacy section)
- [ ] Android build (EAS) for UAT phones
