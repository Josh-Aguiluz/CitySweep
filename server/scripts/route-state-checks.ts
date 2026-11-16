// SPDX-License-Identifier: HAU
/**
 * Mga check para sa route state machine (delete draft route, remove stop, skip tapos re-route),
 * kasama yung mga race fix (sabay na create ng route, sabay na collect ng huling dalawang stop).
 *
 * Usage (mula sa server/ folder, habang tumatakbo yung dev server sa kabilang terminal):
 *   npm run check:routes
 *   npm run check:routes -- --base=http://localhost:4000/api   -> ibang address
 *
 * Gumagawa ito ng sariling tester accounts (citizen, dispatcher, driver) at 3 validated na report,
 * diretso sa database. Hindi nito ginagalaw yung demo accounts o yung totoong reports.
 * Yung email ng tester accounts pasok sa filter ng cleanup-tester-data.ts ("mwiuedh2" + "@example.test"),
 * kaya pagkatapos:   npm run cleanup:tester
 *
 * Random yung password ng tester accounts kada takbo at hindi ito pini-print kahit saan.
 * Paalala: 2 login kada takbo, at 20 login per 15 mins lang yung limit ng /auth/login.
 */
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { argValue, connect } from "./perf-common.js";

const BASE = (argValue("base") ?? "http://localhost:4000/api").replace(/\/+$/, "");
const RUN = randomBytes(4).toString("hex");
const PASSWORD = randomBytes(18).toString("base64url");
const emailOf = (role: string) => `routecheck-${role}-${RUN}.mwiuedh2@example.test`;

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `  (${detail})`}`);
}

interface ApiResult {
  status: number;
  body: any;
}
async function api(method: string, path: string, token: string, body?: unknown): Promise<ApiResult> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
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

async function login(email: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier: email, password: PASSWORD }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`login failed for the tester ${email.split("-")[1]} (HTTP ${res.status})`);
  return ((await res.json()) as { token: string }).token;
}

const client = await connect();
const statusOf = async (reportId: string) =>
  (await client.query<{ status: string }>(`SELECT status FROM tbl_waste_reports WHERE report_id = $1`, [reportId])).rows[0]
    ?.status;

try {
  // ---------- Setup: tester accounts + 3 validated reports (isang transaction) ----------
  const hash = await bcrypt.hash(PASSWORD, 10);
  await client.query("BEGIN");
  const ids: Record<string, string> = {};
  for (const role of ["citizen", "dispatcher", "driver"]) {
    const u = await client.query<{ user_id: string }>(
      `INSERT INTO tbl_users (full_name, email, password_hash, user_role) VALUES ($1, $2, $3, $4::user_role) RETURNING user_id`,
      [`Route Check ${role}`, emailOf(role), hash, role],
    );
    ids[role] = u.rows[0].user_id;
  }
  // Magkakalapit na points sa area ng sample data. Diretso "validated" para hindi na dumaan sa photo
  // upload at AI; yung status history, nilalagyan pa rin para kahawig ng totoong report.
  const reports = await client.query<{ report_id: string }>(
    `WITH new_reports AS (
       INSERT INTO tbl_waste_reports (citizen_id, location_geometry, description, landmark, category,
                                      dispatcher_verified_severity, status)
       SELECT $1::uuid, ST_SetSRID(ST_MakePoint(120.6091 + g * 0.001, 15.2033 + g * 0.001), 4326),
              '[ROUTE-CHECK] report ' || g, '[ROUTE-CHECK] landmark ' || g, 'uncollected'::report_category,
              'medium'::severity_level, 'validated'::report_status
         FROM generate_series(1, 3) AS g
       RETURNING report_id
     ), history AS (
       INSERT INTO tbl_report_status_history (report_id, old_status, new_status, changed_by)
       SELECT report_id, 'submitted'::report_status, 'validated'::report_status, $2::uuid FROM new_reports
     )
     SELECT report_id FROM new_reports`,
    [ids.citizen, ids.dispatcher],
  );
  await client.query("COMMIT");
  const [A, B, C] = reports.rows.map((r) => r.report_id);
  console.log(`Tester run ${RUN}: 3 accounts and 3 validated reports created. API: ${BASE}`);

  const dispatcher = await login(emailOf("dispatcher"));
  const driver = await login(emailOf("driver"));

  // ---------- Check 1: create route -> delete draft -> validated pa rin at pwede ulit i-route ----------
  const r1 = await api("POST", "/routes", dispatcher, { reportIds: [A, B] });
  const del1 = await api("DELETE", `/routes/${r1.body?.routeId}`, dispatcher);
  const gone = await api("GET", `/routes/${r1.body?.routeId}`, dispatcher);
  check(
    "1. delete draft route: 200, route is gone, reports are back to validated",
    r1.status === 201 && del1.status === 200 && gone.status === 404 &&
      (await statusOf(A)) === "validated" && (await statusOf(B)) === "validated",
    `create ${r1.status}, delete ${del1.status}, get ${gone.status}`,
  );

  // ---------- Check 2: draft na may rejected na report -> alisin yung stop -> pwede nang i-assign ----------
  const r2 = await api("POST", "/routes", dispatcher, { reportIds: [A, B, C] });
  const routeId = r2.body?.routeId as string;
  const reject = await api("PATCH", `/reports/${B}/review`, dispatcher, { verifiedSeverity: "low", decision: "rejected" });
  const assignBlocked = await api("POST", `/routes/${routeId}/assign`, dispatcher, { driverId: ids.driver });
  const detail = await api("GET", `/routes/${routeId}`, dispatcher);
  const stopB = (detail.body?.stops ?? []).find((s: { report_id: string }) => s.report_id === B)?.stop_id;
  const removed = await api("DELETE", `/routes/${routeId}/stops/${stopB}`, dispatcher);
  const assigned = await api("POST", `/routes/${routeId}/assign`, dispatcher, { driverId: ids.driver });
  check(
    "2. draft with a rejected report: assign 409, remove the stop 200 (report stays rejected), assign 201",
    r2.status === 201 && reject.status === 200 && assignBlocked.status === 409 && removed.status === 200 &&
      assigned.status === 201 && (await statusOf(B)) === "rejected" && (await statusOf(A)) === "assigned",
    `create ${r2.status}, reject ${reject.status}, assign ${assignBlocked.status}, remove ${removed.status}, assign ${assigned.status}`,
  );

  // ---------- Check 3: dispatched na route, bawal nang burahin o bawasan ----------
  const mine = await api("GET", "/driver/route", driver);
  const stopA = (mine.body?.stops ?? []).find((s: { report_id: string }) => s.report_id === A)?.stop_id;
  const delDispatched = await api("DELETE", `/routes/${routeId}`, dispatcher);
  const removeDispatched = await api("DELETE", `/routes/${routeId}/stops/${stopA}`, dispatcher);
  const asDriver = await api("DELETE", `/routes/${routeId}`, driver);
  check(
    "3. dispatched route: delete 409, remove stop 409, driver role 403",
    delDispatched.status === 409 && removeDispatched.status === 409 && asDriver.status === 403,
    `delete ${delDispatched.status}, remove ${removeDispatched.status}, driver ${asDriver.status}`,
  );

  // ---------- Check 4: skip stop -> re-route agad kahit bukas pa yung lumang route ----------
  const skip = await api("PATCH", `/driver/stops/${stopA}`, driver, { status: "skipped" });
  const afterSkip = await statusOf(A);
  const r3 = await api("POST", "/routes", dispatcher, { reportIds: [A] });
  check(
    "4. skipped stop: report is validated again and can go on a new draft while the old route is still open",
    skip.status === 200 && skip.body?.routeCompleted === false && afterSkip === "validated" && r3.status === 201,
    `skip ${skip.status}, report ${afterSkip}, re-route ${r3.status}`,
  );

  // ---------- Check 5: huling stop ng draft, bawal alisin (burahin na lang yung route) ----------
  const d3 = await api("GET", `/routes/${r3.body?.routeId}`, dispatcher);
  const lastStop = await api("DELETE", `/routes/${r3.body?.routeId}/stops/${d3.body?.stops?.[0]?.stop_id}`, dispatcher);
  const del3 = await api("DELETE", `/routes/${r3.body?.routeId}`, dispatcher);
  check(
    "5. last stop of a draft: remove 409, delete the route 200",
    lastStop.status === 409 && del3.status === 200,
    `remove ${lastStop.status}, delete ${del3.status}`,
  );

  // ---------- Check 6: sabay na dalawang POST /routes sa iisang report -> isa lang dapat ang pumasa ----------
  // Dito, A = validated (na-skip kanina), C = assigned sa dispatched na route, B = rejected.
  const both = await Promise.all([
    api("POST", "/routes", dispatcher, { reportIds: [A] }),
    api("POST", "/routes", dispatcher, { reportIds: [A] }),
  ]);
  const liveStopsOfA = (
    await client.query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM tbl_route_stops s JOIN tbl_routes r ON r.route_id = s.route_id
        WHERE s.report_id = $1 AND r.status <> 'completed' AND s.stop_status <> 'skipped'`,
      [A],
    )
  ).rows[0].n;
  const bothCodes = both.map((r) => r.status).sort();
  check(
    "6. concurrent double-create of the same report: exactly one 201 and one 409, report is on one open route only",
    bothCodes[0] === 201 && bothCodes[1] === 409 && liveStopsOfA === 1,
    `statuses ${bothCodes.join(" + ")}, open stops for the report ${liveStopsOfA}`,
  );
  const winnerRouteId = both.find((r) => r.status === 201)?.body?.routeId as string | undefined;

  // ---------- Check 7: draft na may report na hawak ng IBANG dispatched route -> hindi ibinabalik sa validated ----------
  // Hindi na ito magagawa sa API (yun nga yung inayos sa check 6), kaya diretso sa database yung
  // dalawang draft, parang lumang data na naiwan ng race. C = assigned pa rin sa route ng driver.
  const makeDraft = async (reportIds: string[]) => {
    const draft = await client.query<{ route_id: string }>(
      `INSERT INTO tbl_routes (dispatcher_id, total_distance_km) VALUES ($1, 0) RETURNING route_id`,
      [ids.dispatcher],
    );
    const stopIds: string[] = [];
    for (let i = 0; i < reportIds.length; i++) {
      const s = await client.query<{ stop_id: string }>(
        `INSERT INTO tbl_route_stops (route_id, report_id, stop_sequence) VALUES ($1, $2, $3) RETURNING stop_id`,
        [draft.rows[0].route_id, reportIds[i], i + 1],
      );
      stopIds.push(s.rows[0].stop_id);
    }
    return { routeId: draft.rows[0].route_id, stopIds };
  };
  const dupe1 = await makeDraft([C, B]);
  const removeHeld = await api("DELETE", `/routes/${dupe1.routeId}/stops/${dupe1.stopIds[0]}`, dispatcher);
  const afterRemoveHeld = await statusOf(C);
  const delDupe1 = await api("DELETE", `/routes/${dupe1.routeId}`, dispatcher);
  const dupe2 = await makeDraft([C]);
  const delHeld = await api("DELETE", `/routes/${dupe2.routeId}`, dispatcher);
  const afterDelHeld = await statusOf(C);
  check(
    "7. draft holding a report that another dispatched route owns: remove stop / delete draft leave it assigned",
    removeHeld.status === 200 && removeHeld.body?.reportReturnedToValidated === false && afterRemoveHeld === "assigned" &&
      delDupe1.status === 200 && delHeld.status === 200 && (delHeld.body?.releasedReportIds ?? []).length === 0 &&
      afterDelHeld === "assigned",
    `remove ${removeHeld.status} (report ${afterRemoveHeld}), delete ${delHeld.status} (report ${afterDelHeld})`,
  );

  // ---------- Check 8: sabay na na-collect yung huling dalawang stop -> dapat completed yung route ----------
  // Tapusin muna yung lumang route (C na lang yung natitira) para malibre yung driver, tapos bagong
  // route na may 2 stop (A at B). Rejected si B mula sa check 2, at 409 na ngayon yung review ng
  // rejected na report, kaya diretso sa database siya ibinabalik sa validated (setup lang ito).
  const collectC = await api("PATCH", `/driver/stops/${(mine.body?.stops ?? []).find((s: { report_id: string }) => s.report_id === C)?.stop_id}`, driver, { status: "collected" });
  const backToValidated = await client.query(
    `UPDATE tbl_waste_reports SET status = 'validated', updated_at = NOW() WHERE report_id = $1 AND status = 'rejected'`,
    [B],
  );
  const revalidate = { status: backToValidated.rowCount === 1 ? 200 : 0 };
  const delWinner = await api("DELETE", `/routes/${winnerRouteId}`, dispatcher);
  const r4 = await api("POST", "/routes", dispatcher, { reportIds: [A, B] });
  const assign4 = await api("POST", `/routes/${r4.body?.routeId}/assign`, dispatcher, { driverId: ids.driver });
  const mine4 = await api("GET", "/driver/route", driver);
  const stops4 = ((mine4.body?.stops ?? []) as { stop_id: string }[]).map((s) => s.stop_id);
  const lastTwo = await Promise.all(stops4.map((id) => api("PATCH", `/driver/stops/${id}`, driver, { status: "collected" })));
  const route4 = await api("GET", `/routes/${r4.body?.routeId}`, dispatcher);
  const completedFlags = lastTwo.filter((r) => r.body?.routeCompleted === true).length;
  check(
    "8. last two stops collected at the same time: both 200, exactly one says routeCompleted, route is completed",
    collectC.status === 200 && collectC.body?.routeCompleted === true && revalidate.status === 200 &&
      delWinner.status === 200 && r4.status === 201 && assign4.status === 201 && stops4.length === 2 &&
      lastTwo.every((r) => r.status === 200) && completedFlags === 1 && route4.body?.status === "completed" &&
      route4.body?.assignment_status === "completed" && (await statusOf(A)) === "resolved" && (await statusOf(B)) === "resolved",
    `old route ${collectC.status}, create ${r4.status}, assign ${assign4.status}, stops ${lastTwo.map((r) => r.status).join(" + ")}, ` +
      `routeCompleted x${completedFlags}, route ${route4.body?.status}`,
  );

  console.log(`\n${passed} passed, ${failed} failed. Remove the tester data with: npm run cleanup:tester`);
  if (failed) process.exitCode = 1;
} catch (err) {
  await client.query("ROLLBACK").catch(() => undefined);
  console.error("Route checks stopped:", (err as Error).message);
  console.error("If tester data was already created, remove it with: npm run cleanup:tester");
  process.exitCode = 1;
} finally {
  await client.end();
}
