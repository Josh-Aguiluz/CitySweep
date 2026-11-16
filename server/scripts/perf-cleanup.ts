// SPDX-License-Identifier: HAU
/**
 * Binubura yung mga test report na ginawa ng perf-seed.ts, at YUN LANG.
 *
 * Usage (mula sa server/ folder):
 *   npm run perf:cleanup -- --dry-run       -> bilangin lang, walang buburahin
 *   npm run perf:cleanup                    -> burahin yung test reports
 *   npm run perf:cleanup -- --with-routes   -> pati yung mga route na puro test report yung stops
 *
 * Test report = citizen_id ay yung fake citizen (perf-test@citysweep.invalid) AT yung description
 * ay nagsisimula sa "[PERF-TEST]". Kailangan pareho, kaya walang totoong report na madadamay.
 *
 * Kasamang nabubura: photos at status history nila (ON DELETE CASCADE sa schema), mga notification
 * na naka-link sa kanila, at yung fake citizen kapag wala na siyang natirang report.
 * Hindi ginagalaw: audit logs (walang foreign key yun, history lang).
 *
 * Isang transaction lahat. Kapag may sumabit, walang nabura.
 */
import { connect, hasFlag, PERF_MARKER, PERF_USER_EMAIL } from "./perf-common.js";

const dryRun = hasFlag("dry-run");
const withRoutes = hasFlag("with-routes");

const client = await connect();
try {
  await client.query("BEGIN");

  const user = await client.query<{ user_id: string }>(`SELECT user_id FROM tbl_users WHERE email = $1`, [PERF_USER_EMAIL]);
  const userId = user.rows[0]?.user_id;
  if (!userId) {
    console.log("No perf-test citizen found, so there is nothing to clean up.");
    await client.query("ROLLBACK");
  } else {
    // Kunin muna yung mga id na buburahin (naka-lock para walang magbago habang naglilinis).
    // Iisang listahan lang ito na gamit ng lahat ng query sa baba, kaya sigurado tayong yun lang ang tatamaan.
    const found = await client.query<{ report_id: string }>(
      `SELECT report_id FROM tbl_waste_reports
        WHERE citizen_id = $1::uuid AND starts_with(description, $2::text) FOR UPDATE`,
      [userId, PERF_MARKER],
    );
    const ids = found.rows.map((r) => r.report_id);
    console.log(`Test reports found: ${ids.length}`);

    // --- Mga pwedeng humarang (ginamit yung test report habang nagte-test sa dashboard) ---
    // 1) Totoong report na minarkahang duplicate ng isang test report.
    const dupes = await client.query<{ report_id: string }>(
      `SELECT report_id FROM tbl_waste_reports
        WHERE duplicate_of = ANY($1::uuid[]) AND report_id <> ALL($1::uuid[])`,
      [ids],
    );
    // 2) Mga route na may stop na test report. "mixed" kapag may kasama ring totoong report.
    const routes = await client.query<{ route_id: string; mixed: boolean }>(
      `SELECT s.route_id, bool_or(s.report_id <> ALL($1::uuid[])) AS mixed
         FROM tbl_route_stops s
        WHERE s.route_id IN (SELECT route_id FROM tbl_route_stops WHERE report_id = ANY($1::uuid[]))
        GROUP BY s.route_id`,
      [ids],
    );
    const mixedRoutes = routes.rows.filter((r) => r.mixed).map((r) => r.route_id);
    const testOnlyRoutes = routes.rows.filter((r) => !r.mixed).map((r) => r.route_id);
    if (testOnlyRoutes.length) console.log(`Routes made only of test reports: ${testOnlyRoutes.length}`);

    const blockers: string[] = [];
    if (dupes.rows.length) {
      blockers.push(
        `${dupes.rows.length} real report(s) are marked as a duplicate of a test report: ${dupes.rows.map((r) => r.report_id).join(", ")}`,
      );
    }
    if (mixedRoutes.length) {
      blockers.push(`${mixedRoutes.length} route(s) mix test reports with real reports: ${mixedRoutes.join(", ")}`);
    }
    if (testOnlyRoutes.length && !withRoutes) {
      blockers.push(
        `${testOnlyRoutes.length} route(s) were created from test reports. Run again with --with-routes to delete those routes too.`,
      );
    }

    if (blockers.length) {
      // Hindi tayo nanghuhula dito: mas okay na huminto kaysa makabura ng totoong data.
      console.error("Cleanup stopped, nothing was deleted:");
      for (const b of blockers) console.error(` - ${b}`);
      await client.query("ROLLBACK");
      process.exitCode = 1;
    } else if (dryRun) {
      console.log("Dry run only, nothing was deleted.");
      await client.query("ROLLBACK");
    } else {
      // Order matters dahil sa foreign keys: notifications at routes muna bago yung reports.
      const notifs = await client.query(`DELETE FROM tbl_notifications WHERE report_id = ANY($1::uuid[])`, [ids]);
      let routesDeleted = 0;
      if (testOnlyRoutes.length) {
        await client.query(`DELETE FROM tbl_dispatch_assignments WHERE route_id = ANY($1::uuid[])`, [testOnlyRoutes]);
        // Kasamang nabubura yung stops ng route (ON DELETE CASCADE).
        routesDeleted = (await client.query(`DELETE FROM tbl_routes WHERE route_id = ANY($1::uuid[])`, [testOnlyRoutes])).rowCount ?? 0;
      }
      const reports = await client.query(`DELETE FROM tbl_waste_reports WHERE report_id = ANY($1::uuid[])`, [ids]);
      console.log(`Deleted ${reports.rowCount} test reports, ${notifs.rowCount} notifications, ${routesDeleted} test-only routes.`);

      // Yung fake citizen: burahin lang kapag wala na talagang naka-link sa kanya. Naka-savepoint
      // para kapag may humarang na foreign key, yung user lang yung maiiwan at tuloy pa rin yung cleanup.
      await client.query("SAVEPOINT drop_user");
      try {
        await client.query(`DELETE FROM tbl_notifications WHERE user_id = $1`, [userId]);
        await client.query(`DELETE FROM tbl_users WHERE user_id = $1`, [userId]);
        console.log("Deleted the perf-test citizen account.");
      } catch (err) {
        await client.query("ROLLBACK TO SAVEPOINT drop_user");
        console.log(`Kept the perf-test citizen account (still referenced: ${(err as Error).message}).`);
      }
      await client.query("COMMIT");
    }
  }
} catch (err) {
  await client.query("ROLLBACK").catch(() => undefined);
  console.error("Cleanup failed, nothing was deleted:", (err as Error).message);
  process.exitCode = 1;
} finally {
  await client.end();
}
