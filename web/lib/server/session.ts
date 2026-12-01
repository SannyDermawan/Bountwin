import "server-only";
import { randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { chain } from "../chain";
import { now, one, run } from "./db";

export const SESSION_COOKIE = "bw_session";
const SESSION_TTL = 60 * 60 * 24 * 7;

export type SessionUser = {
  id: number;
  github_id: number;
  login: string;
  avatar_url: string | null;
  access_token: string | null;
  wallet: string | null;
};

export const randomId = (bytes = 24) => randomBytes(bytes).toString("base64url");

export async function createSession(userId: number) {
  const id = randomId(32);
  await run("INSERT INTO sessions (id, user_id, expires_at) VALUES (?,?,?)", id, userId, now() + SESSION_TTL);
  (await cookies()).set(SESSION_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const id = jar.get(SESSION_COOKIE)?.value;
  if (id) await run("DELETE FROM sessions WHERE id = ?", id);
  jar.delete(SESSION_COOKIE);
}

export async function getUser(): Promise<SessionUser | null> {
  const id = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!id) return null;
  const u = await one<SessionUser>(
    `SELECT u.id, u.github_id, u.login, u.avatar_url, u.access_token, w.address AS wallet
       FROM sessions s JOIN users u ON u.id = s.user_id
       LEFT JOIN wallet_bindings w ON w.user_id = u.id AND w.chain_id = ?
      WHERE s.id = ? AND s.expires_at > ?`,
    chain.id,
    id,
    now(),
  );
  return u ?? null;
}

export async function upsertUser(gh: { id: number; login: string; avatar_url: string }, token: string | null) {
  await run(
    `INSERT INTO users (github_id, login, avatar_url, access_token, created_at) VALUES (?,?,?,?,?)
     ON CONFLICT(github_id) DO UPDATE SET login = excluded.login, avatar_url = excluded.avatar_url,
       access_token = COALESCE(excluded.access_token, users.access_token)`,
    gh.id,
    gh.login,
    gh.avatar_url,
    token,
    now(),
  );
  return (await one<{ id: number }>("SELECT id FROM users WHERE github_id = ?", gh.id))!.id;
}

export class HttpError extends Error {
  constructor(public status: number, message: string, public field?: string) {
    super(message);
  }
}

/** CSRF guard for cookie-authenticated mutations: the request must come from our own origin. */
export async function assertSameOrigin() {
  const h = await headers();
  const origin = h.get("origin");
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!origin || !host || new URL(origin).host !== host) throw new HttpError(403, "Cross-site request blocked");
}

export async function requireUser() {
  await assertSameOrigin();
  const u = await getUser();
  if (!u) throw new HttpError(401, "Sign in with GitHub first");
  return u;
}

export function requireWallet(u: SessionUser, expected?: string) {
  if (!u.wallet) throw new HttpError(409, "Connect and verify your wallet first", "wallet");
  if (expected && u.wallet.toLowerCase() !== expected.toLowerCase())
    throw new HttpError(409, `This action needs the wallet ${expected.slice(0, 6)}…${expected.slice(-4)} that the terms name`, "wallet");
}
