// SPDX-License-Identifier: HAU
/**
 * Binubura yung DALAWANG report na naiwan ng API test, at yun lang. Naka-hardcode yung dalawang
 * report id sa baba, walang ibang paraan para magdagdag ng target (walang argument para sa id).
 *
 * Usage (mula sa server/ folder):
 *   npm run cleanup:apitest            -> DRY RUN (default): ipi-print lang kung ano ang buburahin
 *   npm run cleanup:apitest -- --yes   -> saka pa lang talaga magbubura
 *
 * Buburahin: yung dalawang report, photo rows at status history nila (ON DELETE CASCADE),
 * notifications na tungkol sa kanila, at yung photo files nila sa Supabase bucket.
 * Hindi ginagalaw: users, routes, at audit logs (history lang yun, walang foreign key sa report).
 *
 * Ayaw tumuloy (walang buburahin) kapag: may route stop na gumagamit sa report, o may IBANG report
 * na naka-duplicate sa kanya. Mas okay na huminto kaysa masira yung route o totoong report.
 *
 * Database: isang transaction, kapag may sumabit walang nabura. Storage: binubura lang pagkatapos
 * ng COMMIT, at yung files lang na nasa sariling folder ng report ({citizen_id}/{client_uuid}/).
 */
import { connect, hasFlag } from "./perf-common.js";

/** Yung dalawang target lang. Huwag palitan ng query o pattern, para sigurado kung ano ang mabubura. */
const TARGET_REPORT_IDS = [
  "1cfb95cd-d15d-4c4f-ba89-a8c25224631a",
  "0aa6e82c-7eb2-4818-aa80-a4bc1f3518db",
] as const;

// Kailangan --yes para magbura. Kahit anong iba (pati walang flag) = dry run.
const reallyDelete = hasFlag("yes");

const SUPABASE_URL = (process.env.SUPABASE_URL ?? "").replace(/\/+$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BUCKET = process.env.SUPABASE_BUCKET || "report-photos";
const storageReady = !!SUPABASE_URL && !!SERVICE_KEY;
const STORAGE_TIMEOUT_MS = 15_000;

function storageHeaders(): Record<string, string> {
  return { Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY, "Content-Type": "application/json" };
}

/** Mga file sa loob ng isang folder (hindi recursive: flat lang yung {citizen}/{clientUuid}/ folder). */
async function listFolder(folder: string): Promise<string[]> {
  const files: string[] = [];
  for (let offset = 0; ; offset += 100) {
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/list/${encodeURIComponent(BUCKET)}`, {
      method: "POST",
      headers: storageHeaders(),
      body: JSON.stringify({ prefix: folder, limit: 100, offset }),
      signal: AbortSignal.timeout(STORAGE_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`storage_list_failed_${res.status}`);
    const rows = (await res.json()) as { name?: string; id?: string | null }[];
    for (const row of rows) if (row.name && row.id) files.push(`${folder}/${row.name}`); // may id = totoong file
    if (rows.length < 100) break;
  }
  return files;
}

async function removeFiles(paths: string[]): Promise<void> {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(BUCKET)}`, {
    method: "DELETE",
    headers: storageHeaders(),
    body: JSON.stringify({ prefixes: paths }),
    signal: AbortSignal.timeout(STORAGE_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`storage_delete_failed_${res.status}`);
}

console.log(reallyDelete ? "MODE: DELETE (--yes was given)" : "MODE: DRY RUN (nothing will be deleted; add --yes to delete)");
console.log(`Targets: ${TARGET_REPORT_IDS.join(", ")}`);

const ids = [...TARGET_REPORT_IDS];
const client = await connect();
try {
  await client.query("BEGIN");

  // 1) Yung mga report mismo (naka-lock habang tumatakbo ito).
  const reports = await client.query<{ report_id: string; citizen_id: string; client_uuid: string | null; status: string; landmark: string | null }>(
    `SELECT report_id, citizen_id, client_uuid, status, landmark
       FROM tbl_waste_reports WHERE report_id = ANY($1::uuid[]) ORDER BY report_id FOR UPDATE`,
    [ids],
  );
  for (const id of ids) {
    const r = reports.rows.find((row) => row.report_id === id);
    console.log(r ? ` - report ${id}: status ${r.status}, landmark ${r.landmark ?? "(none)"}` : ` - report ${id}: NOT FOUND (already deleted?)`);
  }
  const foundIds = reports.rows.map((r) => r.report_id);

  if (!foundIds.length) {
    console.log("Nothing to clean up.");
    await client.query("ROLLBACK");
  } else {
    const blockers: string[] = [];

    // 2) May route ba na gumagamit sa kanila? Hindi tayo nagbubura ng stop o route dito.
    const stops = await client.query<{ report_id: string; route_id: string }>(
      `SELECT report_id, route_id FROM tbl_route_stops WHERE report_id = ANY($1::uuid[])`,
      [foundIds],
    );
    for (const s of stops.rows) blockers.push(`report ${s.report_id} is a stop on route ${s.route_id}; remove that stop or route first`);

    // 3) May ibang report ba na naka-duplicate sa kanila?
    const dupes = await client.query<{ report_id: string; duplicate_of: string }>(
      `SELECT report_id, duplicate_of FROM tbl_waste_reports
        WHERE duplicate_of = ANY($1::uuid[]) AND report_id <> ALL($1::uuid[])`,
      [foundIds],
    );
    for (const d of dupes.rows) blockers.push(`report ${d.report_id} is marked as a duplicate of ${d.duplicate_of}`);

    // 4) Bilang ng dependent rows.
    const count = async (sql: string) => Number((await client.query<{ n: string }>(sql, [foundIds])).rows[0].n);
    const historyRows = await count(`SELECT count(*) AS n FROM tbl_report_status_history WHERE report_id = ANY($1::uuid[])`);
    const notifRows = await count(`SELECT count(*) AS n FROM tbl_notifications WHERE report_id = ANY($1::uuid[])`);
    const auditRows = await count(
      `SELECT count(*) AS n FROM tbl_audit_logs WHERE entity_type = 'waste_report' AND entity_id::text = ANY($1::text[])`,
    );

    // 5) Photos. Hard guard: yung file lang na nasa {citizen_id}/{client_uuid}/ ng mismong report.
    const photoRows = await client.query<{ report_id: string; photo_url: string }>(
      `SELECT report_id, photo_url FROM tbl_report_photos WHERE report_id = ANY($1::uuid[])`,
      [foundIds],
    );
    const folders = reports.rows.filter((r) => r.client_uuid).map((r) => `${r.citizen_id}/${r.client_uuid}`.toLowerCase());
    const inOwnFolder = (path: string) => folders.some((f) => path.toLowerCase().startsWith(`${f}/`));
    const files = new Set<string>();
    let skippedPhotos = 0;
    for (const p of photoRows.rows) {
      if (inOwnFolder(p.photo_url)) files.add(p.photo_url);
      else skippedPhotos++; // lumang full URL o ibang folder: hindi ginagalaw
    }
    let storageNote = "";
    if (storageReady) {
      try {
        for (const folder of folders) for (const f of await listFolder(folder)) files.add(f);
      } catch (err) {
        blockers.push(`could not list the storage bucket (${(err as Error).message}), refusing to leave orphan files silently`);
      }
    } else {
      storageNote = "SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set, storage files will NOT be touched.";
    }
    const filesToDelete = [...files].filter(inOwnFolder);

    console.log(
      `${reallyDelete ? "Will delete" : "WOULD delete"}: ${foundIds.length} report(s), ${photoRows.rows.length} photo row(s), ` +
        `${historyRows} status history row(s), ${notifRows} notification(s), ${filesToDelete.length} storage file(s).`,
    );
    for (const f of filesToDelete) console.log(`   storage file: ${f}`);
    if (skippedPhotos) console.log(`Photo rows outside the report's own folder (storage files left alone): ${skippedPhotos}`);
    if (auditRows) console.log(`Audit log rows that mention these reports (kept as history): ${auditRows}`);
    if (storageNote) console.log(storageNote);

    if (blockers.length) {
      console.error("Cleanup stopped, nothing was deleted:");
      for (const b of blockers) console.error(` - ${b}`);
      await client.query("ROLLBACK");
      process.exitCode = 1;
    } else if (!reallyDelete) {
      console.log("Dry run only, nothing was deleted. Run again with --yes to delete.");
      await client.query("ROLLBACK");
    } else {
      // Notifications muna (walang cascade yung foreign key nila), tapos yung reports.
      await client.query(`DELETE FROM tbl_notifications WHERE report_id = ANY($1::uuid[])`, [foundIds]);
      const del = await client.query(`DELETE FROM tbl_waste_reports WHERE report_id = ANY($1::uuid[])`, [foundIds]); // photos + history: cascade
      // Dalawa lang dapat ang pinakamarami. Kapag lumampas, may mali, kaya i-rollback.
      if ((del.rowCount ?? 0) > TARGET_REPORT_IDS.length) throw new Error("deleted_more_rows_than_targets");
      await client.query("COMMIT");
      console.log(`Database cleanup done: ${del.rowCount} report(s) removed with their dependent rows.`);

      if (filesToDelete.length) {
        try {
          await removeFiles(filesToDelete);
          console.log(`Deleted ${filesToDelete.length} storage file(s).`);
        } catch (err) {
          // Wala na yung report rows kaya hindi na malalaman ng script yung folder sa susunod na run.
          console.error(`Database is clean but storage deletion failed: ${(err as Error).message}.`);
          console.error("Delete the storage files listed above by hand in the Supabase dashboard.");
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
