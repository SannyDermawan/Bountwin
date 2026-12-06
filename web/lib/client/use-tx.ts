"use client";
import { useState } from "react";
import type { Hash } from "viem";
import type { TxKind } from "../chain";
import { api } from "./api";
import { friendly, publicClient } from "./wallet";

export type TxState =
  | { phase: "idle" }
  | { phase: "wallet"; label: string }
  | { phase: "pending"; label: string; hash: Hash }
  | { phase: "confirmed"; label: string; hash: Hash }
  | { phase: "failed"; label: string; hash?: Hash; error: string };

/**
 * Wallet send -> record as Pending with its hash -> wait for the receipt -> server re-reads the chain.
 * "Paid" is only ever shown from the server's view after the receipt, never optimistically.
 */
export function useTx(bountyId: string, refresh: () => Promise<unknown>) {
  const [state, setState] = useState<TxState>({ phase: "idle" });

  async function run(label: string, kind: TxKind, send: () => Promise<Hash>): Promise<boolean> {
    setState({ phase: "wallet", label });
    let hash: Hash | undefined;
    try {
      hash = await send();
      await api(`/api/bounties/${bountyId}/tx`, { body: { kind, hash } }).catch(() => {});
      setState({ phase: "pending", label, hash });
      const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 180_000 });
      await refresh();
      if (receipt.status !== "success") {
        setState({ phase: "failed", label, hash, error: "The transaction reverted on-chain. The latest state was reloaded; you can retry." });
        return false;
      }
      setState({ phase: "confirmed", label, hash });
      return true;
    } catch (e) {
      await refresh().catch(() => {});
      setState({ phase: "failed", label, hash, error: friendly(e).message });
      return false;
    }
  }
  return { state, run, reset: () => setState({ phase: "idle" }) };
}

/** Same flow for transactions that do not belong to a bounty (the Budget page): send, wait for the receipt, re-read. */
export function useWalletTx(refresh: () => Promise<unknown>) {
  const [state, setState] = useState<TxState>({ phase: "idle" });

  async function run(label: string, send: () => Promise<Hash>): Promise<boolean> {
    setState({ phase: "wallet", label });
    let hash: Hash | undefined;
    try {
      hash = await send();
      setState({ phase: "pending", label, hash });
      const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 180_000 });
      await refresh();
      if (receipt.status !== "success") {
        setState({ phase: "failed", label, hash, error: "The transaction reverted on-chain. The latest state was reloaded; you can retry." });
        return false;
      }
      setState({ phase: "confirmed", label, hash });
      return true;
    } catch (e) {
      await refresh().catch(() => {});
      setState({ phase: "failed", label, hash, error: friendly(e).message });
      return false;
    }
  }
  return { state, run, reset: () => setState({ phase: "idle" }) };
}
