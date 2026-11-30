import { handle } from "@/lib/server/api";
import { chain } from "@/lib/chain";
import { proofConfig } from "@/lib/server/proofs";

// Public: who signs CI attestations on this server, and who relays them. Used by the create wizard and agents.
export const GET = handle(async () => ({ chainId: chain.id, escrow: chain.escrow, ...proofConfig() }));
