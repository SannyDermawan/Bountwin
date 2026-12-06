import { isAddress } from "viem";
import { handle } from "@/lib/server/api";
import { chain } from "@/lib/chain";
import { budgetConfig } from "@/lib/server/budget";
import { contractEvents, indexExtras } from "@/lib/server/contract-index";
import { all } from "@/lib/server/db";
import { HttpError } from "@/lib/server/session";

// Public, read-only: a budget owner's on-chain history (deposits, withdrawals, sessions, revocations, bounties
// funded, refunds credited), indexed from BountwinBudget events. Balances are read from the contract by the page.
export const GET = handle(async (req: Request) => {
  const owner = new URL(req.url).searchParams.get("owner") ?? "";
  if (!isAddress(owner)) throw new HttpError(400, "Pass ?owner=0x… (a wallet address)");
  if (!chain.budget) return { ...budgetConfig(), events: [] };
  const idx = await indexExtras();
  const rows = await contractEvents(chain.budget, { key1: owner }, 200);
  // Events about a bounty carry its escrow funding id; link them to the bounty page.
  const ids = [...new Set(rows.map((r) => r.bounty_id).filter((x): x is string => !!x))];
  const bounties = ids.length
    ? await all<{ id: string; funding_id: string; title: string }>(
        `SELECT id, funding_id, title FROM bounties WHERE chain_id = ? AND lower(funding_id) IN (${ids.map(() => "?").join(",")})`,
        chain.id,
        ...ids,
      )
    : [];
  const byFunding = new Map(bounties.map((b) => [b.funding_id.toLowerCase(), b]));
  return {
    ...budgetConfig(),
    indexed: idx.ok,
    events: rows.map((r) => {
      const b = r.bounty_id ? byFunding.get(r.bounty_id) : undefined;
      return {
        event: r.event,
        tx: r.tx_hash,
        block: r.block_number,
        data: JSON.parse(r.data) as Record<string, string | number | boolean>,
        bounty: b ? { id: b.id, title: b.title } : null,
      };
    }),
  };
});
