"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Address } from "viem";
import { chain, erc20Abi } from "@/lib/chain";
import { api } from "@/lib/client/api";
import { connectInjected, currentChainId, demoWallet, demoWalletsEnabled, ensureChain, friendly, getInjected, publicClient, type Wallet } from "@/lib/client/wallet";
import type { Role, Persona } from "@/lib/types";

type Me = { mode: "live" | "fixture"; user: { githubId: number; login: string; avatarUrl: string | null; wallet: string | null } | null };
type Balances = { native: bigint; token: bigint; at: number } | null;

export type WalletIssue =
  | { kind: "signin" }
  | { kind: "install" }
  | { kind: "connect" }
  | { kind: "chain" }
  | { kind: "bind" }
  | { kind: "mismatch"; expected: string }
  | null;

type Ctx = {
  me: Me | null;
  wallet: Wallet | null;
  chainId: number | null;
  balances: Balances;
  busy: string | null;
  error: string | null;
  setError: (e: string | null) => void;
  refreshMe: () => Promise<void>;
  connect: () => Promise<Wallet | null>;
  switchChain: () => Promise<void>;
  bindWallet: (w?: Wallet) => Promise<void>;
  signInDemo: (role: Persona) => Promise<void>;
  signOut: () => Promise<void>;
  refreshBalances: () => Promise<void>;
  issueFor: (expected?: string | null) => WalletIssue;
};

const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => useContext(AppCtx)!;

const PERSONA_KEY = "bw_demo_persona";

export function Providers({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [balances, setBalances] = useState<Balances>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshMe = useCallback(async () => {
    setMe(await api<Me>("/api/me").catch(() => ({ mode: "live" as const, user: null })));
  }, []);

  const refreshBalances = useCallback(async () => {
    if (!wallet) return setBalances(null);
    try {
      const [native, token] = await Promise.all([
        publicClient.getBalance({ address: wallet.address }),
        publicClient.readContract({ address: chain.token.address, abi: erc20Abi, functionName: "balanceOf", args: [wallet.address] }),
      ]);
      setBalances({ native, token, at: Date.now() });
    } catch {
      setBalances(null);
    }
  }, [wallet]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  // Restore the demo wallet for the persona that is signed in (local chain only).
  useEffect(() => {
    if (!demoWalletsEnabled || wallet) return;
    try {
      const role = localStorage.getItem(PERSONA_KEY) as Role | null;
      if (role && me?.user) {
        setWallet(demoWallet(role));
        setChainId(chain.id);
      }
    } catch {}
  }, [me, wallet]);

  // Reconnect silently to an already-authorised injected wallet and follow its changes.
  useEffect(() => {
    const eth = getInjected();
    if (!eth || demoWalletsEnabled) return;
    eth.request({ method: "eth_accounts" }).then(async (accs) => {
      if ((accs as string[])?.length) {
        const w = await connectInjected().catch(() => null);
        if (w) {
          setWallet(w);
          setChainId(await currentChainId(w));
        }
      }
    }).catch(() => {});
    const onAccounts = async (accs: unknown) => {
      if (!(accs as string[]).length) return setWallet(null);
      const w = await connectInjected().catch(() => null);
      setWallet(w);
    };
    const onChain = (id: unknown) => setChainId(Number(id));
    eth.on?.("accountsChanged", onAccounts);
    eth.on?.("chainChanged", onChain);
    return () => {
      eth.removeListener?.("accountsChanged", onAccounts);
      eth.removeListener?.("chainChanged", onChain);
    };
  }, []);

  useEffect(() => {
    refreshBalances();
  }, [refreshBalances, chainId]);

  const connect = useCallback(async () => {
    setError(null);
    setBusy("connect");
    try {
      const w = await connectInjected();
      setWallet(w);
      setChainId(await currentChainId(w));
      return w;
    } catch (e) {
      setError(friendly(e).message);
      return null;
    } finally {
      setBusy(null);
    }
  }, []);

  const switchChain = useCallback(async () => {
    if (!wallet) return;
    setError(null);
    setBusy("chain");
    try {
      await ensureChain(wallet);
      setChainId(await currentChainId(wallet));
    } catch (e) {
      setError(friendly(e).message);
    } finally {
      setBusy(null);
    }
  }, [wallet]);

  const bindWallet = useCallback(
    async (w = wallet ?? undefined) => {
      if (!w) return;
      setError(null);
      setBusy("bind");
      try {
        const { message } = await api<{ message: string }>("/api/wallet/challenge", { body: { address: w.address } });
        const signature = await w.client.signMessage({ account: w.client.account ?? (w.address as Address), message }).catch((e) => {
          throw friendly(e);
        });
        await api("/api/wallet/verify", { body: { message, signature } });
        await refreshMe();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not verify the wallet");
      } finally {
        setBusy(null);
      }
    },
    [wallet, refreshMe],
  );

  const signInDemo = useCallback(
    async (role: Persona) => {
      setBusy("signin");
      setError(null);
      try {
        await api("/api/auth/demo", { body: { as: role } });
        try {
          localStorage.setItem(PERSONA_KEY, role);
        } catch {}
        await refreshMe();
        if (demoWalletsEnabled) {
          const w = demoWallet(role);
          setWallet(w);
          setChainId(chain.id);
          await bindWallet(w);
        } else setWallet(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Sign-in failed");
      } finally {
        setBusy(null);
      }
    },
    [refreshMe, bindWallet],
  );

  const signOut = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST", body: {} }).catch(() => {});
    try {
      localStorage.removeItem(PERSONA_KEY);
    } catch {}
    if (demoWalletsEnabled) setWallet(null);
    await refreshMe();
  }, [refreshMe]);

  const issueFor = useCallback(
    (expected?: string | null): WalletIssue => {
      if (!me?.user) return { kind: "signin" };
      if (!wallet) return getInjected() || demoWalletsEnabled ? { kind: "connect" } : { kind: "install" };
      if (chainId !== chain.id) return { kind: "chain" };
      if (!me.user.wallet || me.user.wallet.toLowerCase() !== wallet.address.toLowerCase()) return { kind: "bind" };
      if (expected && expected.toLowerCase() !== wallet.address.toLowerCase()) return { kind: "mismatch", expected };
      return null;
    },
    [me, wallet, chainId],
  );

  const value = useMemo(
    () => ({ me, wallet, chainId, balances, busy, error, setError, refreshMe, connect, switchChain, bindWallet, signInDemo, signOut, refreshBalances, issueFor }),
    [me, wallet, chainId, balances, busy, error, refreshMe, connect, switchChain, bindWallet, signInDemo, signOut, refreshBalances, issueFor],
  );
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
