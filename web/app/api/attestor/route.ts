import { handle } from "@/lib/server/api";
import { chain } from "@/lib/chain";
import { erc8004 } from "@/lib/erc8004";
import { budgetConfig } from "@/lib/server/budget";
import { proofConfig } from "@/lib/server/proofs";

// Public: who signs CI attestations on this server, who relays them, which keeper funds from budgets, and where
// the BountwinBudget and ERC-8004 registries are. Used by the create wizard, the Budget page and agents.
export const GET = handle(async () => ({
  chainId: chain.id,
  escrow: chain.escrow,
  ...proofConfig(),
  ...budgetConfig(),
  erc8004: { identity: erc8004.identity, reputation: erc8004.reputation },
}));
