# CitySweep — Barangay Sapang Biabas

Web-based reporting and GIS-assisted dispatch system (WD401 Group 11 capstone).
This is the **starting point** of the code. The look follows the CitySweep Figma file; the
structure follows the manuscript (decoupled client–server: React Native app, Next.js web, Node.js API, PostgreSQL/PostGIS).

> What's done and what isn't: see **[CHECKLIST.md](./CHECKLIST.md)**.

---

## Folder map — where to code what

```
citysweep/
├── apps/
│   ├── mobile/                 ← CITIZEN app (React Native + Expo)          — Figma row 1, left
│   │   ├── app/                ← SCREENS. One file = one screen (Expo Router)
│   │   │   ├── (auth)/         login.tsx, signup.tsx
│   │   │   ├── (tabs)/         index.tsx (Home), reports.tsx, alerts.tsx, profile.tsx, _layout.tsx (bottom tab bar)
│   │   │   ├── report/         photo.tsx → location.tsx → details.tsx → review.tsx → success.tsx  (4-step flow)
│   │   │   └── reports/[id].tsx  report detail
│   │   ├── src/components/     reusable UI: ReportCard, StatusBadge, TextField, PrimaryButton, StepHeader, Chip
│   │   ├── src/lib/            api.ts (calls the server), offlineQueue.ts (offline sync), ReportDraftContext.tsx, mock-data.ts
│   │   ├── src/theme.ts        ← COLORS, FONTS, RADIUS (from Figma). Change colors here only.
│   │   └── assets/images/      logo + sample photos exported from Figma
│   │
│   └── web/                    ← DISPATCHER dashboard + ADMIN console + DRIVER PWA (Next.js) — Figma rows 2–3 + driver frames
│       ├── app/                ← PAGES. Folder = URL
│       │   ├── login/          /login (staff)
│       │   ├── dispatcher/     /dispatcher (Dashboard, reports, map, routes, drivers — built; notifications, activity, settings still stubs)
│       │   ├── admin/          /admin (users and audit-logs built; dashboard, reports, settings still stubs)
│       │   ├── driver/         /driver (PWA), route, stops/[id]
│       │   └── globals.css     ← COLORS & FONTS (CSS variables from Figma)
│       ├── components/
│       │   ├── shell/          Sidebar, TopBar, AppShell (the layout around every dashboard page)
│       │   ├── ui/             Card, Button, StatusBadge, KpiCard, PageStub
│       │   └── dashboard/      RecentReportsTable, HeatmapPreview, ActiveRoutesList
│       └── lib/                api.ts (session + typed wrappers), mappers.ts, nav.ts (sidebar menu items), types.ts
│
├── server/                     ← BACKEND API (Node.js + Express + PostgreSQL/PostGIS)
│   ├── db/schema.sql           ← all tables from Appendix H (Data Dictionary)
│   ├── db/seed.sql             demo accounts
│   └── src/
│       ├── routes/             auth, reports, dispatch (routes + driver), users (admin), notifications
│       ├── middleware/auth.ts  JWT + role checks (Table 4 RBAC)
│       └── services/           aiSeverity.ts (Gemini), audit.ts
│
├── docs/figma-reference/       screenshots of Figma frames
├── CHECKLIST.md                what is not done yet
└── README.md
```

### Quick rule for the team
| You are working on… | Code goes in… |
|---|---|
| A citizen phone screen | `apps/mobile/app/...` (screen) + `apps/mobile/src/components/` (pieces) |
| A dispatcher or admin page | `apps/web/app/dispatcher/...` or `apps/web/app/admin/...` |
| A driver screen | `apps/web/app/driver/...` |
| A sidebar menu item | `apps/web/lib/nav.ts` |
| Colors / fonts | `apps/web/app/globals.css` **and** `apps/mobile/src/theme.ts` (keep both the same) |
| An API endpoint | `server/src/routes/*.routes.ts` |
| A database table/column | `server/db/schema.sql` (and update Appendix H in the manuscript) |
| Status / category names | `server/src/types.ts`, `apps/web/lib/types.ts`, `apps/mobile/src/lib/types.ts` (keep in sync) |

Every unbuilt page shows a yellow **"Not built yet"** card listing what it needs. Search the code for `TODO(team)` to find the open spots.

---

## Running it

You need **Node.js 20+**, **PostgreSQL 16 with PostGIS + pgRouting**, and the **Expo Go** app on an Android phone.

### 1. Database + API
```bash
cd server
cp .env.example .env          # fill DATABASE_URL and JWT_SECRET
npm install
createdb citysweep
npm run db:schema
npm run hash -- "CitySweep123!"   # paste the hash into db/seed.sql, then:
npm run db:seed
npm run dev                   # http://localhost:4000/api/health
```
(Supabase also works: create a project, enable the `postgis` and `pgrouting` extensions, use its connection string.)

### 2. Web (dispatcher / admin / driver)
```bash
cd apps/web
cp .env.example .env.local
npm install
npm run dev                   # http://localhost:3000  → /login, /dispatcher, /admin, /driver
```
The dispatcher and admin areas need the API running and a staff login (`/login`). The dashboard, Waste Reports and Report Review pages read live data from the server.

### 3. Mobile (citizen)
```bash
cd apps/mobile
cp .env.example .env          # use your PC's LAN IP, not localhost
npm install
npx expo install --fix        # aligns package versions with your Expo SDK
npx expo start                # scan the QR code with Expo Go
```
On the login screen, tapping **Log In with both fields empty** skips login in development so you can click through the screens.

### Git (first time)
```bash
git init && git add . && git commit -m "CitySweep starter"
```
Never commit `.env` files (already in `.gitignore`).
