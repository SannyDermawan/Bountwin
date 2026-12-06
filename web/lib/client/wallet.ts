"use client";
import {
  BaseError,
  domainSeparator,
  parseSignature,
  ContractFunctionRevertedError,
  UserRejectedRequestError,
  createPublicClient,
  createWalletClient,
  custom,
  http,
  type Address,
  type WalletClient,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { addChainParams, chain, erc20Abi, viemChain, BUDGET_ERRORS } from "../chain";
import type { Persona } from "../types";

type Eip1193 = {
  request(args: { method: string; params?: unknown[] | object }): Promise<unknown>;
  on?(event: string, fn: (...a: unknown[]) => void): void;
  removeListener?(event: string, fn: (...a: unknown[]) => void): void;
};

export const getInjected = (): Eip1193 | null =>
  typeof window !== "undefined" ? ((window as unknown as { ethereum?: Eip1193 }).ethereum ?? null) : null;

export const publicClient = createPublicClient({ chain: viemChain, transport: http(chain.rpc) });

// Well-known Anvil test keys (accounts 1-3) for the local chain.
const ANVIL_KEYS: Record<Persona, `0x${string}`> = {
  maintainer: "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  developer: "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  reviewer: "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
  agent: "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a",
};
// Testnet rehearsal: run the same three-persona flow against Aevum with throwaway testnet keys.
// These are inlined into the browser bundle, so they are only ever set for a localhost run, never on a hosted deploy.
const REHEARSAL_KEYS = {
  maintainer: process.env.NEXT_PUBLIC_DEMO_KEY_MAINTAINER,
  developer: process.env.NEXT_PUBLIC_DEMO_KEY_DEVELOPER,
  reviewer: process.env.NEXT_PUBLIC_DEMO_KEY_REVIEWER,
  agent: process.env.NEXT_PUBLIC_DEMO_KEY_AGENT,
} as Record<Persona, `0x${string}` | undefined>;
const rehearsal = !!(REHEARSAL_KEYS.maintainer && REHEARSAL_KEYS.developer && REHEARSAL_KEYS.reviewer);
const DEMO_KEYS = (rehearsal ? REHEARSAL_KEYS : ANVIL_KEYS) as Record<Persona, `0x${string}`>;
export const demoWalletsEnabled = process.env.NEXT_PUBLIC_DEMO_WALLETS === "1" && (chain.key === "local" || rehearsal);
export const demoAddress = (r: Persona) => privateKeyToAccount(DEMO_KEYS[r]).address;

export type Wallet = { kind: "injected" | "demo"; address: Address; client: WalletClient };

export function demoWallet(role: Persona): Wallet {
  if (!demoWalletsEnabled) throw new Error("Demo wallets are only available on the local chain or a localhost testnet rehearsal");
  const account = privateKeyToAccount(DEMO_KEYS[role]);
  return { kind: "demo", address: account.address, client: createWalletClient({ account, chain: viemChain, transport: http(chain.rpc) }) };
}

export async function connectInjected(): Promise<Wallet> {
  const eth = getInjected();
  if (!eth) throw new WalletError("No browser wallet found. Install MetaMask to continue.", "missing");
  const [address] = (await eth.request({ method: "eth_requestAccounts" }).catch((e) => {
    throw friendly(e);
  })) as Address[];
  return { kind: "injected", address, client: createWalletClient({ account: address, chain: viemChain, transport: custom(eth) }) };
}

export async function currentChainId(w: Wallet): Promise<number> {
  if (w.kind === "demo") return chain.id;
  return Number(await getInjected()!.request({ method: "eth_chainId" }));
}

/** Switch to QDay Aevum, adding it first when the wallet does not know it. */
export async function ensureChain(w: Wallet) {
  if (w.kind === "demo") return;
  const eth = getInjected()!;
  if ((await currentChainId(w)) === chain.id) return;
  try {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: addChainParams.chainId }] });
  } catch (e) {
    const code = (e as { code?: number }).code ?? (e as { data?: { originalError?: { code?: number } } }).data?.originalError?.code;
    if (code === 4902 || code === -32603) {
      await eth.request({ method: "wallet_addEthereumChain", params: [addChainParams] }).catch((err) => {
        throw friendly(err);
      });
    } else throw friendly(e);
  }
}

export class WalletError extends Error {
  constructor(message: string, public code: "missing" | "rejected" | "chain" | "funds" | "revert" | "other" = "other") {
    super(message);
  }
}

const REVERTS: Record<string, string> = {
  IdAlreadyUsed: "This bounty is already funded on-chain.",
  ExpiryInPast: "The expiry has passed. Edit the draft with a later expiry.",
  NotFunder: "Only the wallet that funded this bounty can release payouts.",
  Expired: "The bounty has expired. Only a refund is possible now.",
  NotExpired: "The bounty has not expired yet.",
  ShareNotLocked: "That share was already paid or refunded. Refresh to see the latest state.",
  NothingToRefund: "Nothing is left to refund. Refresh to see the latest state.",
  TransferMismatch: "The token moved a different amount than expected.",
  DuplicateRole: "The funder, developer and reviewer must be three different wallets.",
  ZeroShare: "Both shares must be above zero.",
};

/** Turn wallet/RPC/contract errors into one plain sentence and a code the UI can act on. */
export function friendly(e: unknown): WalletError {
  if (e instanceof WalletError) return e;
  const code = (e as { code?: number })?.code;
  if (code === 4001 || (e instanceof BaseError && e.walk((x) => x instanceof UserRejectedRequestError)))
    return new WalletError("You rejected the request in your wallet. Nothing was sent.", "rejected");
  if (e instanceof BaseError) {
    const revert = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    const name = revert?.data?.errorName;
    if (name) return new WalletError(REVERTS[name] ?? BUDGET_ERRORS[name] ?? `The contract rejected the call (${name}).`, "revert");
    if (/insufficient funds/i.test(e.message)) return new WalletError(`Not enough ${chain.native.symbol} for gas. Get some from the faucet, then refresh your balance.`, "funds");
    return new WalletError(e.shortMessage || "The transaction failed.", "other");
  }
  return new WalletError(e instanceof Error ? e.message : "Wallet request failed", "other");
}

/**
 * EIP-2612 permit for the payout token, so funding is one signature plus one transaction.
 * The token's EIP-712 version is detected by matching its DOMAIN_SEPARATOR (tUSD8 uses "2").
 * Throws WalletError("permit-unsupported") when the token has no permit; callers fall back to approve.
 */
export async function signPermit(w: Wallet, spender: Address, value: bigint) {
  const token = chain.token.address;
  const read = <T>(functionName: "name" | "nonces" | "DOMAIN_SEPARATOR", args: readonly unknown[] = []) =>
    publicClient.readContract({ address: token, abi: erc20Abi, functionName, args } as never) as Promise<T>;
  let name: string, nonce: bigint, sep: string;
  try {
    [name, nonce, sep] = await Promise.all([read<string>("name"), read<bigint>("nonces", [w.address]), read<string>("DOMAIN_SEPARATOR")]);
  } catch {
    throw new WalletError("permit-unsupported", "other");
  }
  const version = ["2", "1"].find((v) => domainSeparator({ domain: { name, version: v, chainId: chain.id, verifyingContract: token } }) === sep);
  if (!version) throw new WalletError("permit-unsupported", "other");
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
  const signature = await w.client
    .signTypedData({
      account: w.client.account ?? w.address,
      domain: { name, version, chainId: chain.id, verifyingContract: token },
      types: {
        Permit: [
          { name: "owner", type: "address" },
          { name: "spender", type: "address" },
          { name: "value", type: "uint256" },
          { name: "nonce", type: "uint256" },
          { name: "deadline", type: "uint256" },
        ],
      },
      primaryType: "Permit",
      message: { owner: w.address, spender, value, nonce, deadline },
    })
    .catch((e) => {
      throw friendly(e);
    });
  const { r, s, v, yParity } = parseSignature(signature);
  return { deadline, r, s, v: Number(v ?? BigInt(yParity + 27)) };
}
