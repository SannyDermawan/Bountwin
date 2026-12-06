"use client";
import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ArrowDownToLine, ArrowUpFromLine, ArrowUpRight, Ban, Check, Clock3, KeyRound, PiggyBank, RefreshCw, ShieldCheck, Undo2 } from "lucide-react";
import type { Address, Hash } from "viem";
import { budgetAbi, chain, erc20Abi, explorerAddress, explorerTx, shortHex } from "@/lib/chain";
import { api } from "@/lib/client/api";
import { useWalletTx } from "@/lib/client/use-tx";
import { publicClient, signPermit } from "@/lib/client/wallet";
import { AmountError, formatAmount, parseAmount } from "@/lib/money";
import { WalletGate } from "./app-shell";
import { TxBanner } from "./bounty-detail";
import { useApp } from "./providers";
import { Amount, Callout, Field, Pill, cx } from "./ui";

// The maintainer's BountwinBudget: a deposit, and a scoped permission for the Bountwin keeper to fund bounties
// from it. Every number on this page is read from the contract; the history comes from its events.

type Config = { budget: Address | null; keeper: Address | null; attestor: Address | null };
type Session = { capPerPeriod: bigint; maxPerBounty: bigint; spentInPeriod: bigint; periodSeconds: bigint; periodStart: bigint; expiresAt: bigint; maxBountyDuration: bigint; attestor: Address; revoked: boolean };
type BudgetEvent = { event: string; tx: string; block: number; data: Record<string, string | number | boolean>; bounty: { id: string; title: string } | null };
type State = { balance: bigint; wallet: bigint; session: Session | null; available: bigint; events: BudgetEvent[] };

const DAY = 86_400;
const days = (s: bigint | number) => Math.round(Number(s) / DAY);
const day = (ts: number) => new Date(ts * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function BudgetPage() {
  const { me, wallet, issueFor, refreshBalances } = useApp();
  const owner = (me?.user?.wallet ?? null) as Address | null;
  const [cfg, setCfg] = useState<Config | null>(null);
  const [st, setSt] = useState<State | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nowTs, setNowTs] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    api<Config>("/api/attestor").then(setCfg).catch(() => setCfg({ budget: null, keeper: null, attestor: null }));
  }, []);

  const load = useCallback(async () => {
    if (!cfg?.budget || !owner) return;
    setLoadError(null);
    try {
      const b = cfg.budget;
      const [balance, walletBal, session, available, hist] = await Promise.all([
        publicClient.readContract({ address: b, abi: budgetAbi, functionName: "balanceOf", args: [owner] }),
        publicClient.readContract({ address: chain.token.address, abi: erc20Abi, functionName: "balanceOf", args: [owner] }),
        cfg.keeper ? publicClient.readContract({ address: b, abi: budgetAbi, functionName: "sessionOf", args: [owner, cfg.keeper] }) : null,
        cfg.keeper ? publicClient.readContract({ address: b, abi: budgetAbi, functionName: "availableToFund", args: [owner, cfg.keeper] }) : 0n,
        api<{ events: BudgetEvent[] }>(`/api/budget?owner=${owner}`).catch(() => ({ events: [] as BudgetEvent[] })),
      ]);
      setSt({ balance, wallet: walletBal, session: session && session.expiresAt > 0n ? (session as Session) : null, available, events: hist.events });
      setNowTs(Math.floor(Date.now() / 1000));
    } catch (e) {
      setLoadError(e instanceof Error ? e.message.split("\n")[0] : "Could not read the budget contract");
    }
  }, [cfg, owner]);

  useEffect(() => {
    void load();
  }, [load]);

  const tx = useWalletTx(async () => {
    await load();
    await refreshBalances();
  });
  const busy = tx.state.phase === "wallet" || tx.state.phase === "pending";
  const issue = issueFor(owner);

  if (cfg && !cfg.budget)
    return (
      <Shell>
        <Callout tone="neutral" title="No BountwinBudget on this network yet">Bounties are funded from your wallet until a budget contract is deployed here.</Callout>
      </Shell>
    );

  const s = st?.session ?? null;
  const status: { label: string; tone: "mint" | "red" | "amber" | "neutral" } = !s
    ? { label: "Not set", tone: "neutral" }
    : s.revoked
      ? { label: "Revoked", tone: "red" }
      : nowTs >= Number(s.expiresAt)
        ? { label: "Expired", tone: "amber" }
        : { label: "Active", tone: "mint" };
  const periodOver = s ? nowTs >= Number(s.periodStart + s.periodSeconds) : false;
  const spent = s && !periodOver ? s.spentInPeriod : 0n;

  return (
    <Shell>
      {!owner ? (
        <Callout tone="blue" title="Sign in and link a wallet to see your budget">Your budget belongs to the wallet linked to your GitHub account.</Callout>
      ) : (
        <>
          <TxBanner state={tx.state} onClose={tx.reset} />
          {loadError && (
            <Callout tone="red" title="Could not read the budget" action={<button className="btn btn-secondary btn-sm" onClick={() => void load()}><RefreshCw size={13} aria-hidden /> Retry</button>}>
              {loadError}
            </Callout>
          )}

          {/* ---------- balance */}
          <section aria-label="Budget balance" className="card overflow-hidden">
            <div className="grid gap-8 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-10">
              <div className="min-w-0">
                <p className="text-sm text-muted">In your budget</p>
                <p className="mt-1 flex flex-wrap items-baseline gap-x-2.5">
                  <span className="num text-[2.75rem] font-semibold leading-none tracking-[-0.045em] text-text sm:text-[3.75rem]">{st ? formatAmount(st.balance) : "…"}</span>
                  <span className="text-lg font-medium text-faint sm:text-xl">tUSD8</span>
                </p>
                <p className="mt-3 max-w-[36rem] text-[0.9375rem] leading-relaxed text-muted">
                  Money here is yours until the keeper locks it into a bounty. Unpaid shares of expired bounties come back here. You can withdraw any time.
                </p>
                <p className="mt-4 text-[0.8125rem] text-faint">
                  Wallet {owner && <span className="font-mono">{shortHex(owner)}</span>} holds {st ? <Amount units={st.wallet} /> : "…"}
                  {cfg?.budget && explorerAddress(cfg.budget) && (
                    <>
                      {" "}· contract{" "}
                      <a href={explorerAddress(cfg.budget)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 hover:text-text">
                        {shortHex(cfg.budget)} <ArrowUpRight size={11} aria-hidden />
                      </a>
                    </>
                  )}
                </p>
              </div>
              <WalletGate issue={issue}>
                <MoveMoney
                  busy={busy}
                  max={st?.balance ?? 0n}
                  onDeposit={async (amount) => {
                    if (!wallet || !cfg?.budget) return;
                    const budget = cfg.budget;
                    const account = wallet.client.account ?? wallet.address;
                    let permit: Awaited<ReturnType<typeof signPermit>> | null = null;
                    try {
                      permit = await signPermit(wallet, budget, amount);
                    } catch (e) {
                      if (!(e instanceof Error && e.message === "permit-unsupported")) throw e;
                    }
                    if (permit) {
                      const p = permit;
                      await tx.run("Deposit", () =>
                        wallet.client.writeContract({ address: budget, abi: budgetAbi, functionName: "depositWithPermit", args: [amount, p.deadline, p.v, p.r, p.s], account, chain: wallet.client.chain }) as Promise<Hash>,
                      );
                    } else {
                      const ok = await tx.run("Allowance", () =>
                        wallet.client.writeContract({ address: chain.token.address, abi: erc20Abi, functionName: "approve", args: [budget, amount], account, chain: wallet.client.chain }) as Promise<Hash>,
                      );
                      if (ok) await tx.run("Deposit", () => wallet.client.writeContract({ address: budget, abi: budgetAbi, functionName: "deposit", args: [amount], account, chain: wallet.client.chain }) as Promise<Hash>);
                    }
                  }}
                  onWithdraw={async (amount) => {
                    if (!wallet || !cfg?.budget || !owner) return;
                    await tx.run("Withdrawal", () =>
                      wallet.client.writeContract({ address: cfg.budget!, abi: budgetAbi, functionName: "withdraw", args: [amount, owner], account: wallet.client.account ?? wallet.address, chain: wallet.client.chain }) as Promise<Hash>,
                    );
                  }}
                />
              </WalletGate>
            </div>
          </section>

          {/* ---------- keeper permission */}
          <section aria-label="Keeper permission" className="card p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold tracking-[-0.01em] text-text">
                  <KeyRound size={16} aria-hidden className="text-faint" /> What the Bountwin keeper may do
                </h2>
                <p className="mt-1 max-w-[40rem] text-[0.8125rem] leading-relaxed text-faint">
                  The keeper funds your bounties when both contributors accept, so you do not sign each one. It can only fund Bountwin bounties paid on CI proof,
                  never withdraw, never release, never pay itself or you, and only within these limits.
                </p>
              </div>
              <Pill tone={status.tone} icon={status.tone === "mint" ? <ShieldCheck size={12} aria-hidden /> : status.tone === "red" ? <Ban size={12} aria-hidden /> : <Clock3 size={12} aria-hidden />}>
                {status.label}
              </Pill>
            </div>

            {s && (
              <div className="mt-5 grid gap-5">
                <div>
                  <div className="flex items-baseline justify-between gap-3 text-[0.8125rem]">
                    <span className="text-muted">Spent this period</span>
                    <span className="num text-text">
                      {formatAmount(spent)} <span className="text-faint">of {formatAmount(s.capPerPeriod)} tUSD8</span>
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.06]" role="progressbar" aria-valuemin={0} aria-valuemax={Number(s.capPerPeriod)} aria-valuenow={Number(spent)} aria-label="Spent this period">
                    <span className="block h-full rounded-full bg-mint transition-[width] duration-500" style={{ width: `${Math.min(100, Number((spent * 100n) / (s.capPerPeriod || 1n)))}%` }} />
                  </div>
                  <p className="mt-1.5 text-xs text-faint">
                    {status.tone === "mint" ? <>The keeper can fund up to <Amount units={st?.available ?? 0n} /> right now.</> : "The keeper cannot fund anything with this permission."}
                    {!periodOver && <> The period resets {day(Number(s.periodStart + s.periodSeconds))}.</>}
                  </p>
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
                  <Fact k="Per bounty, at most" v={<Amount units={s.maxPerBounty} />} />
                  <Fact k="Period" v={`${days(s.periodSeconds)} days`} />
                  <Fact k={status.label === "Expired" ? "Expired on" : "Valid until"} v={day(Number(s.expiresAt))} />
                  <Fact k="Longest bounty" v={`${days(s.maxBountyDuration)} days`} />
                </dl>
                <p className="text-xs text-faint">
                  Keeper <span className="font-mono">{shortHex(cfg?.keeper ?? "")}</span> · attestor pinned to <span className="font-mono">{shortHex(s.attestor)}</span>
                  {cfg?.attestor && s.attestor.toLowerCase() === cfg.attestor.toLowerCase() && " (Bountwin's)"}
                </p>
                {status.tone === "mint" && (
                  <WalletGate issue={issue}>
                    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-red/[0.05] p-4 ring-1 ring-inset ring-red/20">
                      <p className="min-w-0 flex-1 text-[0.8125rem] text-muted">
                        <span className="text-text">Suspect the keeper key leaked?</span> Revoke now. It takes effect in the next block; bounties already funded are unaffected.
                      </p>
                      <button
                        className="btn btn-sm bg-red/15 text-red ring-1 ring-inset ring-red/30 hover:bg-red/25"
                        disabled={busy}
                        onClick={() =>
                          void tx.run("Revoke", () =>
                            wallet!.client.writeContract({ address: cfg!.budget!, abi: budgetAbi, functionName: "revokeSession", args: [cfg!.keeper!], account: wallet!.client.account ?? wallet!.address, chain: wallet!.client.chain }) as Promise<Hash>,
                          )
                        }
                      >
                        <Ban size={14} aria-hidden /> Revoke keeper
                      </button>
                    </div>
                  </WalletGate>
                )}
              </div>
            )}

            <div className="mt-6 border-t border-line pt-5">
              {cfg?.keeper && cfg.attestor ? (
                <WalletGate issue={issue}>
                  <SessionForm
                    hasSession={!!s && status.tone === "mint"}
                    busy={busy}
                    onSave={(v) =>
                      tx.run(s && status.tone === "mint" ? "Permission update" : "Permission", () =>
                        wallet!.client.writeContract({
                          address: cfg.budget!, abi: budgetAbi, functionName: "setSession",
                          args: [cfg.keeper!, v.cap, v.maxPer, BigInt(v.periodDays * DAY), BigInt(Math.floor(Date.now() / 1000) + v.validDays * DAY), BigInt(v.maxDurationDays * DAY), cfg.attestor!],
                          account: wallet!.client.account ?? wallet!.address, chain: wallet!.client.chain,
                        }) as Promise<Hash>,
                      )
                    }
                  />
                </WalletGate>
              ) : (
                <p className="text-[0.8125rem] text-faint">This server has no keeper key, so budgets cannot be used for automatic funding here.</p>
              )}
            </div>
          </section>

          {/* ---------- history */}
          <section aria-label="Budget history" className="card p-5 sm:p-6">
            <h2 className="text-base font-semibold tracking-[-0.01em] text-text">History</h2>
            <p className="mt-1 text-[0.8125rem] text-faint">Every change to your budget, from the contract&apos;s events on {chain.label}.</p>
            {st?.events.length ? (
              <ul className="mt-5 grid gap-3.5 text-[0.8125rem]">
                {st.events.map((e) => <HistoryRow key={`${e.tx}-${e.event}`} e={e} />)}
              </ul>
            ) : (
              <p className="mt-5 text-[0.8125rem] text-faint">Nothing yet. Deposit to start.</p>
            )}
          </section>
        </>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header>
        <h1 className="flex items-center gap-2.5 text-2xl font-semibold leading-tight tracking-[-0.02em] sm:text-[2rem]">
          <PiggyBank size={26} aria-hidden className="text-faint" /> Budget
        </h1>
        <p className="mt-2 max-w-[44rem] text-[0.9375rem] leading-relaxed text-muted">
          Deposit once, then let the Bountwin keeper fund your bounties within the limits you set here. You can revoke it in one transaction.{" "}
          <Link href="/app/bounties/new" className="text-text underline underline-offset-2">Create a bounty</Link> and choose &ldquo;From my budget&rdquo;.
        </p>
      </header>
      {children}
    </div>
  );
}

function Fact({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-faint">{k}</dt>
      <dd className="mt-1 truncate text-[0.9375rem] text-text">{v}</dd>
    </div>
  );
}

function MoveMoney({ busy, max, onDeposit, onWithdraw }: { busy: boolean; max: bigint; onDeposit: (a: bigint) => Promise<void>; onWithdraw: (a: bigint) => Promise<void> }) {
  const [mode, setMode] = useState<"deposit" | "withdraw">("deposit");
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setError(null);
    let amount: bigint;
    try {
      amount = parseAmount(value);
    } catch (e) {
      setError(e instanceof AmountError ? e.message : "Enter an amount");
      return;
    }
    if (mode === "withdraw" && amount > max) {
      setError(`Your budget holds ${formatAmount(max)} tUSD8`);
      return;
    }
    await (mode === "deposit" ? onDeposit(amount) : onWithdraw(amount));
    setValue("");
  };
  return (
    <form className="grid h-fit content-start gap-3 rounded-xl bg-white/[0.03] p-4 ring-1 ring-inset ring-line" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-black/20 p-1" role="tablist" aria-label="Move money">
        {(["deposit", "withdraw"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => { setMode(m); setError(null); }}
            className={cx("inline-flex h-8 items-center justify-center gap-1.5 rounded-md text-[0.8125rem] capitalize transition-colors", mode === m ? "bg-white/[0.09] text-text" : "text-muted hover:text-text")}
          >
            {m === "deposit" ? <ArrowDownToLine size={13} aria-hidden /> : <ArrowUpFromLine size={13} aria-hidden />} {m}
          </button>
        ))}
      </div>
      <Field id="budget-amount" label={mode === "deposit" ? "Amount to deposit (tUSD8)" : "Amount to withdraw (tUSD8)"} error={error}>
        <input id="budget-amount" className="field num" inputMode="decimal" placeholder="10" value={value} onChange={(e) => { setValue(e.target.value); setError(null); }} />
      </Field>
      {mode === "withdraw" && max > 0n && (
        <button type="button" className="w-fit text-xs text-muted underline underline-offset-2 hover:text-text" onClick={() => setValue(formatAmount(max, { grouping: false }))}>
          Withdraw everything ({formatAmount(max)})
        </button>
      )}
      <button className="btn btn-primary" disabled={busy || !value}>
        {mode === "deposit" ? "Deposit" : "Withdraw"}
      </button>
      <p className="text-xs text-faint">{mode === "deposit" ? "One signature and one transaction." : "Goes back to your wallet."}</p>
    </form>
  );
}

type SessionValues = { cap: bigint; maxPer: bigint; periodDays: number; validDays: number; maxDurationDays: number };

function SessionForm({ hasSession, busy, onSave }: { hasSession: boolean; busy: boolean; onSave: (v: SessionValues) => Promise<boolean> }) {
  const [f, setF] = useState({ cap: "20", maxPer: "5", periodDays: "30", validDays: "30", maxDurationDays: "30" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(!hasSession);
  useEffect(() => setOpen(!hasSession), [hasSession]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setF((x) => ({ ...x, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: "" }));
  };
  const submit = async () => {
    const e: Record<string, string> = {};
    let cap = 0n, maxPer = 0n;
    try { cap = parseAmount(f.cap); } catch (x) { e.cap = (x as Error).message; }
    try { maxPer = parseAmount(f.maxPer); } catch (x) { e.maxPer = (x as Error).message; }
    if (!e.cap && !e.maxPer && maxPer > cap) e.maxPer = "Cannot be more than the cap per period";
    for (const k of ["periodDays", "validDays", "maxDurationDays"] as const) if (!/^\d{1,4}$/.test(f[k]) || Number(f[k]) < 1) e[k] = "Whole days, at least 1";
    setErrors(e);
    if (Object.values(e).some(Boolean)) return;
    const ok = await onSave({ cap, maxPer, periodDays: Number(f.periodDays), validDays: Number(f.validDays), maxDurationDays: Number(f.maxDurationDays) });
    if (ok) setOpen(false);
  };
  if (!open)
    return (
      <button className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>
        <KeyRound size={13} aria-hidden /> Change the limits
      </button>
    );
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <p className="text-sm font-medium text-text">{hasSession ? "New limits (replace the current permission)" : "Allow the keeper to fund your bounties"}</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Field id="cap" label="Cap per period (tUSD8)" error={errors.cap}><input id="cap" className="field num" inputMode="decimal" value={f.cap} onChange={set("cap")} /></Field>
        <Field id="maxPer" label="Max per bounty (tUSD8)" error={errors.maxPer}><input id="maxPer" className="field num" inputMode="decimal" value={f.maxPer} onChange={set("maxPer")} /></Field>
        <Field id="periodDays" label="Period (days)" error={errors.periodDays}><input id="periodDays" className="field num" inputMode="numeric" value={f.periodDays} onChange={set("periodDays")} /></Field>
        <Field id="validDays" label="Valid for (days)" error={errors.validDays}><input id="validDays" className="field num" inputMode="numeric" value={f.validDays} onChange={set("validDays")} /></Field>
        <Field id="maxDurationDays" label="Longest bounty (days)" error={errors.maxDurationDays}><input id="maxDurationDays" className="field num" inputMode="numeric" value={f.maxDurationDays} onChange={set("maxDurationDays")} /></Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-primary" disabled={busy}>
          <Check size={15} aria-hidden /> {hasSession ? "Save new limits" : "Allow keeper"}
        </button>
        {hasSession && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Cancel</button>}
        <p className="text-xs text-faint">Saving resets what was spent this period. The attestor is pinned to Bountwin&apos;s.</p>
      </div>
    </form>
  );
}

const amt = (v: unknown) => (typeof v === "string" || typeof v === "number" ? formatAmount(BigInt(v)) : "");

function HistoryRow({ e }: { e: BudgetEvent }) {
  const d = e.data;
  const what: Record<string, { icon: ReactNode; text: ReactNode; tone: string }> = {
    Deposited: { icon: <ArrowDownToLine size={13} />, text: <>Deposited <span className="num text-text">{amt(d.amount)}</span> tUSD8</>, tone: "bg-mint/10 text-mint" },
    Withdrawn: { icon: <ArrowUpFromLine size={13} />, text: <>Withdrew <span className="num text-text">{amt(d.amount)}</span> tUSD8</>, tone: "bg-white/[0.06] text-muted" },
    SessionSet: {
      icon: <KeyRound size={13} />,
      text: <>Keeper allowed up to <span className="num text-text">{amt(d.capPerPeriod)}</span> per {days(Number(d.periodSeconds))} days, <span className="num text-text">{amt(d.maxPerBounty)}</span> per bounty, until {day(Number(d.expiresAt))}</>,
      tone: "bg-blue/10 text-blue",
    },
    SessionRevoked: { icon: <Ban size={13} />, text: <>Keeper permission revoked</>, tone: "bg-red/10 text-red" },
    BountyFunded: {
      icon: <PiggyBank size={13} />,
      text: <>Keeper funded {e.bounty ? <Link href={`/app/bounties/${e.bounty.id}`} className="text-text underline underline-offset-2">{e.bounty.title}</Link> : "a bounty"} with <span className="num text-text">{amt(d.total)}</span> tUSD8</>,
      tone: "bg-amber/10 text-amber",
    },
    ReleasedByOwner: { icon: <Check size={13} />, text: <>You released a share of {e.bounty ? <Link href={`/app/bounties/${e.bounty.id}`} className="text-text underline underline-offset-2">{e.bounty.title}</Link> : "a bounty"}</>, tone: "bg-mint/10 text-mint" },
    RefundCredited: { icon: <Undo2 size={13} />, text: <>Unpaid shares returned: <span className="num text-text">{amt(d.amount)}</span> tUSD8</>, tone: "bg-mint/10 text-mint" },
  };
  const w = what[e.event] ?? { icon: <Clock3 size={13} />, text: e.event, tone: "bg-white/[0.06] text-muted" };
  const href = explorerTx(e.tx);
  return (
    <li className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-3">
      <span aria-hidden className={cx("grid size-7 place-items-center rounded-full", w.tone)}>{w.icon}</span>
      <p className="min-w-0 text-muted">{w.text}</p>
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-xs text-muted hover:text-mint" aria-label="Open the transaction in the explorer">
          View <ArrowUpRight size={12} aria-hidden />
        </a>
      ) : (
        <span className="font-mono text-xs text-faint">#{e.block}</span>
      )}
    </li>
  );
}
