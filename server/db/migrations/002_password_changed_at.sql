-- SPDX-License-Identifier: HAU
-- =============================================================
-- CitySweep - migration 002: password_changed_at (security review H1)
-- Run:  psql "$DATABASE_URL" -f db/migrations/002_password_changed_at.sql
--       (or: npm run db:password-changed-at)
--
-- Hindi ginalaw yung schema.sql. Isang column lang ito sa tbl_users.
-- Naka-IF NOT EXISTS kaya safe ulitin kahit ilang beses.
--
-- IMPORTANT: i-run muna ito BAGO i-restart yung server. Binabasa na ng requireAuth yung column
-- na ito sa bawat request, kaya kapag wala pa siya, 500 lahat ng naka-login na request.
-- =============================================================

-- Kailan huling pinalitan yung password. NULL = hindi pa napapalitan kahit kailan, kaya walang
-- token na mare-reject para sa mga lumang account (walang backfill, sadya).
-- Sine-set ito ng POST /auth/change-password. Lahat ng token na mas luma dito, 401 na.
ALTER TABLE tbl_users
  ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;
