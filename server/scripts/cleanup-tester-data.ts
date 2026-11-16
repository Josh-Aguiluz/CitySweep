// SPDX-License-Identifier: HAU
/**
 * Binubura yung data na ginawa ng security tester, at YUN LANG.
 *
 * Usage (mula sa server/ folder):
 *   npm run cleanup:tester -- --dry-run   -> bilangin lang, walang buburahin
 *   npm run cleanup:tester                -> burahin
 *
 * Tester user = email na nagtatapos sa "@example.test" AT may "mwiuedh2" sa loob. Kailangan pareho.
 *
 * Nabubura: yung mga user na yun, mga report nila (kasama photos at status history, ON DELETE CASCADE),
 * mga notification (sa kanila o tungkol sa mga report nila), mga route na puro tester report lang yung
 * stops (pati assignments), at yung mga file nila sa Supabase report-photos bucket.
 * Hindi ginagalaw: audit logs ng ibang user (history lang yun). Audit logs ng tester mismo, binubura
 * kasi hawak sila ng foreign key.
 *
 * Ayaw tumuloy (walang buburahin) kapag: may tester account na kapareho ng demo account, may totoong
 * report na naka-duplicate sa tester report, may route na halo tester at totoong report, o may
 * totoong report/route na hawak ng tester user. Mas okay na huminto kaysa makabura ng totoong data.
 *
 * Database: isang transaction, kapag may sumabit walang nabura. Storage: binubura lang pagkatapos
 * ng COMMIT, at yung path na nasa {tester-user-id}/ folder lang.
 */
import { connect, hasFlag } from "./perf-common.js";

const dryRun = hasFlag("dry-run");

const EMAIL_SUFFIX = "@example.test";
const EMAIL_NEEDLE = "mwiuedh2";
/** Mga demo account sa db/seed.sql. Hindi sila dapat matamaan kahit ano pa ang mangyari. */
const DEMO_EMAILS = ["princess@gmail.com", "dispatcher@citysweep.local", "driver@citysweep.local", "admin@citysweep.local"];

const SUPABASE_URL = (process.env.SUPABASE_URL ?? "").replace(/\/+$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BUCKET = process.env.SUPABASE_BUCKET || "report-photos";
const storageReady = !!SUPABASE_URL && !!SERVICE_KEY;
const STORAGE_TIMEOUT_MS = 15_000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function storageHeaders(): Record<string, string> {
  return { Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY, "Content-Type": "application/json" };
}

/** Lahat ng file sa ilalim ng isang prefix (recursive). Yung walang id ay folder, papasukin natin. */
async function listFiles(prefix: string): Promise<string[]> {
  const files: string[] = [];
  const pending = [prefix];
  while (pending.length) {
    const folder = pending.pop() as string;
    for (let offset = 0; ; offset += 100) {
      const res = await fetch(`${SUPABASE_URL}/storage/v1/object/list/${encodeURIComponent(BUCKET)}`, {
        method: "POST",
        headers: storageHeaders(),
        body: JSON.stringify({ prefix: folder, limit: 100, offset }),
        signal: AbortSignal.timeout(STORAGE_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`storage_list_failed_${res.status}`);
      const rows = (await res.json()) as { name?: string; id?: string | null }[];
      for (const row of rows) {
        if (!row.name) continue;
        if (row.id) files.push(`${folder}/${row.name}`);
        else pending.push(`${folder}/${row.name}`);
      }
      if (rows.length < 100) break;
    }
  }
  return files;
}

async function removeFiles(paths: string[]): Promise<void> {
  for (let i = 0; i < paths.length; i += 50) {
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(BUCKET)}`, {
      method: "DELETE",
      headers: storageHeaders(),
      body: JSON.stringify({ prefixes: paths.slice(i, i + 50) }),
      signal: AbortSignal.timeout(STORAGE_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`storage_delete_failed_${res.status}`);
  }
}

const client = await connect();
let filesToDelete: string[] = [];
try {
  await client.query("BEGIN");

  // 1) Mga tester user. right()/position() (hindi LIKE) para walang wildcard na pwedeng pumasok.
  const users = await client.query<{ user_id: string; email: string }>(
    `SELECT user_id, email FROM tbl_users
      WHERE right(lower(email), length($1::text)) = $1::text AND position($2::text IN lower(email)) > 0
      FOR UPDATE`,
    [EMAIL_SUFFIX, EMAIL_NEEDLE],
  );
  const userIds = users.rows.map((r) => r.user_id);
  console.log(`Tester users found: ${userIds.length}`);
  if (!userIds.length) {
    console.log("Nothing to clean up.");
    await client.query("ROLLBACK");
  } else {
    const blockers: string[] = [];

    const demoHit = users.rows.filter((u) => DEMO_EMAILS.includes(u.email.toLowerCase()));
    if (demoHit.length) blockers.push(`tester filter matches demo account(s): ${demoHit.map((u) => u.email).join(", ")}`);

    // 2) Mga report ng tester (naka-lock).
    const found = await client.query<{ report_id: string }>(
      `SELECT report_id FROM tbl_waste_reports WHERE citizen_id = ANY($1::uuid[]) FOR UPDATE`,
      [userIds],
    );
    const ids = found.rows.map((r) => r.report_id);
    console.log(`Tester reports found: ${ids.length}`);

    // Totoong report na naka-duplicate sa tester report.
    const dupes = await client.query<{ report_id: string }>(
      `SELECT report_id FROM tbl_waste_reports WHERE duplicate_of = ANY($1::uuid[]) AND report_id <> ALL($1::uuid[])`,
      [ids],
    );
    if (dupes.rows.length) {
      blockers.push(`${dupes.rows.length} real report(s) are duplicates of tester reports: ${dupes.rows.map((r) => r.report_id).join(", ")}`);
    }

    // 3) Mga route: may stop na tester report, o ginawa ng tester dispatcher. "mixed" = may totoong report.
    const routes = await client.query<{ route_id: string; mixed: boolean }>(
      `SELECT r.route_id,
              COALESCE(bool_or(s.report_id <> ALL($1::uuid[])), false) AS mixed
         FROM tbl_routes r
         LEFT JOIN tbl_route_stops s ON s.route_id = r.route_id
        WHERE r.dispatcher_id = ANY($2::uuid[])
           OR r.route_id IN (SELECT route_id FROM tbl_route_stops WHERE report_id = ANY($1::uuid[]))
        GROUP BY r.route_id`,
      [ids, userIds],
    );
    const mixed = routes.rows.filter((r) => r.mixed).map((r) => r.route_id);
    const routeIds = routes.rows.filter((r) => !r.mixed).map((r) => r.route_id);
    if (mixed.length) blockers.push(`${mixed.length} route(s) mix tester and real reports: ${mixed.join(", ")}`);
    console.log(`Routes made only of tester reports: ${routeIds.length}`);

    // Tester driver na naka-assign sa route na hindi buburahin.
    const badAssign = await client.query<{ route_id: string }>(
      `SELECT route_id FROM tbl_dispatch_assignments WHERE driver_id = ANY($1::uuid[]) AND route_id <> ALL($2::uuid[])`,
      [userIds, routeIds],
    );
    if (badAssign.rows.length) {
      blockers.push(`tester driver is assigned to ${badAssign.rows.length} route(s) that would be kept: ${badAssign.rows.map((r) => r.route_id).join(", ")}`);
    }

    // Tester na nagbago ng status ng totoong report.
    const badHistory = await client.query<{ n: string }>(
      `SELECT count(*) AS n FROM tbl_report_status_history WHERE changed_by = ANY($1::uuid[]) AND report_id <> ALL($2::uuid[])`,
      [userIds, ids],
    );
    if (Number(badHistory.rows[0].n) > 0) {
      blockers.push(`tester users changed the status of real reports (${badHistory.rows[0].n} history row(s))`);
    }

    // 4) Photos: DB paths + anumang file sa {tester-id}/ folder. Hard guard: tester folder lang.
    const photoRows = await client.query<{ photo_url: string }>(
      `SELECT photo_url FROM tbl_report_photos WHERE report_id = ANY($1::uuid[])`,
      [ids],
    );
    const folders = new Set(userIds.map((u) => u.toLowerCase()));
    const paths = new Set<string>();
    let skippedPhotos = 0;
    for (const { photo_url } of photoRows.rows) {
      const first = photo_url.split("/")[0];
      if (UUID_RE.test(first) && folders.has(first)) paths.add(photo_url);
      else skippedPhotos++; // lumang full URL o hindi tester folder: hindi ginagalaw
    }
    if (skippedPhotos) console.log(`Photo rows not in a tester folder (storage files left alone): ${skippedPhotos}`);
    let storageNote = "";
    if (storageReady) {
      try {
        for (const folder of folders) for (const f of await listFiles(folder)) paths.add(f);
      } catch (err) {
        blockers.push(`could not list the storage bucket (${(err as Error).message}), refusing to leave orphan files silently`);
      }
    } else {
      storageNote = "SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set, storage files will NOT be touched.";
    }
    filesToDelete = [...paths].filter((p) => folders.has(p.split("/")[0]));

    // 5) Mga bilang.
    const [notifs, audits] = await Promise.all([
      client.query<{ n: string }>(
        `SELECT count(*) AS n FROM tbl_notifications WHERE user_id = ANY($1::uuid[]) OR report_id = ANY($2::uuid[])`,
        [userIds, ids],
      ),
      client.query<{ n: string }>(`SELECT count(*) AS n FROM tbl_audit_logs WHERE user_id = ANY($1::uuid[])`, [userIds]),
    ]);
    const hist = await client.query<{ n: string }>(`SELECT count(*) AS n FROM tbl_report_status_history WHERE report_id = ANY($1::uuid[])`, [ids]);
    console.log(
      `Will delete: ${userIds.length} users, ${ids.length} reports, ${photoRows.rows.length} photo rows, ` +
        `${hist.rows[0].n} status history rows, ${notifs.rows[0].n} notifications, ${routeIds.length} routes, ` +
        `${audits.rows[0].n} tester audit log rows, ${filesToDelete.length} storage files.`,
    );
    if (storageNote) console.log(storageNote);

    if (blockers.length) {
      console.error("Cleanup stopped, nothing was deleted:");
      for (const b of blockers) console.error(` - ${b}`);
      await client.query("ROLLBACK");
      process.exitCode = 1;
    } else if (dryRun) {
      console.log("Dry run only, nothing was deleted.");
      await client.query("ROLLBACK");
    } else {
      // Order matters dahil sa foreign keys.
      await client.query(`DELETE FROM tbl_notifications WHERE user_id = ANY($1::uuid[]) OR report_id = ANY($2::uuid[])`, [userIds, ids]);
      await client.query(`DELETE FROM tbl_dispatch_assignments WHERE route_id = ANY($1::uuid[])`, [routeIds]);
      await client.query(`DELETE FROM tbl_routes WHERE route_id = ANY($1::uuid[])`, [routeIds]); // stops: cascade
      await client.query(`DELETE FROM tbl_waste_reports WHERE report_id = ANY($1::uuid[])`, [ids]); // photos + history: cascade
      await client.query(`DELETE FROM tbl_audit_logs WHERE user_id = ANY($1::uuid[])`, [userIds]);
      const del = await client.query(`DELETE FROM tbl_users WHERE user_id = ANY($1::uuid[])`, [userIds]);
      await client.query("COMMIT");
      console.log(`Database cleanup done: ${del.rowCount} tester users removed with their data.`);

      if (filesToDelete.length) {
        try {
          await removeFiles(filesToDelete);
          console.log(`Deleted ${filesToDelete.length} storage file(s).`);
        } catch (err) {
          console.error(`Database is clean but storage deletion failed: ${(err as Error).message}. Run again to retry the files.`);
          process.exitCode = 1;
        }
      }
    }
  }
} catch (err) {
  await client.query("ROLLBACK").catch(() => undefined);
  console.error("Cleanup failed, nothing was deleted:", (err as Error).message);
  process.exitCode = 1;
} finally {
  await client.end();
}
