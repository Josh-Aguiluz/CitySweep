// SPDX-License-Identifier: HAU
/**
 * Performance test para sa Table 3: dapat within 3 s yung sagot ng heatmap at reports list
 * kahit 1,000 records at 50 sabay-sabay na request.
 *
 * Bago patakbuhin:
 *   1. Dapat tumatakbo na yung API (npm run dev sa sariling terminal, port 4000).
 *   2. Dapat may ~1,000 reports na (npm run perf:seed) at na-run na yung db/migrations/001_perf_indexes.sql.
 *   3. I-set yung login ng isang dispatcher account (hindi naka-save sa file na ito yung password):
 *        PowerShell:  $env:PERF_EMAIL="dispatcher@citysweep.local"; $env:PERF_PASSWORD="..."
 *        Git Bash:    export PERF_EMAIL=dispatcher@citysweep.local PERF_PASSWORD=...
 *      (or PERF_TOKEN kung may JWT ka na, para hindi na mag-login)
 *
 * Usage (mula sa server/ folder):  npm run perf:test
 *
 * Optional na env: PERF_API_URL (default http://localhost:4000/api), PERF_CONNECTIONS (50),
 *                  PERF_DURATION na seconds kada endpoint (20), PERF_LIMIT_MS (3000).
 *
 * Note: sadyang walang dotenv dito. Hindi kailangan ng script na ito yung server/.env,
 * HTTP lang siya papunta sa API gaya ng totoong client.
 */
import autocannon from "autocannon";

const API_URL = (process.env.PERF_API_URL ?? "http://localhost:4000/api").replace(/\/+$/, "");
const CONNECTIONS = Number(process.env.PERF_CONNECTIONS ?? 50);
const DURATION_S = Number(process.env.PERF_DURATION ?? 20);
const LIMIT_MS = Number(process.env.PERF_LIMIT_MS ?? 3000);
const EXPECTED_RECORDS = 1000;

// Yung dalawang endpoint na hinihingi ng Table 3, plus yung mismong tawag ng Waste Reports page
// (naka-page na, 20 rows) para makita rin yung totoong gamit sa dashboard.
const TARGETS = [
  { name: "GET /reports/heatmap", path: "/reports/heatmap" },
  { name: "GET /reports (200 newest)", path: "/reports" },
  { name: "GET /reports?limit=20&offset=0", path: "/reports?limit=20&offset=0" },
];

async function getToken(): Promise<string> {
  if (process.env.PERF_TOKEN) return process.env.PERF_TOKEN;
  const identifier = process.env.PERF_EMAIL;
  const password = process.env.PERF_PASSWORD;
  if (!identifier || !password) {
    throw new Error("Set PERF_EMAIL and PERF_PASSWORD (a dispatcher account), or PERF_TOKEN.");
  }
  // Isang login lang ito kada run, kaya hindi tatama sa rate limit ng /auth/login (20 per 15 min).
  const res = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier, password }),
  });
  if (!res.ok) throw new Error(`Login failed (${res.status}). Check PERF_EMAIL / PERF_PASSWORD.`);
  const data = (await res.json()) as { token?: string };
  if (!data.token) throw new Error("Login response had no token.");
  return data.token;
}

const ms = (n: number) => `${n.toFixed(0)} ms`.padStart(9);

async function main() {
  if (![CONNECTIONS, DURATION_S, LIMIT_MS].every((n) => Number.isFinite(n) && n > 0)) {
    throw new Error("PERF_CONNECTIONS, PERF_DURATION and PERF_LIMIT_MS must be positive numbers.");
  }
  const token = await getToken();
  const headers = { Authorization: `Bearer ${token}` };

  // Ilan ba talaga yung records ngayon? Para alam natin kung valid yung test para sa Table 3.
  const stats = await fetch(`${API_URL}/stats`, { headers });
  if (!stats.ok) throw new Error(`GET /stats failed (${stats.status}). The account must be a dispatcher or admin.`);
  const totalReports = ((await stats.json()) as { total_reports?: number }).total_reports ?? 0;

  console.log(`API:          ${API_URL}`);
  console.log(`Reports now:  ${totalReports}${totalReports < EXPECTED_RECORDS ? `  (WARNING: below ${EXPECTED_RECORDS}, run npm run perf:seed first)` : ""}`);
  console.log(`Load:         ${CONNECTIONS} concurrent connections, ${DURATION_S} s per endpoint`);
  console.log(`Target:       every response within ${LIMIT_MS} ms\n`);

  let allPassed = true;
  for (const target of TARGETS) {
    // Bawat connection, tuloy-tuloy na nagre-request, kaya laging may 50 na sabay-sabay.
    const r = await autocannon({ url: `${API_URL}${target.path}`, connections: CONNECTIONS, duration: DURATION_S, headers });
    const failed = r.non2xx + r.errors; // kasama na sa errors yung timeouts
    // Mahigpit tayo: pati yung pinakamabagal na request (max) dapat pasok, at walang pumalyang request.
    const passed = failed === 0 && r.latency.max <= LIMIT_MS;
    allPassed &&= passed;

    console.log(`${target.name}`);
    console.log(`  requests: ${r.requests.total} total, ${r.requests.average.toFixed(1)} per second`);
    console.log(`  latency:  avg ${ms(r.latency.average)} | p50 ${ms(r.latency.p50)} | p97.5 ${ms(r.latency.p97_5)} | p99 ${ms(r.latency.p99)} | max ${ms(r.latency.max)}`);
    console.log(`  failed:   ${failed} (non-2xx ${r.non2xx}, errors ${r.errors}, timeouts ${r.timeouts})`);
    console.log(`  result:   ${passed ? "PASS" : "FAIL"} (limit ${LIMIT_MS} ms)\n`);
  }

  console.log(allPassed ? "OVERALL: PASS" : "OVERALL: FAIL");
  if (!allPassed) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error((err as Error).message);
  process.exitCode = 1;
});
