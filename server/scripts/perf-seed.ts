// SPDX-License-Identifier: HAU
/**
 * Naglalagay ng test reports para sa performance test (Table 3: 1,000 records).
 *
 * Usage (mula sa server/ folder):
 *   npm run perf:seed                  -> 1,000 test reports
 *   npm run perf:seed -- --count=500   -> ibang bilang
 *
 * Paano malalaman na test data:
 *   - citizen_id = yung fake na citizen (perf-test@citysweep.invalid, deactivated)
 *   - description at landmark nagsisimula sa "[PERF-TEST]"
 * Yung perf-cleanup.ts, yung mga report lang na pasok sa DALAWANG kondisyon na yan ang binubura.
 *
 * Walang photo yung mga test report (walang file sa bucket), kaya placeholder yung thumbnail nila.
 * Hindi rin tinatawag yung AI dito; diretso sa database yung insert.
 */
import { argValue, connect, PERF_MARKER, PERF_USER_EMAIL, PERF_USER_NAME } from "./perf-common.js";

const MAX_COUNT = 20000;
// Gitna ng area ng sample data sa seed.sql. Nakakalat yung test points sa mga +/- 1.5 km paikot nito.
const CENTER_LNG = 120.6091;
const CENTER_LAT = 15.2033;
const SPREAD_DEG = 0.03;

const count = Number(argValue("count") ?? 1000);
if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) {
  console.error(`--count must be a whole number from 1 to ${MAX_COUNT}`);
  process.exit(1);
}

const client = await connect();
try {
  await client.query("BEGIN");

  // Gawin (or kunin kung meron na) yung fake citizen. Yung "!" ay hindi valid na bcrypt hash,
  // kaya kahit i-activate pa yung account, walang password na tatama.
  const user = await client.query<{ user_id: string }>(
    `INSERT INTO tbl_users (full_name, email, password_hash, user_role, account_status)
     VALUES ($1, $2, '!', 'citizen', 'deactivated')
     ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
     RETURNING user_id`,
    [PERF_USER_NAME, PERF_USER_EMAIL],
  );
  const userId = user.rows[0].user_id;

  // Isang INSERT lang para sa lahat (generate_series), kasama na yung unang status history row.
  // Halo-halo yung status para kahawig ng totoong data:
  //   60% validated (ito yung lumalabas sa heatmap at clusters, kaya ito yung pinakamabigat),
  //   20% submitted, 10% resolved, 10% rejected.
  // submitted_at: random sa loob ng huling 29 days, para pasok lahat sa 30-day window ng heatmap.
  const inserted = await client.query(
    `WITH picked AS (
       SELECT g,
              (ARRAY['validated','validated','validated','validated','validated','validated',
                     'submitted','submitted','resolved','rejected'])[1 + (g % 10)]::report_status AS status,
              (ARRAY['uncollected','illegal_dumping','missed_schedule','other'])[1 + floor(random() * 4)::int]::report_category AS category,
              (ARRAY['low','medium','high','unassessed'])[1 + (g % 4)]::ai_severity AS ai_sev,
              (ARRAY['low','medium','high'])[1 + floor(random() * 3)::int]::severity_level AS verified_sev,
              NOW() - random() * INTERVAL '29 days' AS submitted
         FROM generate_series(1, $2::int) AS g
     ),
     new_reports AS (
       INSERT INTO tbl_waste_reports
         (citizen_id, location_geometry, description, landmark, category, ai_severity_level, ai_confidence_score,
          dispatcher_verified_severity, status, submitted_at, updated_at)
       SELECT $1::uuid,
              ST_SetSRID(ST_MakePoint($4::float8 + (random() - 0.5) * $6::float8,
                                      $5::float8 + (random() - 0.5) * $6::float8), 4326),
              $3::text || ' synthetic report no. ' || g,
              $3::text || ' Test landmark ' || g,
              category,
              ai_sev,
              CASE WHEN ai_sev = 'unassessed' THEN NULL ELSE round((0.5 + random() * 0.49)::numeric, 2) END,
              -- Yung na-review na (hindi na "submitted") lang ang may verified severity, gaya sa totoong flow.
              CASE WHEN status = 'submitted' THEN NULL ELSE verified_sev END,
              status, submitted, submitted
         FROM picked
       RETURNING report_id, submitted_at
     )
     INSERT INTO tbl_report_status_history (report_id, old_status, new_status, changed_by, changed_at)
     SELECT report_id, NULL::report_status, 'submitted'::report_status, $1::uuid, submitted_at FROM new_reports`,
    [userId, count, PERF_MARKER, CENTER_LNG, CENTER_LAT, SPREAD_DEG],
  );

  const total = await client.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM tbl_waste_reports WHERE citizen_id = $1::uuid AND starts_with(description, $2::text)`,
    [userId, PERF_MARKER],
  );
  await client.query("COMMIT");

  console.log(`Inserted ${inserted.rowCount} test reports (marker "${PERF_MARKER}", citizen ${PERF_USER_EMAIL}).`);
  console.log(`Test reports now in the database: ${total.rows[0].n}`);
  console.log("Remove them with: npm run perf:cleanup");
} catch (err) {
  await client.query("ROLLBACK").catch(() => undefined);
  console.error("Seeding failed, nothing was inserted:", (err as Error).message);
  process.exitCode = 1;
} finally {
  await client.end();
}
