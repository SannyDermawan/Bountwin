import "server-only";
import type { Address } from "viem";
import { chain } from "../chain";
import { erc8004, FEEDBACK_TAG, identityAbi, parseRegistrationUri, reputationAbi } from "../erc8004";
import { one } from "./db";
import { publicClient } from "./indexer";

// ERC-8004 reads for reviewer agents. Ownership and ratings come from the registries on-chain; the indexed
// events (contract_events) only add the registration transaction and per-bounty links for display.

const MAX_READS = 200; // bound the work per page view

/** Owner of an agent in the Identity Registry, or null when it does not exist (or no registry is configured). */
export async function agentOwner(agentId: string): Promise<Address | null> {
  if (!erc8004.identity) return null;
  try {
    return await publicClient.readContract({ address: erc8004.identity, abi: identityAbi, functionName: "ownerOf", args: [BigInt(agentId)] });
  } catch {
    return null;
  }
}

export type AgentReputation = { count: number; average: number | null; raters: number };

/** Non-revoked Bountwin ratings (tag1 = bountwin-review) of an agent, read from the Reputation Registry. */
export async function agentReputation(agentId: string): Promise<AgentReputation> {
  if (!erc8004.reputation) return { count: 0, average: null, raters: 0 };
  const id = BigInt(agentId);
  const clients = await publicClient.readContract({ address: erc8004.reputation, abi: reputationAbi, functionName: "getClients", args: [id] });
  let reads = 0;
  let count = 0;
  let sum = 0;
  const raters = new Set<string>();
  for (const c of clients) {
    const last = Number(await publicClient.readContract({ address: erc8004.reputation, abi: reputationAbi, functionName: "getLastIndex", args: [id, c] }));
    for (let i = 1; i <= last && reads < MAX_READS; i++, reads++) {
      const [value, decimals, tag1, , revoked] = await publicClient.readContract({
        address: erc8004.reputation, abi: reputationAbi, functionName: "readFeedback", args: [id, c, BigInt(i)],
      });
      if (revoked || tag1 !== FEEDBACK_TAG) continue;
      count++;
      sum += Number(value) / 10 ** decimals;
      raters.add(c.toLowerCase());
    }
  }
  return { count, average: count ? Math.round((sum / count) * 10) / 10 : null, raters: raters.size };
}

export type AgentIdentity = {
  agentId: string;
  registry: string;
  owner: string | null;
  name: string | null;
  registrationTx: string | null;
  reputation: AgentReputation;
};

/** Everything the bounty page shows about a reviewer agent. Failures degrade to nulls, never break the page. */
export async function agentIdentity(agentId: string): Promise<AgentIdentity | null> {
  if (!erc8004.identity) return null;
  const id = BigInt(agentId);
  const [owner, uri, reputation, reg] = await Promise.all([
    agentOwner(agentId),
    publicClient.readContract({ address: erc8004.identity, abi: identityAbi, functionName: "tokenURI", args: [id] }).catch(() => ""),
    agentReputation(agentId).catch(() => ({ count: 0, average: null, raters: 0 })),
    one<{ tx_hash: string }>(
      "SELECT tx_hash FROM contract_events WHERE chain_id = ? AND contract = ? AND event = 'Registered' AND key1 = ?",
      chain.id, erc8004.identity.toLowerCase(), agentId,
    ),
  ]);
  return {
    agentId,
    registry: erc8004.identity,
    owner,
    name: parseRegistrationUri(uri)?.name ?? null,
    registrationTx: reg?.tx_hash ?? null,
    reputation,
  };
}

/** Whether `client` already rated this bounty's agent (NewFeedback tagged with this bounty). */
export async function ratedForBounty(bountyId: string, client: string | null) {
  if (!erc8004.reputation || !client) return null;
  const row = await one<{ tx_hash: string; data: string }>(
    "SELECT tx_hash, data FROM contract_events WHERE chain_id = ? AND contract = ? AND event = 'NewFeedback' AND bounty_id = ? AND key2 = ?",
    chain.id, erc8004.reputation.toLowerCase(), bountyId, client.toLowerCase(),
  );
  if (!row) return null;
  const d = JSON.parse(row.data) as { value?: string; valueDecimals?: number };
  return { tx: row.tx_hash, value: d.value !== undefined ? Number(d.value) / 10 ** (d.valueDecimals ?? 0) : null };
}
