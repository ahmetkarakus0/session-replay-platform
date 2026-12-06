import { createHash, randomBytes } from "node:crypto";
import type { Pool } from "../db.js";
import type { Me } from "@errorreplay/shared";

export const SESSION_COOKIE = "er_session";
export const SESSION_MAX_AGE_SEC = 7 * 24 * 60 * 60; // 7 days, fixed (not sliding)

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function sessionExpiresAt(from: Date = new Date()): Date {
  return new Date(from.getTime() + SESSION_MAX_AGE_SEC * 1000);
}

export async function createSession(
  pool: Pool,
  userId: string,
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = sessionExpiresAt();
  await pool.query(
    `INSERT INTO auth_sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, $3)`,
    [tokenHash, userId, expiresAt],
  );
  return { token, expiresAt };
}

export async function deleteSession(
  pool: Pool,
  token: string,
): Promise<void> {
  const tokenHash = hashSessionToken(token);
  await pool.query(`DELETE FROM auth_sessions WHERE token_hash = $1`, [
    tokenHash,
  ]);
}

export async function findUserBySession(
  pool: Pool,
  token: string,
): Promise<Me | null> {
  const tokenHash = hashSessionToken(token);
  const { rows } = await pool.query<{
    id: string;
    email: string;
    expires_at: Date;
  }>(
    `SELECT u.id, u.email::text AS email, s.expires_at
     FROM auth_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1`,
    [tokenHash],
  );
  const row = rows[0];
  if (!row) return null;

  if (row.expires_at.getTime() <= Date.now()) {
    await pool.query(`DELETE FROM auth_sessions WHERE token_hash = $1`, [
      tokenHash,
    ]);
    return null;
  }

  return { id: row.id, email: row.email };
}
