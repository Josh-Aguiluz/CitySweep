import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { query } from "../db.js";
import type { AuthUser, UserRole } from "../types.js";

export function signToken(user: AuthUser): string {
  return jwt.sign({ sub: user.userId, role: user.role }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions["expiresIn"],
  });
}

/** Verifies the Bearer token, re-checks the account and attaches req.user. */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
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
  const { rows } = await query<{ account_status: string; user_role: UserRole }>(
    `SELECT account_status, user_role FROM tbl_users WHERE user_id = $1`,
    [String(payload.sub)],
  );
  if (rows[0]?.account_status !== "active") return res.status(401).json({ error: "Account is not active" });
  req.user = { userId: String(payload.sub), role: rows[0].user_role };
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
