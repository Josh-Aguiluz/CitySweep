// SPDX-License-Identifier: HAU
/**
 * Regression checks para sa buong API: RBAC matrix, auth, reports, rate limit, input validation,
 * at status rules (driver na may bukas na route, re-review ng rejected / duplicate).
 * Kada check naka-tali sa totoong route sa server/src/routes/.
 *
 * Usage (mula sa server/ folder, habang tumatakbo yung dev server sa kabilang terminal):
 *   npm run check:all
 *   npm run check:all -- --base=http://localhost:4000/api   -> ibang address
 *
 * Gumagawa ito ng sariling tester accounts (citizen, dispatcher, driver, admin, plus tatlong extra na
 * citizen) at ilang report, diretso sa database. Hindi nito ginagalaw yung demo accounts o yung
 * totoong reports. Yung email ng tester accounts pasok sa filter ng cleanup-tester-data.ts
 * ("mwiuedh2" + "@example.test"), kaya pagkatapos:   npm run cleanup:tester
 *
 * Random yung password ng tester accounts kada takbo at hindi ito pini-print kahit saan. Wala ring
 * token o signed URL na pini-print, status code lang.
 *
 * Mga paalala:
 * - 7 login kada takbo (isa doon sadyang mali yung password), at 20 per 15 mins lang yung limit ng
 *   /auth/login per IP. Kaya mga 2 takbo lang kada 15 mins, kasama pa sa bilang yung check:routes.
 * - Check 3a: totoong report yung ginagawa (isang maliit na gray na JPEG sa bucket + isang AI call).
 *   Nabubura din yun ng cleanup:tester. Kapag walang storage config yung server, retry path lang yung
 *   nache-check at nakalista yun sa "Skipped" sa dulo.
 * - Check 4 (rate limit) yung PINAKAHULI: nilo-lock niya yung change-password ng "limit" tester
 *   account nang 15 mins. Sariling account yun kaya walang ibang check na tinatamaan.
 * - May tester ADMIN account sa database hanggang hindi pa natatakbo yung cleanup:tester.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import sharp from "sharp";
import { argValue, connect } from "./perf-common.js";

const BASE = (argValue("base") ?? "http://localhost:4000/api").replace(/\/+$/, "");
const RUN = randomBytes(4).toString("hex");
const PASSWORD = randomBytes(18).toString("base64url");
const emailOf = (name: string) => `regcheck-${name}-${RUN}.mwiuedh2@example.test`;

const ROLES = ["citizen", "dispatcher", "driver", "admin"] as const;
type Role = (typeof ROLES)[number];

/** Tester accounts: yung unang apat para sa RBAC (isa kada role), yung tatlo may kanya-kanyang gamit. */
const ACCOUNTS: { name: string; role: Role }[] = [
  ...ROLES.map((role) => ({ name: role as string, role })),
  { name: "other", role: "citizen" }, // may contact number, at siya yung "ibang user" sa photo path check
  { name: "auth", role: "citizen" }, // dito lang nagpapalit ng password (check 2)
  { name: "limit", role: "citizen" }, // dito lang yung rate limit (check 4), mala-lock siya
];
// Halatang peke yung number (000-...) para hindi tumama sa totoong contact number na pang-login.
const OTHER_CONTACT = `000-${Array.from(randomBytes(10), (b) => b % 10).join("")}`;
/** Nasa landmark ng mga report para sa filter check. May RUN para yung sa takbong ito lang ang tumama sa ?q=. */
const MARKER = `[REG-CHECK ${RUN}]`;

let passed = 0;
let failed = 0;
const skipped: string[] = []; // "ano, bakit" - pini-print sa dulo
const notes: string[] = []; // hindi FAIL pero dapat tingnan (hal. 5xx sa allowed na role)
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `  (${detail})`}`);
}

interface ApiResult {
  status: number;
  body: any;
}
/** token = null kapag walang Authorization header (para sa "no token -> 401"). */
async function api(method: string, path: string, token: string | null, body?: unknown): Promise<ApiResult> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null; // hindi JSON yung sagot, status code na lang yung titingnan
  }
  return { status: res.status, body: json };
}

const tryLogin = (email: string, password: string) => api("POST", "/auth/login", null, { identifier: email, password });
async function login(name: string): Promise<string> {
  const res = await tryLogin(emailOf(name), PASSWORD);
  if (res.status !== 200 || typeof res.body?.token !== "string") {
    throw new Error(`login failed for the tester "${name}" (HTTP ${res.status})`);
  }
  return res.body.token as string;
}

// ---------- RBAC table: binabasa mismo yung router files ----------
// Hindi naka-hardcode yung listahan ng endpoint. Binabasa natin yung src/index.ts (saan naka-mount yung
// bawat router) at lahat ng file sa src/routes/ (method, path, requireAuth, requireRole). Kaya kapag
// may bagong endpoint, kasama na agad siya sa matrix sa susunod na takbo.
interface Endpoint {
  method: string;
  path: string; // relative sa BASE, hal. "/reports/:id/review"
  file: string;
  auth: boolean; // dumadaan ba sa requireAuth
  roles: Role[] | null; // null = kahit anong role basta naka-login
}

function rolesIn(code: string): Role[] | null {
  const call = /requireRole\(([^)]*)\)/.exec(code);
  if (!call) return null;
  return [...call[1].matchAll(/["'](\w+)["']/g)].map((m) => m[1] as Role);
}

function buildRbacTable(): { endpoints: Endpoint[]; problems: string[] } {
  const problems: string[] = [];
  const endpoints: Endpoint[] = [];
  const srcDir = fileURLToPath(new URL("../src/", import.meta.url));

  // app.use("/api/reports", reportsRouter) -> reportsRouter = "/reports" (nasa BASE na yung "/api")
  const mounts = new Map<string, string>();
  const indexSrc = readFileSync(`${srcDir}index.ts`, "utf8");
  for (const m of indexSrc.matchAll(/app\.use\(\s*["']([^"']+)["']\s*,\s*(\w+Router)\s*\)/g)) {
    mounts.set(m[2], m[1].replace(/^\/api(?=\/|$)/, "").replace(/\/+$/, ""));
  }

  for (const file of readdirSync(`${srcDir}routes`).filter((f) => f.endsWith(".ts")).sort()) {
    const src = readFileSync(`${srcDir}routes/${file}`, "utf8");

    // Router-level: reportsRouter.use(requireAuth) / usersRouter.use(requireAuth, requireRole("admin"))
    const routerLevel = new Map<string, { auth: boolean; roles: Role[] | null }>();
    for (const m of src.matchAll(/\b(\w+Router)\.use\(([^;]*)\);/g)) {
      const old = routerLevel.get(m[1]);
      routerLevel.set(m[1], {
        auth: (old?.auth ?? false) || m[2].includes("requireAuth"),
        roles: rolesIn(m[2]) ?? old?.roles ?? null,
      });
    }

    // Bawat route: xRouter.post("/path", <middlewares>, async (req, res) => ...
    // Yung nasa pagitan ng path at ng "async" yung mga middleware niya.
    const routePattern = /\b(\w+Router)\.(get|post|put|patch|delete)\(\s*["'`]([^"'`]+)["'`]\s*,([^]*?)\basync\b/g;
    let parsedHere = 0;
    for (const m of src.matchAll(routePattern)) {
      const [, router, method, routePath, middlewares] = m;
      parsedHere++;
      if (middlewares.includes("Router.")) {
        problems.push(`${file}: could not read the middlewares of ${method.toUpperCase()} ${routePath}`);
        continue;
      }
      const mount = mounts.get(router);
      if (mount === undefined) {
        problems.push(`${file}: ${router} is not mounted in src/index.ts`);
        continue;
      }
      const level = routerLevel.get(router);
      const own = rolesIn(middlewares);
      // Kapag may requireRole pareho sa router at sa route, yung pasok sa dalawa lang yung allowed.
      const roles = own && level?.roles ? own.filter((r) => level.roles!.includes(r)) : (own ?? level?.roles ?? null);
      endpoints.push({
        method: method.toUpperCase(),
        path: `${mount}${routePath}`.replace(/(.)\/+$/, "$1"),
        file,
        auth: (level?.auth ?? false) || middlewares.includes("requireAuth") || !!roles,
        roles,
      });
    }
    // Panigurado: kung may route na hindi nabasa ng pattern sa taas (hal. hindi async yung handler),
    // FAIL dapat, hindi tahimik na nawawala sa matrix.
    const declared = src.match(/\b\w+Router\.(get|post|put|patch|delete)\(/g)?.length ?? 0;
    if (declared !== parsedHere) problems.push(`${file}: ${declared} routes declared but only ${parsedHere} were parsed`);
  }
  return { endpoints, problems };
}

// Paano tatawagin nang ligtas yung mga endpoint na may binabago (hindi GET). Puro invalid na body o
// invalid na id ito, kaya 400 agad sa validation at walang nagagawa / nabubura na totoo.
// Yung GET, ligtas na by default (random na UUID yung :id, kaya 404 lang).
// Kapag may bagong non-GET na endpoint na wala dito, hindi siya tatawagin: mapupunta sa "Skipped".
const BAD_ID = "not-a-uuid";
const SAFE_CALLS: Record<string, { body?: unknown; param?: string; query?: string }> = {
  "POST /auth/refresh": {}, // bagong token lang yung sagot, walang sinusulat sa DB
  "POST /auth/logout": {}, // audit log row lang ng tester (nabubura ng cleanup:tester)
  "POST /auth/change-password": { body: {} },
  "PATCH /auth/me": { body: {} },
  "POST /reports/photo-upload-url": { body: {} },
  "POST /reports": { body: {} },
  "PATCH /reports/:id/review": { body: {}, param: BAD_ID },
  "POST /routes": { body: {} },
  "POST /routes/:id/assign": { body: {}, param: BAD_ID },
  "DELETE /routes/:id": { param: BAD_ID },
  "DELETE /routes/:id/stops/:stopId": { param: BAD_ID },
  "PATCH /driver/stops/:id": { body: {}, param: BAD_ID },
  "PATCH /admin/users/:id/status": { body: {}, param: BAD_ID },
  "POST /admin/users": { body: {} },
  "PATCH /admin/users/:id/role": { body: {}, param: BAD_ID },
  "PATCH /notifications/:id/read": { param: BAD_ID }, // may UUID check na ito (400), gaya ng iba
  "GET /reports": { query: "limit=1" }, // para isang row lang, hindi yung 200 newest
};

const client = await connect();
const count = async (sql: string, params: unknown[]) => (await client.query<{ n: number }>(sql, params)).rows[0].n;

try {
  // ---------- Setup: tester accounts + mga report (isang transaction) ----------
  const hash = await bcrypt.hash(PASSWORD, 10);
  await client.query("BEGIN");
  const ids: Record<string, string> = {};
  for (const acc of ACCOUNTS) {
    const u = await client.query<{ user_id: string }>(
      `INSERT INTO tbl_users (full_name, email, contact_number, password_hash, user_role)
       VALUES ($1, $2, $3, $4, $5::user_role) RETURNING user_id`,
      [`Regression Check ${acc.name}`, emailOf(acc.name), acc.name === "other" ? OTHER_CONTACT : null, hash, acc.role],
    );
    ids[acc.name] = u.rows[0].user_id;
  }
  const seedReport = async (
    landmark: string, category: string, aiSeverity: string, verified: string | null, status: string,
  ): Promise<string> => {
    const r = await client.query<{ report_id: string }>(
      `INSERT INTO tbl_waste_reports (citizen_id, location_geometry, description, landmark, category,
                                      ai_severity_level, dispatcher_verified_severity, status)
       VALUES ($1, ST_SetSRID(ST_MakePoint(120.6091, 15.2033), 4326), '[REG-CHECK] seeded report', $2,
               $3::report_category, $4::ai_severity, $5::severity_level, $6::report_status)
       RETURNING report_id`,
      [ids.citizen, landmark, category, aiSeverity, verified, status],
    );
    return r.rows[0].report_id;
  };
  // 6 na report para sa filter check. Alam natin yung tamang bilang kada filter kasi tayo yung gumawa:
  //   status: submitted 2, validated 3, rejected 1          category: uncollected 2, illegal_dumping 2
  //   severity (verified kung meron, kung wala yung AI): high 2, low 2, medium 1, unassessed 1
  // Yung #3 at #4, magkaiba yung AI at verified, para ma-check na verified yung nasusunod.
  const FILTER_SEED: [string, string, string | null, string][] = [
    ["uncollected", "unassessed", null, "submitted"],
    ["illegal_dumping", "high", null, "submitted"],
    ["illegal_dumping", "high", "low", "validated"],
    ["missed_schedule", "low", "high", "validated"],
    ["other", "medium", "medium", "rejected"],
    ["uncollected", "low", null, "validated"],
  ];
  for (let i = 0; i < FILTER_SEED.length; i++) {
    const [category, ai, verified, status] = FILTER_SEED[i];
    await seedReport(`${MARKER} filter ${i + 1}`, category, ai, verified, status);
  }
  // 3 pang report para sa duplicateOf cycle. Ibang landmark para hindi sila sumama sa bilang sa taas.
  const [X, Y, Z] = [
    await seedReport(`[REG-DUP ${RUN}] X`, "other", "unassessed", null, "submitted"),
    await seedReport(`[REG-DUP ${RUN}] Y`, "other", "unassessed", null, "submitted"),
    await seedReport(`[REG-DUP ${RUN}] Z`, "other", "unassessed", null, "submitted"),
  ];
  // Para sa check 6a: isang dispatched na route na naka-assign sa tester driver (may isang stop).
  // Diretso sa database, kaya walang notification o status history na nagagawa. Ibang landmark ulit.
  const routeReport = await seedReport(`[REG-ROUTE ${RUN}]`, "other", "unassessed", "low", "assigned");
  const openRoute = await client.query<{ route_id: string }>(
    `INSERT INTO tbl_routes (dispatcher_id, total_distance_km, status) VALUES ($1, 0, 'dispatched') RETURNING route_id`,
    [ids.dispatcher],
  );
  const openRouteId = openRoute.rows[0].route_id;
  await client.query(`INSERT INTO tbl_route_stops (route_id, report_id, stop_sequence) VALUES ($1, $2, 1)`, [openRouteId, routeReport]);
  await client.query(`INSERT INTO tbl_dispatch_assignments (route_id, driver_id) VALUES ($1, $2)`, [openRouteId, ids.driver]);
  await client.query("COMMIT");
  console.log(`Tester run ${RUN}: ${ACCOUNTS.length} accounts, ${FILTER_SEED.length + 4} reports and 1 dispatched route created. API: ${BASE}`);

  const tokens = {} as Record<Role, string>;
  for (const role of ROLES) tokens[role] = await login(role);

  // ================= Check 1: RBAC matrix (lahat ng router file) =================
  const { endpoints, problems } = buildRbacTable();
  check(
    `1. RBAC table: read ${endpoints.length} endpoints from src/routes/*.ts`,
    endpoints.length > 0 && problems.length === 0,
    problems.join("; ") || "no endpoints found",
  );
  for (const ep of endpoints) {
    const key = `${ep.method} ${ep.path}`;
    if (!ep.auth) {
      // Walang requireAuth = public, kaya walang 401/403 na aasahan. Kahati din nila yung login limiter.
      skipped.push(`${key} (${ep.file}): public endpoint, no requireAuth/requireRole to test; shares the 20 per 15 min login limiter`);
      continue;
    }
    const safe = SAFE_CALLS[key];
    if (ep.method !== "GET" && !safe) {
      skipped.push(`${key} (${ep.file}): changes data and has no entry in SAFE_CALLS yet, so it was not called`);
      continue;
    }
    const url =
      ep.path.replace(/:\w+/g, safe?.param ?? randomUUID()) + (safe?.query ? `?${safe.query}` : "");
    const callers: (Role | null)[] = [null, ...ROLES];
    const results = await Promise.all(callers.map((role) => api(ep.method, url, role ? tokens[role] : null, safe?.body)));
    const wrong: string[] = [];
    callers.forEach((role, i) => {
      const got = results[i].status;
      const isAllowed = role !== null && (ep.roles === null || ep.roles.includes(role));
      if (role === null) {
        if (got !== 401) wrong.push(`no token ${got}, expected 401`);
      } else if (!isAllowed) {
        if (got !== 403) wrong.push(`${role} ${got}, expected 403`);
      } else {
        if (got === 401 || got === 403) wrong.push(`${role} ${got}, expected to get past auth`);
        if (got >= 500) notes.push(`${key} as ${role} returned ${got} (allowed role, so not a FAIL, but look at it)`);
      }
    });
    check(`1. RBAC ${key}  [${ep.roles ? ep.roles.join(", ") : "any logged-in role"}]`, wrong.length === 0, wrong.join("; "));
  }

  // ================= Check 2: Auth (auth.routes.ts + middleware/auth.ts) =================
  // 2a. POST /auth/login, maling password
  const wrongPassword = await tryLogin(emailOf("auth"), `${PASSWORD}-wrong`);
  check("2a. POST /auth/login with a wrong password: 401", wrongPassword.status === 401, `got ${wrongPassword.status}`);

  // 2b. POST /auth/change-password: patay na dapat yung lumang token, gumagana yung bagong ibinalik
  const oldToken = await login("auth");
  const change = await api("POST", "/auth/change-password", oldToken, {
    currentPassword: PASSWORD,
    newPassword: randomBytes(18).toString("base64url"),
  });
  const newToken = typeof change.body?.token === "string" ? (change.body.token as string) : null;
  const oldMe = await api("GET", "/auth/me", oldToken);
  const oldRefresh = await api("POST", "/auth/refresh", oldToken); // bawal ding ipa-refresh yung lumang token
  const newMe = newToken ? await api("GET", "/auth/me", newToken) : { status: 0, body: null };
  check(
    "2b. POST /auth/change-password: old token is 401 afterwards (also on /auth/refresh), the returned token works",
    change.status === 200 && oldMe.status === 401 && oldRefresh.status === 401 &&
      newMe.status === 200 && newMe.body?.user_id === ids.auth,
    `change ${change.status}, old token ${oldMe.status}, old refresh ${oldRefresh.status}, new token ${newMe.status}`,
  );

  // 2c. PATCH /auth/me, contact number na gamit na ng ibang account
  const dupeContact = await api("PATCH", "/auth/me", tokens.citizen, { contactNumber: OTHER_CONTACT });
  const holders = await count(`SELECT COUNT(*)::int AS n FROM tbl_users WHERE contact_number = $1`, [OTHER_CONTACT]);
  check(
    "2c. PATCH /auth/me with another account's contact number: 409, number still belongs to one account",
    dupeContact.status === 409 && holders === 1,
    `got ${dupeContact.status}, accounts with the number ${holders}`,
  );

  // 2d. Pinakialamang JWT (requireAuth). Dalawang klase: sira yung signature, at pinalitan yung
  // payload (role -> admin) pero lumang signature pa rin. Pareho dapat 401.
  const [head, payload, signature] = tokens.citizen.split(".");
  const badSignature = `${head}.${payload}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Record<string, unknown>;
  const forgedPayload = Buffer.from(JSON.stringify({ ...claims, role: "admin" })).toString("base64url");
  const control = await api("GET", "/auth/me", tokens.citizen);
  const tampered = await api("GET", "/auth/me", badSignature);
  const forged = await api("GET", "/admin/users", `${head}.${forgedPayload}.${signature}`);
  check(
    "2d. JWT with a tampered signature: 401; payload edited to role admin with the old signature: 401",
    control.status === 200 && tampered.status === 401 && forged.status === 401,
    `untouched token ${control.status}, tampered signature ${tampered.status}, edited payload ${forged.status}`,
  );

  // ================= Check 3: Reports (reports.routes.ts) =================
  // 3a. POST /reports, parehong clientUuid dalawang beses -> isang report lang
  const uuidA = randomUUID();
  const reportBody = (clientUuid: string, photoPaths: string[]) => ({
    clientUuid, latitude: 15.2033, longitude: 120.6091, category: "other",
    description: "[REG-CHECK] idempotency", landmark: `[REG-API ${RUN}]`, photoPaths, aiConsent: true,
  });
  const reportsWith = (clientUuid: string) =>
    count(`SELECT COUNT(*)::int AS n FROM tbl_waste_reports WHERE client_uuid = $1`, [clientUuid]);
  const upload = await api("POST", "/reports/photo-upload-url", tokens.citizen, { clientUuid: uuidA, index: 0, mimeType: "image/jpeg" });
  const storageOff = upload.status === 503;
  if (storageOff) {
    // Walang storage config yung server, kaya hindi makakagawa ng totoong report sa API. Yung retry
    // path na lang yung iche-check: report na nasa DB na, tapos dalawang POST na pareho yung clientUuid.
    skipped.push("3a first create through POST /reports: photo storage is not configured on the server (503), only the retry path was checked");
    await client.query(
      `INSERT INTO tbl_waste_reports (citizen_id, location_geometry, description, landmark, category, client_uuid)
       VALUES ($1, ST_SetSRID(ST_MakePoint(120.6091, 15.2033), 4326), '[REG-CHECK] idempotency', $2, 'other', $3)`,
      [ids.citizen, `[REG-API ${RUN}]`, uuidA],
    );
    const fakePath = [`${ids.citizen}/${uuidA}/0.jpg`];
    const first = await api("POST", "/reports", tokens.citizen, reportBody(uuidA, fakePath));
    const second = await api("POST", "/reports", tokens.citizen, reportBody(uuidA, fakePath));
    const rows = await reportsWith(uuidA);
    check(
      "3a. POST /reports twice with a clientUuid that already exists (retry path only): both 200 duplicateSync, one report",
      first.status === 200 && second.status === 200 && first.body?.duplicateSync === true &&
        first.body?.reportId === second.body?.reportId && rows === 1,
      `first ${first.status}, second ${second.status}, reports with that clientUuid ${rows}`,
    );
  } else {
    // Totoong flow gaya ng mobile app: signed upload URL -> PUT ng photo sa bucket -> POST /reports.
    let putStatus = 0;
    if (upload.status === 200 && typeof upload.body?.uploadUrl === "string") {
      const jpeg = await sharp({ create: { width: 16, height: 16, channels: 3, background: { r: 128, g: 128, b: 128 } } })
        .jpeg()
        .toBuffer();
      const put = await fetch(upload.body.uploadUrl as string, {
        method: "PUT",
        headers: { "Content-Type": "image/jpeg", "x-upsert": "true" },
        body: new Blob([new Uint8Array(jpeg)], { type: "image/jpeg" }),
        signal: AbortSignal.timeout(20_000),
      });
      putStatus = put.status;
    }
    const paths = [String(upload.body?.path ?? "")];
    const first = await api("POST", "/reports", tokens.citizen, reportBody(uuidA, paths));
    const second = await api("POST", "/reports", tokens.citizen, reportBody(uuidA, paths));
    const rows = await reportsWith(uuidA);
    check(
      "3a. POST /reports twice with the same clientUuid: 201 then 200 duplicateSync with the same reportId, one report",
      first.status === 201 && second.status === 200 && second.body?.duplicateSync === true &&
        !!first.body?.reportId && first.body.reportId === second.body?.reportId && rows === 1,
      `upload url ${upload.status}, photo upload ${putStatus}, first ${first.status}, second ${second.status}, reports with that clientUuid ${rows}`,
    );
  }

  // 3b. POST /reports, photoPaths na hindi sa caller (folder ng ibang user / ibang report niya)
  if (storageOff) {
    // Nauuna yung storage check (503) bago yung ownership check, kaya hindi ito maaabot.
    skipped.push("3b photoPaths ownership on POST /reports: photo storage is not configured on the server (503 comes before the ownership check)");
  } else {
    const uuidB = randomUUID();
    const otherUser = await api("POST", "/reports", tokens.citizen, reportBody(uuidB, [`${ids.other}/${uuidB}/0.jpg`]));
    const otherReport = await api("POST", "/reports", tokens.citizen, reportBody(uuidB, [`${ids.citizen}/${uuidA}/0.jpg`]));
    const rows = await reportsWith(uuidB);
    const aboutPaths = (r: ApiResult) => r.status === 400 && String(r.body?.error ?? "").includes("photoPaths");
    check(
      "3b. POST /reports with photoPaths in another user's folder, or from another report: 400, nothing saved",
      aboutPaths(otherUser) && aboutPaths(otherReport) && rows === 0,
      `other user's path ${otherUser.status}, other report's path ${otherReport.status}, reports saved ${rows}`,
    );
  }

  // 3c. GET /reports filters + pagination. Laging may ?q= na marker, kaya yung 6 na report lang natin
  // yung kasama sa bilang kahit may ibang report sa database.
  const list = (params: Record<string, string>) =>
    api("GET", `/reports?${new URLSearchParams({ q: MARKER, ...params })}`, tokens.dispatcher);
  const total = async (params: Record<string, string>) => {
    const r = await list({ limit: "200", ...params });
    const rows = (r.body?.reports ?? []) as Record<string, string | null>[];
    // "consistent" = pareho yung total at yung dami ng rows na ibinalik
    return r.status === 200 && r.body?.total === rows.length ? { n: rows.length, rows } : { n: -1, rows };
  };
  const sevOf = (r: Record<string, string | null>) => r.dispatcher_verified_severity ?? r.ai_severity_level;

  const all = await total({});
  const validated = await total({ status: "validated" });
  const twoStatuses = await total({ status: "validated,rejected" });
  const submitted = await total({ status: "submitted" });
  check(
    "3c. GET /reports ?status: validated 3, submitted 2, validated,rejected 4, no status 6, rows match the filter",
    all.n === 6 && validated.n === 3 && submitted.n === 2 && twoStatuses.n === 4 &&
      validated.rows.every((r) => r.status === "validated") &&
      twoStatuses.rows.every((r) => r.status === "validated" || r.status === "rejected"),
    `all ${all.n}, validated ${validated.n}, submitted ${submitted.n}, validated+rejected ${twoStatuses.n}`,
  );

  const dumping = await total({ category: "illegal_dumping" });
  const uncollected = await total({ category: "uncollected" });
  const bySeverity = [];
  for (const s of ["high", "low", "medium", "unassessed"]) bySeverity.push(await total({ severity: s }));
  const [high, low, medium, unassessed] = bySeverity;
  check(
    "3c. GET /reports ?category and ?severity: counts match the seeded data, severities add up to the total",
    dumping.n === 2 && uncollected.n === 2 && dumping.rows.every((r) => r.category === "illegal_dumping") &&
      high.n === 2 && low.n === 2 && medium.n === 1 && unassessed.n === 1 &&
      high.rows.every((r) => sevOf(r) === "high") && low.rows.every((r) => sevOf(r) === "low"),
    `illegal_dumping ${dumping.n}, uncollected ${uncollected.n}, high ${high.n}, low ${low.n}, medium ${medium.n}, unassessed ${unassessed.n}`,
  );

  const lowerCase = await total({ q: MARKER.toLowerCase() });
  const wildcard = await total({ q: `REG_CHECK ${RUN}` }); // "_" dapat literal, hindi "kahit anong character"
  const combined = await total({ status: "validated", severity: "low" });
  check(
    "3c. GET /reports ?q: case-insensitive, '_' is not a wildcard, filters combine (validated + low = 2)",
    lowerCase.n === 6 && wildcard.n === 0 && combined.n === 2,
    `lower-case q ${lowerCase.n}, q with '_' ${wildcard.n}, validated+low ${combined.n}`,
  );

  const page1 = await list({ limit: "4", offset: "0", sort: "asc" });
  const page2 = await list({ limit: "4", offset: "4", sort: "asc" });
  const pastEnd = await list({ limit: "4", offset: "6" });
  const desc = await list({ limit: "200", sort: "desc" });
  const plain = await list({}); // walang limit/offset = plain array pa rin
  const idsOf = (r: ApiResult) => ((r.body?.reports ?? []) as { report_id: string }[]).map((x) => x.report_id);
  const paged = [...idsOf(page1), ...idsOf(page2)];
  check(
    "3c. GET /reports ?limit/?offset: pages 4 + 2 with no overlap, total stays 6, asc is desc reversed, no limit = plain array",
    page1.body?.total === 6 && page2.body?.total === 6 && pastEnd.body?.total === 6 &&
      idsOf(page1).length === 4 && idsOf(page2).length === 2 && idsOf(pastEnd).length === 0 &&
      new Set(paged).size === 6 && paged.join() === idsOf(desc).reverse().join() &&
      Array.isArray(plain.body) && plain.body.length === 6,
    `page sizes ${idsOf(page1).length} + ${idsOf(page2).length} + ${idsOf(pastEnd).length}, totals ${page1.body?.total}/${page2.body?.total}/${pastEnd.body?.total}, ` +
      `different ids ${new Set(paged).size}, plain array ${Array.isArray(plain.body) ? plain.body.length : "no"}`,
  );

  const badValues: Record<string, string>[] = [{ limit: "0" }, { limit: "201" }, { offset: "-1" }, { status: "bogus" }, { severity: "bogus" }, { category: "bogus" }];
  const badCodes: number[] = [];
  for (const params of badValues) badCodes.push((await list(params)).status);
  check(
    "3c. GET /reports with bad filter values (limit 0 / 201, offset -1, unknown status / severity / category): all 400",
    badCodes.every((code) => code === 400),
    `statuses ${badCodes.join(", ")}`,
  );

  // 3d. PATCH /reports/:id/review, duplicateOf na paikot
  const review = (id: string, duplicateOf: string) =>
    api("PATCH", `/reports/${id}/review`, tokens.dispatcher, { verifiedSeverity: "low", decision: "duplicate", duplicateOf });
  const self = await review(X, X);
  const xOfY = await review(X, Y); // X -> Y, okay
  const yOfX = await review(Y, X); // Y -> X, diretsong cycle
  const yOfZ = await review(Y, Z); // Y -> Z, okay (X -> Y -> Z)
  const zOfX = await review(Z, X); // Z -> X, cycle na dumaan sa Y
  const zRow = await client.query<{ status: string; duplicate_of: string | null }>(
    `SELECT status, duplicate_of FROM tbl_waste_reports WHERE report_id = $1`,
    [Z],
  );
  check(
    "3d. PATCH /reports/:id/review duplicateOf: itself 400, X->Y 200, Y->X 409, Y->Z 200, Z->X 409 (cycle through Y), Z unchanged",
    self.status === 400 && xOfY.status === 200 && yOfX.status === 409 && yOfZ.status === 200 && zOfX.status === 409 &&
      zRow.rows[0]?.status === "submitted" && zRow.rows[0]?.duplicate_of === null,
    `itself ${self.status}, X->Y ${xOfY.status}, Y->X ${yOfX.status}, Y->Z ${yOfZ.status}, Z->X ${zOfX.status}, Z is ${zRow.rows[0]?.status}`,
  );

  // ================= Check 5: Input validation (middleware/validate.ts) =================
  // Nasa unahan ito ng check 4 sa code kasi laging huli dapat yung rate limit check.
  // 5a. Lahat ng route na may :id (o kahit anong :param), tinatawag gamit yung "not-a-uuid" ng role na
  // allowed doon. Dapat 400 o 404, hindi 500 (ibig sabihin umabot sa Postgres yung sirang id).
  // Galing din sa buildRbacTable() yung listahan, kaya kasama agad yung bagong route na may :id.
  // Ligtas itong tawagin kahit hindi GET: walang row na tatama sa id na hindi UUID.
  const withParams = endpoints.filter((ep) => /:\w+/.test(ep.path));
  check(`5a. found ${withParams.length} routes with an :id param`, withParams.length > 0, "no routes with a param found");
  for (const ep of withParams) {
    const key = `${ep.method} ${ep.path}`;
    const role: Role | null = ep.auth ? (ep.roles?.[0] ?? "citizen") : null;
    if (ep.auth && !role) {
      skipped.push(`5a ${key} (${ep.file}): no role is allowed on it, so it cannot be reached`);
      continue;
    }
    const res = await api(ep.method, ep.path.replace(/:\w+/g, BAD_ID), role ? tokens[role] : null, SAFE_CALLS[key]?.body);
    check(`5a. ${key} with "${BAD_ID}" as ${role ?? "no token"}: 400 or 404`, res.status === 400 || res.status === 404, `got ${res.status}`);
  }

  // 5b. Mga query param na dati umaabot sa Postgres / PostGIS nang hindi chine-check.
  const badQueries: [string, Role][] = [
    ["/reports/clusters?eps=-1", "dispatcher"], // negative eps, error sa PostGIS dati
    ["/reports/clusters?eps=abc", "dispatcher"], // NaN
    ["/reports/clusters?eps=1&eps=2", "dispatcher"], // paulit-ulit na param = array
    ["/reports?from=0000-01-01", "dispatcher"], // walang year zero sa Postgres
    ["/reports?q=%00", "dispatcher"], // "\0" sa text
  ];
  const badQueryCodes: number[] = [];
  for (const [path, role] of badQueries) badQueryCodes.push((await api("GET", path, tokens[role])).status);
  const goodEps = await api("GET", "/reports/clusters?eps=25", tokens.dispatcher);
  check(
    "5b. bad query values (eps -1 / abc / repeated, from=0000-01-01, q with a NUL byte): all 400, a normal eps is still 200",
    badQueryCodes.every((code) => code === 400) && goodEps.status === 200,
    `statuses ${badQueryCodes.join(", ")}, eps=25 ${goodEps.status}`,
  );

  // ================= Check 6: Status rules (users.routes.ts, reports.routes.ts) =================
  // Nasa unahan din ito ng check 4 sa code. Dapat pagkatapos ng check 3d (gamit ulit yung X, Y, Z).
  // 6a. Driver na may bukas na route: bawal i-suspend / i-deactivate o palitan ng role (409).
  const setStatus = (status: string) => api("PATCH", `/admin/users/${ids.driver}/status`, tokens.admin, { status });
  const setRole = (role: string) => api("PATCH", `/admin/users/${ids.driver}/role`, tokens.admin, { role });
  const driverRow = async () =>
    (await client.query<{ account_status: string; user_role: string }>(
      `SELECT account_status, user_role FROM tbl_users WHERE user_id = $1`,
      [ids.driver],
    )).rows[0];
  const suspendBusy = await setStatus("suspended");
  const deactivateBusy = await setStatus("deactivated");
  const roleBusy = await setRole("citizen");
  const activateBusy = await setStatus("active"); // pag-activate, laging pwede
  const busyRow = await driverRow();
  check(
    "6a. driver with an open route: suspend 409, deactivate 409, role change 409, activate 200, account unchanged",
    suspendBusy.status === 409 && deactivateBusy.status === 409 && roleBusy.status === 409 && activateBusy.status === 200 &&
      busyRow?.account_status === "active" && busyRow?.user_role === "driver",
    `suspend ${suspendBusy.status}, deactivate ${deactivateBusy.status}, role ${roleBusy.status}, activate ${activateBusy.status}, ` +
      `account is ${busyRow?.account_status} ${busyRow?.user_role}`,
  );
  // Kapag tapos na yung route (diretso sa database, gaya ng setup), pwede na ulit. Ibinabalik din
  // natin sa active pagkatapos para malinis.
  await client.query(`UPDATE tbl_dispatch_assignments SET assignment_status = 'completed' WHERE route_id = $1`, [openRouteId]);
  await client.query(`UPDATE tbl_routes SET status = 'completed' WHERE route_id = $1`, [openRouteId]);
  const suspendFree = await setStatus("suspended");
  const freeRow = await driverRow();
  const reactivate = await setStatus("active");
  check(
    "6a. same driver after the route is completed: suspend 200, then activate 200",
    suspendFree.status === 200 && freeRow?.account_status === "suspended" && reactivate.status === 200,
    `suspend ${suspendFree.status} (account ${freeRow?.account_status}), activate ${reactivate.status}`,
  );

  // 6b. Rejected / duplicate na report, bawal nang i-review ulit (409). Pagkatapos ng 3d:
  // X = duplicate, Z = submitted pa. Yung validated, pwede pa ring i-review ulit (same status).
  const decide = (id: string, decision: string, verifiedSeverity = "low", duplicateOf?: string) =>
    api("PATCH", `/reports/${id}/review`, tokens.dispatcher, { verifiedSeverity, decision, duplicateOf });
  const statusOf = async (id: string) =>
    (await client.query<{ status: string }>(`SELECT status FROM tbl_waste_reports WHERE report_id = $1`, [id])).rows[0]?.status;
  const validateZ = await decide(Z, "validated");
  const validateZAgain = await decide(Z, "validated", "medium"); // severity lang yung pinalitan
  const rejectZ = await decide(Z, "rejected");
  const reopenRejected = await decide(Z, "validated");
  const rejectedToDuplicate = await decide(Z, "duplicate", "low", X);
  const reopenDuplicate = await decide(X, "validated");
  const [zNow, xNow] = [await statusOf(Z), await statusOf(X)];
  check(
    "6b. PATCH /reports/:id/review: validated twice 200 + 200, reject 200, then rejected -> validated / duplicate 409, duplicate -> validated 409, nothing changed",
    validateZ.status === 200 && validateZAgain.status === 200 && rejectZ.status === 200 &&
      reopenRejected.status === 409 && rejectedToDuplicate.status === 409 && reopenDuplicate.status === 409 &&
      zNow === "rejected" && xNow === "duplicate",
    `validate ${validateZ.status} + ${validateZAgain.status}, reject ${rejectZ.status}, rejected->validated ${reopenRejected.status}, ` +
      `rejected->duplicate ${rejectedToDuplicate.status}, duplicate->validated ${reopenDuplicate.status}, Z is ${zNow}, X is ${xNow}`,
  );

  // ================= Check 4: Rate limit (auth.routes.ts, passwordLimiter) - LAGING HULI =================
  // Per user yung limit (10 per 15 mins), kaya sariling account ("limit") yung gamit. Mali yung
  // currentPassword sa lahat ng try, kaya hindi talaga napapalitan yung password niya.
  const limitToken = await login("limit");
  const attempts: number[] = [];
  for (let i = 0; i < 11; i++) {
    const r = await api("POST", "/auth/change-password", limitToken, {
      currentPassword: `wrong-${randomBytes(6).toString("hex")}`,
      newPassword: randomBytes(18).toString("base64url"),
    });
    attempts.push(r.status);
  }
  check(
    "4. POST /auth/change-password rate limit: first 10 attempts are 400 (wrong current password), the 11th is 429",
    attempts.slice(0, 10).every((code) => code === 400) && attempts[10] === 429,
    `statuses ${attempts.join(", ")}`,
  );
  console.log('Note: change-password is now locked for the "limit" tester account for 15 minutes (only that account).');

  if (notes.length) {
    console.log(`\nNotes (${notes.length}):`);
    for (const n of notes) console.log(` - ${n}`);
  }
  console.log(`\nSkipped (${skipped.length}):`);
  for (const s of skipped) console.log(` - ${s}`);
  if (!skipped.length) console.log(" - nothing");

  console.log(`\n${passed} passed, ${failed} failed. Remove the tester data with: npm run cleanup:tester`);
  if (failed) process.exitCode = 1;
} catch (err) {
  await client.query("ROLLBACK").catch(() => undefined);
  console.error("Regression checks stopped:", (err as Error).message);
  console.error("If tester data was already created, remove it with: npm run cleanup:tester");
  process.exitCode = 1;
} finally {
  await client.end();
}
