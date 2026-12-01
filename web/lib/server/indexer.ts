import "server-only";
import { createPublicClient, http, type Hex, type Log } from "viem";
import { chain, escrowAbi, viemChain, shareName } from "../chain";
import { all, now, one, run, tx } from "./db";

export const publicClient = createPublicClient({ chain: viemChain, transport: http(chain.rpc, { timeout: 15_000, retryCount: 2 }) });

// Aevum RPC rejects eth_getLogs when toBlock - fromBlock > 1000, so read at most 1,000 blocks per call.
const CHUNK = 1_000n;
const REORG_DEPTH = 12n;
const g = globalThis as unknown as { __bwSync?: Promise<IndexResult> };

export type IndexResult = { ok: true; head: number } | { ok: false; error: string };

/**
 * Index escrow events from the deployment block. Upserts by (chain, tx, logIndex),
 * keeps a checkpoint with its block hash and rewinds when the canonical chain changed.
 * Safe to call repeatedly; concurrent callers share one run.
 */
export function indexEscrow(): Promise<IndexResult> {
  if (!chain.escrow) return Promise.resolve({ ok: false, error: "Escrow not deployed yet" });
  g.__bwSync ??= runIndex().finally(() => (g.__bwSync = undefined));
  return g.__bwSync;
}

async function runIndex(): Promise<IndexResult> {
  const escrow = chain.escrow!.toLowerCase();
  try {
    const cp = await one<{ block_number: number; block_hash: string }>(
      "SELECT block_number, block_hash FROM sync_checkpoints WHERE chain_id = ? AND contract = ?",
      chain.id,
      escrow,
    );
    let from = chain.startBlock;
    if (cp) {
      const b = await publicClient.getBlock({ blockNumber: BigInt(cp.block_number) }).catch(() => null);
      if (b && b.hash === cp.block_hash) from = BigInt(cp.block_number) + 1n;
      else {
        // Canonical block changed (reorg or chain reset): drop recent events and re-read them.
        const rewindTo = BigInt(cp.block_number) > REORG_DEPTH ? BigInt(cp.block_number) - REORG_DEPTH : chain.startBlock;
        await run("DELETE FROM chain_events WHERE chain_id = ? AND block_number >= ?", chain.id, Number(rewindTo));
        from = rewindTo < chain.startBlock ? chain.startBlock : rewindTo;
      }
    }
    const head = await publicClient.getBlockNumber();
    for (let start = from; start <= head; start += CHUNK) {
      const end = start + CHUNK - 1n > head ? head : start + CHUNK - 1n;
      const logs = await publicClient.getContractEvents({ address: chain.escrow!, abi: escrowAbi, fromBlock: start, toBlock: end });
      const endBlock = await publicClient.getBlock({ blockNumber: end });
      await tx(async () => {
        for (const l of logs) await saveLog(l as Log & { eventName: string; args: Record<string, unknown> });
        await run(
          `INSERT INTO sync_checkpoints (chain_id, contract, block_number, block_hash, updated_at) VALUES (?,?,?,?,?)
           ON CONFLICT(chain_id, contract) DO UPDATE SET block_number = excluded.block_number, block_hash = excluded.block_hash, updated_at = excluded.updated_at`,
          chain.id,
          escrow,
          Number(end),
          endBlock.hash,
          now(),
        );
      });
    }
    return { ok: true, head: Number(head) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.split("\n")[0] : "RPC unavailable" };
  }
}

async function saveLog(l: Log & { eventName: string; args: Record<string, unknown> }) {
  await run(
    `INSERT INTO chain_events (chain_id, tx_hash, log_index, block_number, block_hash, event, funding_id, data)
     VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(chain_id, tx_hash, log_index) DO UPDATE SET block_number = excluded.block_number, block_hash = excluded.block_hash`,
    chain.id,
    l.transactionHash!,
    l.logIndex!,
    Number(l.blockNumber),
    l.blockHash!,
    l.eventName,
    (l.args.id as string).toLowerCase(),
    JSON.stringify(l.args, (_, v) => (typeof v === "bigint" ? v.toString() : v)),
  );
}

export type ChainEventRow = { tx_hash: string; event: string; block_number: number; data: string };
export const eventsFor = (fundingId: string) =>
  all<ChainEventRow>(
    "SELECT tx_hash, event, block_number, data FROM chain_events WHERE chain_id = ? AND funding_id = ? ORDER BY block_number, log_index",
    chain.id,
    fundingId.toLowerCase(),
  );

export type OnchainBounty = {
  funder: string;
  developer: string;
  reviewer: string;
  expiresAt: number;
  reviewerBps: number;
  developerShare: ReturnType<typeof shareName>;
  reviewerShare: ReturnType<typeof shareName>;
  developerAmount: bigint;
  reviewerAmount: bigint;
  termsHash: Hex;
  attestor: string | null;
};

/** Read the contract directly: the escrow, not the database, decides balances. */
export async function readOnchain(fundingId: Hex): Promise<OnchainBounty | null> {
  if (!chain.escrow) return null;
  const b = await publicClient.readContract({ address: chain.escrow, abi: escrowAbi, functionName: "getBounty", args: [fundingId] });
  if (b.funder === "0x0000000000000000000000000000000000000000") return null;
  return {
    funder: b.funder,
    developer: b.developer,
    reviewer: b.reviewer,
    expiresAt: Number(b.expiresAt),
    reviewerBps: b.reviewerBps,
    developerShare: shareName(b.developerShare),
    reviewerShare: shareName(b.reviewerShare),
    developerAmount: b.developerAmount,
    reviewerAmount: b.reviewerAmount,
    termsHash: b.termsHash,
    attestor: b.attestor === "0x0000000000000000000000000000000000000000" ? null : b.attestor,
  };
}

/** Latest block time: expiry is decided by block.timestamp, exactly like the contract. Falls back to wall clock. */
export async function chainNow(): Promise<number> {
  try {
    return Number((await publicClient.getBlock()).timestamp);
  } catch {
    return Math.floor(Date.now() / 1000);
  }
}

/** Confirm or fail pending transactions from their receipts. */
export async function reconcileTxs(bountyId: string) {
  const pending = await all<{ hash: string; created_at: number }>(
    "SELECT hash, created_at FROM txs WHERE chain_id = ? AND bounty_id = ? AND status = 'pending'",
    chain.id,
    bountyId,
  );
  for (const p of pending) {
    const receipt = await publicClient.getTransactionReceipt({ hash: p.hash as Hex }).catch(() => null);
    if (!receipt) {
      if (now() - p.created_at > 60 * 30)
        await run("UPDATE txs SET status = 'failed', error = ?, updated_at = ? WHERE chain_id = ? AND hash = ?", "Not found on chain after 30 minutes. It may have been dropped; try again.", now(), chain.id, p.hash);
      continue;
    }
    const ok = receipt.status === "success";
    await run(
      "UPDATE txs SET status = ?, error = ?, updated_at = ? WHERE chain_id = ? AND hash = ?",
      ok ? "confirmed" : "failed",
      ok ? null : "Reverted on-chain. Refresh to read the latest state, then retry.",
      now(),
      chain.id,
      p.hash,
    );
  }
}
