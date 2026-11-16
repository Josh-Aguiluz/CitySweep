// SPDX-License-Identifier: HAU
/**
 * Shared ng perf-seed.ts at perf-cleanup.ts, para iisa lang yung marker na ginagamit nila.
 * Kapag pinalitan yung marker dito, hindi na mahahanap ng cleanup yung mga na-insert dati,
 * kaya huwag itong galawin habang may test data pa sa database.
 */
import "dotenv/config"; // binabasa lang yung server/.env (DATABASE_URL); patakbuhin mula sa server/ folder
import pg from "pg";

/** Nasa unahan ng description AT landmark ng bawat test report, para kita agad sa dashboard. */
export const PERF_MARKER = "[PERF-TEST]";

/**
 * Lahat ng test report naka-pangalan sa iisang fake na citizen na ito. Deactivated siya at walang
 * totoong password hash, kaya hindi siya magagamit pang-login. (.invalid = hindi totoong domain.)
 */
export const PERF_USER_EMAIL = "perf-test@citysweep.invalid";
export const PERF_USER_NAME = `${PERF_MARKER} Synthetic Citizen`;

/** Kumokonekta gamit yung DATABASE_URL, at pini-print kung saang database (walang password). */
export async function connect(): Promise<pg.Client> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("Missing DATABASE_URL. Run this from the server/ folder so server/.env is loaded.");
    process.exit(1);
  }
  try {
    const u = new URL(url);
    console.log(`Database: ${u.hostname}${u.port ? ":" + u.port : ""}${u.pathname}`);
  } catch {
    console.log("Database: (could not parse DATABASE_URL to show the host)");
  }
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  return client;
}

/** Binabasa yung --name=value sa command line, hal. --count=1000. */
export function argValue(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length);
}

export const hasFlag = (name: string) => process.argv.includes(`--${name}`);
