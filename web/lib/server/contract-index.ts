import "server-only";
import { type Abi, type AbiEvent, type Address, type Log } from "viem";
import { budgetAbi, chain } from "../chain";
import { erc8004Contracts } from "../erc8004";
import { all, now, one, run, tx } from "./db";
import { publicClient } from "./indexer";

// Indexes the contracts that sit next to the escrow (BountwinBudget, the ERC-8004 registries) into
// contract_events, with the same rules as the escrow indexer: at most 1,000 blocks per eth_getLogs call
// (Aevum's limit), a checkpoint with its block hash, and a 12-block rewind when the canonical chain changed.
// The escrow indexer (indexer.ts) is unchanged.

const CHUNK = 1_000n;
const REORG_DEPTH = 12n;

type Extra = { name: string; address: Address; abi: Abi; startBlock: bigint };

export function extraContracts(): Extra[] {
  const out: Extra[] = [];
  if (chain.budget) out.push({ name: "budget", address: chain.budget, abi: budgetAbi, startBlock: chain.budgetStartBlock });
  for (const c of erc8004Contracts()) out.push(c);
  return out;
}

export type ContractEventRow = {
  contract: string;
  tx_hash: string;
  log_index: number;
  block_number: number;
  event: string;
  key1: string | null;
  key2: string | null;
  bounty_id: string | null;
  data: string;
};

type Run = Promise<{ ok: boolean; error?: string }>;
const g = globalThis as unknown as { __bwExtras?: Run; __bwExtrasNext?: Run };

/**
 * Index every configured extra contract. Safe to call repeatedly. A caller never gets a run that started
 * before it called (that run may miss the caller's own transaction): while one run is in flight, callers share
 * one follow-up run that starts when it finishes.
 */
export function indexExtras(): Run {
  const extras = extraContracts();
  if (!extras.length) return Promise.resolve({ ok: true });
  g.__bwExtrasNext ??= (g.__bwExtras ?? Promise.resolve()).then(() => {
    g.__bwExtrasNext = undefined;
    const r = run_(extras).finally(() => {
      if (g.__bwExtras === r) g.__bwExtras = undefined;
    });
    g.__bwExtras = r;
    return r;
  });
  return g.__bwExtrasNext;
}

const lower = (v: unknown) => (typeof v === "string" ? v.toLowerCase() : v === undefined || v === null ? null : String(v));

/** Which columns a decoded event fills, so pages can query by owner, key, agent or bounty. */
function keysOf(eventName: string, args: Record<string, unknown>) {
  switch (eventName) {
    case "Deposited":
    case "Withdrawn":
    case "SessionSet":
    case "SessionRevoked":
      return { key1: lower(args.owner), key2: lower(args.key ?? args.to), bountyId: null };
    case "BountyFunded":
    case "ReleasedByOwner":
    case "RefundCredited":
      return { key1: lower(args.owner), key2: lower(args.key), bountyId: lower(args.id) as string };
    case "Registered":
      return { key1: lower(args.agentId), key2: lower(args.owner), bountyId: null };
    case "URIUpdated":
      return { key1: lower(args.agentId), key2: lower(args.updatedBy), bountyId: null };
    case "NewFeedback":
    case "FeedbackRevoked": {
      // Bountwin writes tag2 = "bountwin:<chainId>:<bountyId>" so a rating links back to its bounty.
      const tag = typeof args.tag2 === "string" ? args.tag2.match(/^bountwin:\d+:(bw[a-z0-9]+)$/) : null;
      return { key1: lower(args.agentId), key2: lower(args.clientAddress), bountyId: tag?.[1] ?? null };
    }
    default:
      return { key1: null, key2: null, bountyId: null };
  }
}

async function run_(extras: Extra[]): Promise<{ ok: boolean; error?: string }> {
  const name = `extras:${extras.map((e) => e.address.toLowerCase()).sort().join(",")}`;
  const start = extras.reduce((m, e) => (e.startBlock < m ? e.startBlock : m), extras[0].startBlock);
  const byAddress = new Map(extras.map((e) => [e.address.toLowerCase(), e]));
  const events = extras.flatMap((e) => e.abi.filter((x): x is AbiEvent => x.type === "event"));
  try {
    const cp = await one<{ block_number: number; block_hash: string }>(
      "SELECT block_number, block_hash FROM sync_checkpoints WHERE chain_id = ? AND contract = ?",
      chain.id,
      name,
    );
    let from = start;
    if (cp) {
      const b = await publicClient.getBlock({ blockNumber: BigInt(cp.block_number) }).catch(() => null);
      if (b && b.hash === cp.block_hash) from = BigInt(cp.block_number) + 1n;
      else {
        const rewindTo = BigInt(cp.block_number) > REORG_DEPTH ? BigInt(cp.block_number) - REORG_DEPTH : start;
        await run(
          `DELETE FROM contract_events WHERE chain_id = ? AND block_number >= ? AND contract IN (${extras.map(() => "?").join(",")})`,
          chain.id,
          Number(rewindTo),
          ...extras.map((e) => e.address.toLowerCase()),
        );
        from = rewindTo < start ? start : rewindTo;
      }
    }
    const head = await publicClient.getBlockNumber();
    for (let s = from; s <= head; s += CHUNK) {
      const end = s + CHUNK - 1n > head ? head : s + CHUNK - 1n;
      const logs = (await publicClient.getLogs({ address: extras.map((e) => e.address), events, fromBlock: s, toBlock: end, strict: false })) as (Log & {
        eventName?: string;
        args?: Record<string, unknown>;
      })[];
      const endBlock = await publicClient.getBlock({ blockNumber: end });
      await tx(async () => {
        for (const l of logs) {
          if (!l.eventName || !byAddress.has(l.address.toLowerCase())) continue;
          const args = (l.args ?? {}) as Record<string, unknown>;
          const k = keysOf(l.eventName, args);
          await run(
            `INSERT INTO contract_events (chain_id, contract, tx_hash, log_index, block_number, block_hash, event, key1, key2, bounty_id, data)
             VALUES (?,?,?,?,?,?,?,?,?,?,?)
             ON CONFLICT(chain_id, tx_hash, log_index) DO UPDATE SET block_number = excluded.block_number, block_hash = excluded.block_hash`,
            chain.id, l.address.toLowerCase(), l.transactionHash!, l.logIndex!, Number(l.blockNumber), l.blockHash!, l.eventName,
            k.key1, k.key2, k.bountyId, JSON.stringify(args, (_, v) => (typeof v === "bigint" ? v.toString() : v)),
          );
        }
        await run(
          `INSERT INTO sync_checkpoints (chain_id, contract, block_number, block_hash, updated_at) VALUES (?,?,?,?,?)
           ON CONFLICT(chain_id, contract) DO UPDATE SET block_number = excluded.block_number, block_hash = excluded.block_hash, updated_at = excluded.updated_at`,
          chain.id, name, Number(end), endBlock.hash, now(),
        );
      });
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.split("\n")[0] : "RPC unavailable" };
  }
}

export const contractEvents = (contract: string, where: { key1?: string; key2?: string; bountyId?: string }, limit = 100) =>
  all<ContractEventRow>(
    `SELECT contract, tx_hash, log_index, block_number, event, key1, key2, bounty_id, data FROM contract_events
     WHERE chain_id = ? AND contract = ?${where.key1 ? " AND key1 = ?" : ""}${where.key2 ? " AND key2 = ?" : ""}${where.bountyId ? " AND bounty_id = ?" : ""}
     ORDER BY block_number DESC, log_index DESC LIMIT ${Math.min(Math.max(1, limit), 500)}`,
    chain.id,
    contract.toLowerCase(),
    ...[where.key1, where.key2, where.bountyId].filter((x): x is string => !!x).map((x) => x.toLowerCase()),
  );
