import "server-only";
import { getAddress, isAddress, verifyMessage } from "viem";
import { createSiweMessage, parseSiweMessage, validateSiweMessage } from "viem/siwe";
import { headers } from "next/headers";
import { chain } from "../chain";
import { now, one, run, tx } from "./db";
import { HttpError, randomId, type SessionUser } from "./session";

const TTL = 10 * 60;

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host")!;
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return { host, uri: `${proto}://${host}` };
}

/** Challenge bound to our domain, the selected chain, a single-use nonce and an expiry. */
export async function createChallenge(u: SessionUser, address: string) {
  if (!isAddress(address)) throw new HttpError(400, "Invalid wallet address");
  const nonce = randomId(12).replace(/[^a-zA-Z0-9]/g, "a");
  const issuedAt = new Date();
  const { host, uri } = await origin();
  await run("INSERT INTO wallet_nonces (nonce, user_id, address, chain_id, expires_at) VALUES (?,?,?,?,?)", nonce, u.id, getAddress(address), chain.id, now() + TTL);
  return createSiweMessage({
    domain: host,
    address: getAddress(address),
    statement: `Link this wallet to GitHub @${u.login} on Bountwin. This signature does not move funds.`,
    uri,
    version: "1",
    chainId: chain.id,
    nonce,
    issuedAt,
    expirationTime: new Date(issuedAt.getTime() + TTL * 1000),
  });
}

export async function verifyChallenge(u: SessionUser, message: string, signature: `0x${string}`) {
  const parsed = parseSiweMessage(message);
  const { host } = await origin();
  if (!parsed.nonce || !parsed.address) throw new HttpError(400, "Malformed sign-in message");
  const n = await one<{ user_id: number; address: string; chain_id: number; expires_at: number; used_at: number | null }>(
    "SELECT * FROM wallet_nonces WHERE nonce = ?",
    parsed.nonce,
  );
  if (!n || n.user_id !== u.id) throw new HttpError(400, "Unknown challenge. Start again.");
  if (n.used_at) throw new HttpError(400, "This challenge was already used. Start again.");
  if (n.expires_at < now()) throw new HttpError(400, "The challenge expired. Start again.");
  if (!validateSiweMessage({ message: parsed, domain: host, nonce: parsed.nonce, address: n.address as `0x${string}` }) || parsed.chainId !== chain.id)
    throw new HttpError(400, "The message does not match this site or network");
  const ok = await verifyMessage({ address: n.address as `0x${string}`, message, signature }).catch(() => false);
  if (!ok) throw new HttpError(400, "Signature does not match the wallet");

  await tx(async () => {
    const res = await run("UPDATE wallet_nonces SET used_at = ? WHERE nonce = ? AND used_at IS NULL", now(), parsed.nonce!);
    if (res.changes === 0) throw new HttpError(400, "This challenge was already used");
    const other = await one<{ user_id: number }>("SELECT user_id FROM wallet_bindings WHERE address = ? AND chain_id = ?", n.address, chain.id);
    if (other && other.user_id !== u.id) throw new HttpError(409, "This wallet is already linked to a different GitHub account");
    await run("DELETE FROM wallet_bindings WHERE user_id = ? AND chain_id = ?", u.id, chain.id);
    await run("INSERT INTO wallet_bindings (user_id, address, chain_id, created_at) VALUES (?,?,?,?)", u.id, n.address, chain.id, now());
  });
  return { address: n.address };
}
