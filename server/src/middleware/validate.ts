// SPDX-License-Identifier: HAU
import type { NextFunction, Request, Response } from "express";
import { z } from "zod";

// Dito na lahat ng maliliit na input check na gamit ng mga route, para hindi paulit-ulit yung regex
// sa bawat file. Goal: kapag sira yung input, 400 agad dito, hindi na aabot sa Postgres (na 500 ang
// labas kasi nag-e-error yung query mismo).

const uuidSchema = z.string().uuid();

/** Yung UUID kapag valid, null kapag hindi. Para sa :id params bago ipasa sa query. */
export function parseUuid(value: unknown): string | null {
  const parsed = uuidSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** true kapag string talaga at may laman. Yung number / array / object / null, false lahat. */
export function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/**
 * Number na galing sa query string (hal. ?eps=50). null kapag hindi number (NaN, Infinity, paulit-ulit
 * na param na naging array) o lampas sa min/max.
 */
export function numberInRange(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

/**
 * YYYY-MM-DD lang, at dapat totoong date (hal. bawal yung 2026-02-31) para hindi mag-error sa Postgres.
 * Bawal din yung year 0000: valid siya sa JavaScript pero "out of range" sa Postgres (walang year zero).
 */
export const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && !s.startsWith("0000");
}, "Invalid date");

/** May "\0" ba kahit saan sa value (kasama yung nasa loob ng array / object). */
function hasNullByte(root: unknown): boolean {
  // Loop na may sariling stack (hindi recursion) para hindi mag-stack overflow sa sobrang lalim na JSON.
  const stack: unknown[] = [root];
  while (stack.length) {
    const value = stack.pop();
    if (typeof value === "string") {
      if (value.includes("\0")) return true;
    } else if (value && typeof value === "object") {
      for (const inner of Object.values(value)) stack.push(inner);
    }
  }
  return false;
}

/**
 * Hindi tumatanggap ang Postgres ng "\0" sa text ("invalid byte sequence"), kaya dati 500 ang labas
 * kapag may ganun sa kahit anong string field (fullName, landmark, ?q=, etc.). Wala namang totoong
 * input na may "\0", kaya 400 na agad dito para sa body at query ng lahat ng route.
 * Same shape sa 400 ng central error handler (hal. sirang JSON).
 */
export function rejectNullBytes(req: Request, res: Response, next: NextFunction) {
  if (hasNullByte(req.body) || hasNullByte(req.query)) return res.status(400).json({ error: "Bad request" });
  next();
}
