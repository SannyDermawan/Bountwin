import "server-only";
import { BaseError, ContractFunctionRevertedError, createWalletClient, http, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { BUDGET_ERRORS, budgetAbi, chain, viemChain } from "../chain";
import { logActivity, now, one, run } from "./db";
import { publicClient } from "./indexer";

// The Bountwin keeper: one server-side key that maintainers name as a session key on their BountwinBudget.
// When a bounty that funds from the budget becomes Ready (both contributors accepted the same terms), the keeper
// calls fundBounty(owner, id, terms). The budget contract enforces the cap per period, the max per bounty, the
// session expiry, the pinned attestor and revocation; the keeper cannot release or withdraw anything.
// BUDGET_KEEPER_KEY is server-only (never NEXT_PUBLIC_*) and never logged.

const ZERO = "0x0000000000000000000000000000000000000000";
const keeperKey = (): Hex | null => {
  const v = process.env.BUDGET_KEEPER_KEY?.trim();
  return v && /^0x[0-9a-fA-F]{64}$/.test(v) ? (v as Hex) : null;
};
export const keeperAddress = (): Address | null => {
  const k = keeperKey();
  return k ? privateKeyToAccount(k).address : null;
};
export const budgetConfig = () => ({ budget: chain.budget, keeper: keeperAddress(), budgetStartBlock: chain.budgetStartBlock.toString() });

/** Turn a budget or escrow revert into a sentence a maintainer can act on. */
export function budgetErrorMessage(e: unknown): string {
  if (e instanceof BaseError) {
    const reverted = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    const name = reverted?.data?.errorName;
    if (name && BUDGET_ERRORS[name]) return BUDGET_ERRORS[name];
    if (name) return `The budget contract refused it (${name}).`;
    return e.shortMessage;
  }
  return e instanceof Error ? e.message.split("\n")[0] : "The keeper could not fund this bounty.";
}

export type BudgetFundable = {
  id: string;
  funding_id: string;
  terms_hash: string;
  developer_address: string;
  reviewer_address: string;
  attestor_address: string | null;
  total_units: string;
  reviewer_bps: number;
  expires_at: number;
  funder_address: string | null;
  budget_error: string | null;
};

const inFlight = new Set<string>();

/**
 * Fund a Ready bounty from its maintainer's budget with the keeper. The caller checks that the bounty funds from
 * the budget and that both contributors accepted the current terms. Simulates first so a refusal (cap reached,
 * session revoked or expired, balance too low) is recorded with a readable reason instead of a failed transaction.
 */
export async function fundFromBudget(b: BudgetFundable): Promise<{ hash: Hex } | { error: string } | null> {
  const k = keeperKey();
  if (!chain.budget || !chain.escrow) return { error: "No BountwinBudget is deployed on this network." };
  if (!k) return { error: "This server has no keeper key, so it cannot fund from budgets." };
  if (!b.funder_address) return { error: "The maintainer has no linked wallet to fund from." };
  if (inFlight.has(b.id)) return null;
  const pending = await one("SELECT 1 FROM txs WHERE chain_id = ? AND bounty_id = ? AND kind = 'fund' AND status IN ('pending','confirmed')", chain.id, b.id);
  if (pending) return null;
  inFlight.add(b.id);
  try {
    const keeper = privateKeyToAccount(k);
    const terms = {
      termsHash: b.terms_hash as Hex,
      developer: b.developer_address as Address,
      reviewer: b.reviewer_address as Address,
      attestor: (b.attestor_address ?? ZERO) as Address,
      total: BigInt(b.total_units),
      reviewerBps: b.reviewer_bps,
      expiresAt: BigInt(b.expires_at),
    };
    const args = [b.funder_address as Address, b.funding_id as Hex, terms] as const;
    try {
      await publicClient.simulateContract({ address: chain.budget, abi: budgetAbi, functionName: "fundBounty", args, account: keeper });
    } catch (e) {
      const msg = budgetErrorMessage(e);
      if (msg !== b.budget_error) {
        await run("UPDATE bounties SET budget_error = ?, updated_at = ? WHERE id = ?", msg, now(), b.id);
        await logActivity(b.id, `The keeper could not fund from the budget: ${msg}`, "bountwin-keeper");
      }
      return { error: msg };
    }
    const wallet = createWalletClient({ account: keeper, chain: viemChain, transport: http(chain.rpc, { timeout: 30_000 }) });
    const hash = await wallet.writeContract({
      address: chain.budget,
      abi: budgetAbi,
      functionName: "fundBounty",
      args,
      type: chain.key === "aevum" ? "legacy" : undefined,
    });
    await run(
      `INSERT INTO txs (chain_id, hash, bounty_id, kind, status, from_address, created_at, updated_at) VALUES (?,?,?,'fund','pending',?,?,?)
       ON CONFLICT(chain_id, hash) DO NOTHING`,
      chain.id, hash.toLowerCase(), b.id, keeper.address, now(), now(),
    );
    await run("UPDATE bounties SET budget_error = NULL, updated_at = ? WHERE id = ?", now(), b.id);
    await logActivity(b.id, "Funded from the maintainer's budget by the Bountwin keeper; waiting for receipt", "bountwin-keeper", hash.toLowerCase());
    return { hash };
  } catch (e) {
    const msg = budgetErrorMessage(e);
    await run("UPDATE bounties SET budget_error = ?, updated_at = ? WHERE id = ?", msg, now(), b.id);
    return { error: msg };
  } finally {
    inFlight.delete(b.id);
  }
}

/** The maintainer's budget, read from the contract (never from the database). */
export async function readBudget(owner: Address) {
  if (!chain.budget) return null;
  const keeper = keeperAddress();
  const [balance, tokenBalance] = await Promise.all([
    publicClient.readContract({ address: chain.budget, abi: budgetAbi, functionName: "balanceOf", args: [owner] }),
    publicClient.readContract({ address: chain.budget, abi: budgetAbi, functionName: "totalBalance" }),
  ]);
  const session = keeper ? await publicClient.readContract({ address: chain.budget, abi: budgetAbi, functionName: "sessionOf", args: [owner, keeper] }) : null;
  const available = keeper ? await publicClient.readContract({ address: chain.budget, abi: budgetAbi, functionName: "availableToFund", args: [owner, keeper] }) : 0n;
  return { balance, totalBalance: tokenBalance, session, available, keeper };
}
