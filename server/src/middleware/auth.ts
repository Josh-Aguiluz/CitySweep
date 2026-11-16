// SPDX-License-Identifier: HAU
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { query } from "../db.js";
import type { AuthUser, UserRole } from "../types.js";

// Yung `iat` ng JWT ay buong seconds lang. Kulang yun para sa password change check: kapag nag-login
// at nagpalit ng password sa loob ng iisang second, hindi na malalaman kung alin ang nauna. Kaya may
// sarili tayong `iatMs` (milliseconds) sa token.
// `issuedAtMs` is optional: pinapasa lang ng change-password para saktong kapareho ng sine-save sa DB.
export function signToken(user: AuthUser, issuedAtMs: number = Date.now()): string {
  return jwt.sign({ sub: user.userId, role: user.role, iatMs: issuedAtMs }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions["expiresIn"],
  });
}

/** Kailan na-issue yung token (ms). Yung mga lumang token na walang iatMs, iat (seconds) ang gamit. */
function tokenIssuedAtMs(payload: jwt.JwtPayload): number {
  if (typeof payload.iatMs === "number") return payload.iatMs;
  return typeof payload.iat === "number" ? payload.iat * 1000 : 0; // walang iat = ituring na pinakaluma
}

/**
 * true kapag na-issue yung token BAGO yung huling password change, ibig sabihin hindi na siya dapat
 * tanggapin (security review H1). null yung passwordChangedAt kapag hindi pa napapalitan kahit kailan.
 */
export function isTokenStale(issuedAtMs: number, passwordChangedAt: Date | null | undefined): boolean {
  return !!passwordChangedAt && issuedAtMs < passwordChangedAt.getTime();
}

/** Verifies the Bearer token, re-checks the account and attaches req.user. */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  // Naka-mount sa "/api" yung dispatchRouter, kaya dumadaan muna doon yung /api/admin/* at
  // /api/notifications/* bago sa sarili nilang router. Kapag na-check na yung token sa request na
  // ito, hindi na natin uulitin yung DB lookup (dati dalawang beses siya tumatakbo).
  if (req.user) return next();
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Missing token" });
  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
  // Checked on every request so a suspended or deactivated account loses access immediately,
  // not when its token expires. The role also comes from the database, not the token, so a
  // role change applies on the next request.
  const { rows } = await query<{ account_status: string; user_role: UserRole; password_changed_at: Date | null }>(
    `SELECT account_status, user_role, password_changed_at FROM tbl_users WHERE user_id = $1`,
    [String(payload.sub)],
  );
  if (rows[0]?.account_status !== "active") return res.status(401).json({ error: "Account is not active" });
  // Kapag nagpalit ng password yung user, patay na lahat ng token na na-issue bago nun (hal. yung
  // nanakaw na token). Same query lang ito sa taas kaya walang dagdag na DB call.
  const issuedAtMs = tokenIssuedAtMs(payload);
  if (isTokenStale(issuedAtMs, rows[0].password_changed_at)) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
  req.user = { userId: String(payload.sub), role: rows[0].user_role, tokenIssuedAtMs: issuedAtMs };
  next();
}

/** Role gate — implements Table 4 (RBAC). Use after requireAuth. */
export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: "Forbidden for this role" });
    }
    next();
  };
}
