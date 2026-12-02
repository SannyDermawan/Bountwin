"use client";
import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  ArrowUpRight, Bot, Check, CircleAlert, Clock3, ExternalLink, FileCheck2, FlaskConical, GitMerge, GitPullRequest, Hash as HashIcon, Hourglass,
  History, Lock, MessageSquareCheck, Pencil, RefreshCw, ShieldAlert, Undo2, X,
} from "lucide-react";
import type { Hash } from "viem";
import { chain, erc20Abi, escrowAbi, explorerTx, shortHex } from "@/lib/chain";
import { ApiError, api } from "@/lib/client/api";
import { useTx, type TxState } from "@/lib/client/use-tx";
import { publicClient, signPermit } from "@/lib/client/wallet";
import { formatAmount } from "@/lib/money";
import type { BountyView, FundArgs, Role, ShareView } from "@/lib/types";
import { WalletGate } from "./app-shell";
import { PhasePill } from "./bounty-list";
import { useApp } from "./providers";
import { Amount, Avatar, Callout, CopyButton, Field, Hash as HashText, Pill, SharePill, ago, cx, until, utc } from "./ui";

const KIND_LABEL: Record<string, string> = { approve: "Allowance", fund: "Funding", releaseReview: "Review payout", releaseDeveloper: "Developer payout", refund: "Refund" };

export function BountyDetail({ initial }: { initial: BountyView }) {
  const [v, setV] = useState(initial);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const { me } = useApp();

  const refresh = useCallback(async () => {
    setSyncing(true);
    setSyncError(null);
    try {
      setV(await api<BountyView>(`/api/bounties/${initial.id}`));
    } catch (e) {
      setSyncError((e as Error).message);
    } finally {
      setSyncing(false);
    }
  }, [initial.id]);

  // Re-read after sign-in changes so actions match the viewer's identity.
  useEffect(() => {
    refresh();
  }, [me?.user?.login, me?.user?.wallet, refresh]);

  const tx = useTx(v.id, refresh);
  const roles = v.viewer.roles;
  const expiringSoon = v.phase === "active" && v.expiresAt - v.sync.at < 86400 * 2;

  return (
    <div className="grid gap-8">
      {/* ---------- header */}
      <div className="grid gap-4">
        <nav aria-label="Breadcrumb" className="text-[0.8125rem] text-faint">
          <Link href="/app" className="hover:text-text">Explore</Link> <span aria-hidden>/</span>{" "}
          <span className="text-muted">{v.repo.fullName} #{v.issue.number}</span>
        </nav>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-[-0.02em] sm:text-[1.75rem]">{v.title}</h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-muted">
              <GhLink v={v} href={v.issue.url} className="inline-flex items-center gap-1 hover:text-text" icon={<ArrowUpRight size={12} aria-hidden />}>
                <HashIcon size={13} aria-hidden /> Issue {v.issue.number}: {v.issue.title}
              </GhLink>
              <span>Maintainer @{v.maintainer.login}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <PhasePill phase={v.phase} />
            <button className="btn btn-secondary btn-sm" onClick={refresh} disabled={syncing} aria-label="Refresh from GitHub and chain">
              <RefreshCw size={13} aria-hidden className={cx(syncing && "animate-spin")} /> {syncing ? "Syncing" : "Refresh"}
            </button>
          </div>
        </div>
      </div>

      {v.rehearsal && (
        <Callout tone="blue" title={<span className="inline-flex items-center gap-1.5"><History size={14} aria-hidden /> Testnet rehearsal on QDay Aevum</span>}>
          This bounty ran end to end with Bountwin&apos;s built-in GitHub, so the repository, issue and pull requests are demo records and are not linked.
          The escrow, the attestations and both payouts are real Aevum transactions: every amount below is read from the contract and every tx opens in the explorer.
        </Callout>
      )}

      {/* ---------- priority strip */}
      <section className="card overflow-hidden" aria-label="Summary">
        <div className="grid gap-1 border-b border-line px-5 py-4">
          <p className="text-xs text-faint">Next action</p>
          <p className="flex flex-wrap items-center gap-2 text-[0.9375rem] text-text" aria-live="polite">
            {v.nextAction.text}
            {v.nextAction.actor && v.nextAction.actor !== "anyone" && roles.includes(v.nextAction.actor as Role) && <Pill tone="mint">Your turn</Pill>}
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-px bg-line sm:grid-cols-4">
          {[
            ["Total", v.totalUnits],
            ["Paid", v.totals.paid],
            ["Remaining", v.totals.locked],
            ["Refunded", v.totals.refunded],
          ].map(([k, n]) => (
            <div key={k} className="bg-panel px-5 py-4">
              <dt className="text-xs text-faint">{k}</dt>
              <dd className="mt-1 text-xl font-medium tracking-[-0.01em] text-text">
                <Amount units={n} />
              </dd>
            </div>
          ))}
        </dl>
        <SyncLine v={v} syncing={syncing} error={syncError} onRetry={refresh} />
      </section>

      {expiringSoon && (
        <Callout tone="amber" title={`Expires ${until(v.expiresAt)} (${utc(v.expiresAt)})`}>
          Evidence that is not approved before then cannot stop the refund. Unpaid shares go back to the funder&rsquo;s wallet.
        </Callout>
      )}

      <TxBanner state={tx.state} onClose={tx.reset} />

      {/* ---------- actions for this viewer */}
      <Actions v={v} refresh={refresh} tx={tx} />

      {/* ---------- two share cards */}
      <div className="grid gap-4 md:grid-cols-2">
        <ShareCard v={v} s={v.reviewer} />
        <ShareCard v={v} s={v.developer} />
      </div>

      {/* ---------- terms */}
      <section className="card grid gap-5 p-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]" aria-labelledby="terms-h">
        <div>
          <h2 id="terms-h" className="text-sm font-medium text-text">Acceptance criteria</h2>
          <p className="mt-2 whitespace-pre-wrap text-[0.9375rem] leading-relaxed text-muted">{v.acceptanceCriteria}</p>
        </div>
        <dl className="grid content-start gap-2 text-[0.8125rem]">
          <Term k="Base branch"><span className="font-mono">{v.baseBranch}</span></Term>
          <Term k="Split">{(10000 - v.reviewerBps) / 100}% developer · {v.reviewerBps / 100}% reviewer</Term>
          <Term k="Expires">{utc(v.expiresAt)}</Term>
          <Term k="Payouts">{v.payoutMode === "proof" ? "On CI proof, signed by the attestor" : "Approved by the maintainer"}</Term>
          {v.proofSpec && (
            <>
              <Term k="Test"><span className="font-mono text-xs">{v.proofSpec.testPath}</span></Term>
              <Term k="Test name">{v.proofSpec.testName}</Term>
              <Term k="Proves the bug"><span className="font-mono text-xs">{v.proofSpec.expectedFailure}</span></Term>
              <Term k="Attestor"><HashText value={v.proofSpec.attestor} kind="address" />{v.attestor.isBountwin && <span className="text-xs text-faint">this server</span>}</Term>
            </>
          )}
          <Term k="Terms">v{v.version} · <HashText value={v.termsHash} kind="raw" /></Term>
          {v.onchainTermsHash && (
            <Term k="On-chain hash">
              {v.onchainTermsHash.toLowerCase() === v.termsHash.toLowerCase() ? (
                <span className="inline-flex items-center gap-1 text-mint"><Check size={13} aria-hidden /> matches the record</span>
              ) : (
                <span className="inline-flex items-center gap-1 text-red"><X size={13} aria-hidden /> does not match</span>
              )}
            </Term>
          )}
          <Term k="Funding ID"><HashText value={v.fundingId} kind="raw" /></Term>
        </dl>
      </section>

      <div className="flex gap-3 rounded-xl bg-white/[0.025] p-4 text-[0.8125rem] text-muted ring-1 ring-inset ring-line">
        <ShieldAlert size={16} className="mt-0.5 shrink-0 text-faint" aria-hidden />
        <p>
          <span className="text-text">Trust boundary.</span>{" "}
          {v.payoutMode === "proof"
            ? "The escrow cannot read GitHub. CI shows the result, the attestor fixed at funding signs it, and anyone can submit the signature. The contract only pays the stored recipient, once per share, before expiry, and checks the signature against that attestor, which can never be a recipient. It stores the hash of the evidence."
            : "The escrow cannot read GitHub. Bountwin verifies the PR and review server-side, and the maintainer signs each payout. The contract enforces recipients, amounts, one payment per share, and refunds to the funder after expiry. It stores only a hash of the approved evidence."}
        </p>
      </div>

      {/* ---------- bottom: issue, PR, evidence, activity, transactions */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Pull request" icon={<GitPullRequest size={14} />}>
          {v.pr ? (
            <dl className="grid gap-2 text-[0.8125rem]">
              <Term k="PR">
                <GhLink v={v} href={v.pr.htmlUrl} className="inline-flex items-center gap-1 hover:text-mint" icon={<ExternalLink size={12} aria-hidden />}>
                  #{v.pr.number} {v.pr.title}
                </GhLink>
              </Term>
              <Term k="State">{v.pr.mergedAt ? <Pill tone="blue" icon={<GitMerge size={12} aria-hidden />}>Merged {ago(Date.parse(v.pr.mergedAt) / 1000)}</Pill> : <Pill>{v.pr.state === "open" ? "Open" : "Closed"}</Pill>}</Term>
              <Term k="Target"><span className="font-mono">{v.pr.baseRef}</span></Term>
              <Term k="Head"><span className="font-mono">{v.pr.headSha.slice(0, 7)}</span></Term>
              {v.pr.mergeCommitSha && <Term k="Merge commit"><span className="font-mono">{v.pr.mergeCommitSha.slice(0, 7)}</span></Term>}
            </dl>
          ) : (
            <p className="text-[0.8125rem] text-faint">No PR linked yet. The developer links an open PR that targets {v.baseBranch} and references #{v.issue.number}.</p>
          )}
        </Panel>

        {v.payoutMode === "proof" ? (
          <ProofPanel v={v} tx={tx} />
        ) : (
        <Panel title="Review evidence" icon={<MessageSquareCheck size={14} />}>
          {v.reviews.length ? (
            <ul className="grid gap-4">
              {v.reviews.map((r, i) => (
                <li key={r.githubReviewId} className={cx("grid gap-2 text-[0.8125rem]", i > 0 && "border-t border-line pt-4 opacity-70")}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill tone={r.outcome === "APPROVED" ? "blue" : "amber"}>{r.outcome === "APPROVED" ? "Approved" : "Changes requested"}</Pill>
                    {r.dismissed && <Pill tone="red">Dismissed</Pill>}
                    {r.stale && !r.dismissed && <Pill tone="amber" icon={<CircleAlert size={12} aria-hidden />}>Stale: new commits</Pill>}
                    <span className="font-mono text-faint">{r.commitSha.slice(0, 7)}</span>
                    {!v.rehearsal && (
                      <a href={r.htmlUrl} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-muted hover:text-mint">
                        On GitHub <ExternalLink size={12} aria-hidden />
                      </a>
                    )}
                  </div>
                  {r.summary && <p className="text-muted">&ldquo;{r.summary}&rdquo;</p>}
                  <dl className="grid gap-2">
                    <div><dt className="text-faint">Test steps</dt><dd className="whitespace-pre-wrap text-text">{r.testSteps}</dd></div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div><dt className="text-faint">Actual</dt><dd className="whitespace-pre-wrap text-text">{r.actualResult}</dd></div>
                      <div><dt className="text-faint">Expected</dt><dd className="whitespace-pre-wrap text-text">{r.expectedResult}</dd></div>
                    </div>
                  </dl>
                  <p className="text-xs text-faint">Evidence hash <span className="font-mono">{shortHex(r.evidenceHash, 10, 6)}</span></p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[0.8125rem] text-faint">No review attached yet. The reviewer submits a GitHub review (Approve or Request changes) and records the test steps, actual and expected result.</p>
          )}
        </Panel>
        )}

        <Panel title="Transactions" icon={<Clock3 size={14} />}>
          {v.txs.length || v.fundingTx ? (
            <ul className="grid gap-2 text-[0.8125rem]">
              {v.txs.map((t) => (
                <li key={t.hash} className="flex flex-wrap items-center gap-2">
                  <span className="w-32 text-muted">{KIND_LABEL[t.kind]}</span>
                  <HashText value={t.hash} />
                  <span className="ml-auto">
                    {t.status === "pending" ? <Pill tone="amber" icon={<Clock3 size={12} aria-hidden />}>Pending</Pill> : t.status === "confirmed" ? <Pill tone="mint">Confirmed</Pill> : <Pill tone="red">Failed</Pill>}
                  </span>
                  {t.error && <p className="w-full text-xs text-red">{t.error}</p>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[0.8125rem] text-faint">No transactions yet.</p>
          )}
        </Panel>

        <Panel title="Activity" icon={<Hourglass size={14} />}>
          <ol className="grid gap-3 text-[0.8125rem]">
            {v.activity.map((a, i) => (
              <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-3">
                <span aria-hidden className="mt-1.5 size-1.5 rounded-full bg-white/25" />
                <span className="text-text">
                  {a.message}
                  {a.actor && <span className="text-faint"> · @{a.actor}</span>}
                  {a.ref?.startsWith("0x") && explorerTx(a.ref) && (
                    <a href={explorerTx(a.ref)!} target="_blank" rel="noreferrer" className="ml-1 text-muted hover:text-mint">view tx</a>
                  )}
                </span>
                <time className="whitespace-nowrap text-xs text-faint" dateTime={new Date(a.at * 1000).toISOString()}>{ago(a.at)}</time>
              </li>
            ))}
          </ol>
        </Panel>
      </div>

      {me?.mode === "fixture" && v.status === "funded" && <FixturePanel v={v} refresh={refresh} />}
    </div>
  );
}

/* ---------------------------------------------------------------------- pieces */

/** GitHub link, or plain text for rehearsal records whose repository only existed in the built-in GitHub. */
function GhLink({ v, href, className, icon, children }: { v: BountyView; href: string; className?: string; icon?: ReactNode; children: ReactNode }) {
  if (v.rehearsal) return <span className={cx(className, "hover:text-inherit")} title="Demo record from the testnet rehearsal">{children}</span>;
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className}>
      {children} {icon}
    </a>
  );
}

function Term({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <dt className="text-faint">{k}</dt>
      <dd className="flex min-w-0 items-center gap-1 text-right text-text">{children}</dd>
    </div>
  );
}

function Panel({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="card p-5" aria-label={title}>
      <h2 className="mb-4 flex items-center gap-2 text-sm font-medium text-text">
        <span className="text-faint" aria-hidden>{icon}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function SyncLine({ v, syncing, error, onRetry }: { v: BountyView; syncing: boolean; error: string | null; onRetry: () => void }) {
  const problems = [v.sync.githubError && `GitHub: ${v.sync.githubError}`, !v.sync.chainOk && `Chain: ${v.sync.chainError}`, error].filter(Boolean);
  return (
    <div className={cx("flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-5 py-2.5 text-xs", problems.length ? "text-amber" : "text-faint")}>
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className={cx("relative inline-flex size-1.5 rounded-full", problems.length ? "bg-amber" : "bg-mint")}>
          {!problems.length && !syncing && <span className="absolute inset-0 rounded-full bg-mint motion-safe:animate-pulse-glow" />}
        </span>
        {syncing ? "Syncing GitHub and chain…" : v.sync.githubAt ? `GitHub synced ${ago(v.sync.githubAt)}` : "Not synced with GitHub yet"}
      </span>
      <span>{chain.label}</span>
      {problems.map((p) => (
        <span key={p as string}>{p} · showing the last known state</span>
      ))}
      {problems.length > 0 && (
        <button className="underline underline-offset-2 hover:text-text" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

function ShareCard({ v, s }: { v: BountyView; s: ShareView }) {
  const { me } = useApp();
  const pct = s.role === "reviewer" ? v.reviewerBps / 100 : (10000 - v.reviewerBps) / 100;
  return (
    <article className="card grid gap-4 p-5" aria-label={`${s.role} share`}>
      <div className="flex items-start gap-3">
        <Avatar login={s.login} size={36} github={me?.mode === "live" && !v.rehearsal} />
        <div className="min-w-0 flex-1">
          <p className="text-xs capitalize text-faint">{s.role}</p>
          <p className="flex min-w-0 items-center gap-2 text-[0.9375rem] font-medium text-text">
            <span className="truncate">@{s.login}</span>
            {s.isAgent && <Pill tone="blue" icon={<Bot size={12} aria-hidden />}>AI agent</Pill>}
          </p>
          <HashText value={s.address} kind="address" className="mt-0.5" />
        </div>
        <div className="text-right">
          <p className="text-lg font-medium text-text"><Amount units={s.amount} /></p>
          <p className="num text-xs text-faint">{pct}% of total</p>
        </div>
      </div>
      <dl className="grid gap-2.5 border-t border-line pt-4 text-[0.8125rem]">
        <Term k="Terms">{s.accepted ? <Pill tone="mint">Accepted v{v.version}</Pill> : <Pill icon={<Clock3 size={12} aria-hidden />}>Waiting for acceptance</Pill>}</Term>
        <Term k="Work">
          <span className="grid justify-items-end">
            <Pill tone={s.work.tone}>{s.work.label}</Pill>
            {s.work.detail && <span className="mt-1 text-xs text-faint">{s.work.detail}</span>}
          </span>
        </Term>
        <Term k="Payment"><SharePill share={s.share} pending={!!s.pendingTx} /></Term>
        {(s.payoutTx || s.pendingTx) && <Term k={s.share === "paid" ? "Payout tx" : "Pending tx"}><HashText value={(s.payoutTx ?? s.pendingTx)!} /></Term>}
      </dl>
    </article>
  );
}

function TxBanner({ state, onClose }: { state: TxState; onClose: () => void }) {
  if (state.phase === "idle") return null;
  const link = "hash" in state && state.hash ? <HashText value={state.hash} /> : null;
  if (state.phase === "wallet") return <Callout tone="blue" title={`${state.label}: confirm in your wallet`}>Nothing is sent until you approve it.</Callout>;
  if (state.phase === "pending") return <Callout tone="amber" title={`${state.label}: pending`} action={link}>Sent. Waiting for the receipt before marking anything as paid.</Callout>;
  if (state.phase === "confirmed") return <Callout tone="mint" title={`${state.label}: confirmed`} action={<span className="flex items-center gap-2">{link}<button className="btn btn-ghost btn-sm" onClick={onClose}>Dismiss</button></span>} />;
  return <Callout tone="red" title={`${state.label} failed`} action={<span className="flex items-center gap-2">{link}<button className="btn btn-ghost btn-sm" onClick={onClose}>Dismiss</button></span>}>{state.error}</Callout>;
}

/* ---------------------------------------------------------------------- actions */

function ActionBox({ title, children, tone }: { title: string; children: ReactNode; tone?: "mint" }) {
  return (
    <section className={cx("card grid gap-4 p-5", tone === "mint" && "shadow-[inset_0_0_0_1px_rgb(131_233_188/0.25),0_18px_40px_-24px_rgb(0_0_0/0.6)]")} aria-label={title}>
      <h2 className="text-sm font-medium text-text">{title}</h2>
      {children}
    </section>
  );
}

function Actions({ v, refresh, tx }: { v: BountyView; refresh: () => Promise<void>; tx: ReturnType<typeof useTx> }) {
  const { issueFor, wallet, balances, refreshBalances } = useApp();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const roles = v.viewer.roles;
  const isM = roles.includes("maintainer");
  const isD = roles.includes("developer");
  const isR = roles.includes("reviewer");
  const txBusy = tx.state.phase === "wallet" || tx.state.phase === "pending";
  const boxes: ReactNode[] = [];

  const call = async (fn: () => Promise<unknown>) => {
    setErr(null);
    setBusy(true);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiError || e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(false);
    }
  };

  // Anyone: refund after expiry.
  if (v.phase === "expired") {
    const issue = issueFor();
    boxes.push(
      <ActionBox key="refund" title="Refund the unpaid shares">
        <p className="text-[0.8125rem] text-muted">
          <Amount units={v.totals.locked} /> returns to the funder wallet {v.maintainer.address && <span className="font-mono text-text">{shortHex(v.maintainer.address)}</span>}. Anyone can trigger it; the destination is fixed by the contract.
        </p>
        <WalletGate issue={issue && issue.kind !== "bind" ? issue : null}>
          <button
            className="btn btn-primary w-fit"
            disabled={txBusy}
            onClick={() => tx.run("Refund", "refund", () => wallet!.client.writeContract({ address: chain.escrow!, abi: escrowAbi, functionName: "refundExpired", args: [v.fundingId as Hash], account: wallet!.client.account ?? wallet!.address, chain: wallet!.client.chain }))}
          >
            <Undo2 size={15} aria-hidden /> Refund {formatAmount(BigInt(v.totals.locked))} tUSD8 to funder
          </button>
        </WalletGate>
      </ActionBox>,
    );
  }

  if (isM && v.status === "draft") {
    const ready = v.phase === "ready";
    const total = BigInt(v.totalUnits);
    const lowToken = balances && balances.token < total;
    const lowGas = balances && balances.native === 0n;
    boxes.push(
      <ActionBox key="fund" title={ready ? "Fund the escrow" : "Draft terms"} tone={ready ? "mint" : undefined}>
        {ready ? (
          <>
            <p className="text-[0.8125rem] text-muted">
              Both contributors accepted terms v{v.version}. You sign one permit for <Amount units={v.totalUnits} /> and send one transaction that locks it. Deadline: {utc(v.expiresAt)}. Terms are fixed once funded.
            </p>
            <WalletGate issue={issueFor()}>
              {(lowToken || lowGas) && (
                <Callout
                  tone="amber"
                  title={lowGas ? `Not enough ${chain.native.symbol} for gas` : `Your wallet holds ${formatAmount(balances!.token)} tUSD8, less than the total`}
                  action={
                    <span className="flex gap-2">
                      {chain.faucet && <a className="btn btn-secondary btn-sm" href={chain.faucet} target="_blank" rel="noreferrer">Get test tokens</a>}
                      <button className="btn btn-ghost btn-sm" onClick={refreshBalances}>Refresh balance</button>
                    </span>
                  }
                />
              )}
              <button
                className="btn btn-primary w-fit"
                disabled={txBusy || busy || !!lowToken || !!lowGas}
                onClick={() =>
                  call(async () => {
                    const args = await api<FundArgs>(`/api/bounties/${v.id}/fund`, { body: { version: v.version } });
                    const account = wallet!.client.account ?? wallet!.address;
                    const total = BigInt(args.total);
                    const terms = {
                      termsHash: args.termsHash, developer: args.developer, reviewer: args.reviewer, attestor: args.attestor,
                      total, reviewerBps: args.reviewerBps, expiresAt: BigInt(args.expiresAt),
                    };
                    const fund = () =>
                      tx.run("Funding", "fund", () =>
                        wallet!.client.writeContract({ address: chain.escrow!, abi: escrowAbi, functionName: "fund", args: [args.fundingId, terms], account, chain: wallet!.client.chain }),
                      );
                    const allowance = await publicClient.readContract({ address: chain.token.address, abi: erc20Abi, functionName: "allowance", args: [wallet!.address, chain.escrow!] });
                    if (allowance >= total) {
                      await fund();
                    } else {
                      // One signature (EIP-2612 permit) + one transaction; tokens without permit fall back to approve + fund.
                      let permit: Awaited<ReturnType<typeof signPermit>> | null = null;
                      try {
                        permit = await signPermit(wallet!, chain.escrow!, total);
                      } catch (e) {
                        if (!(e instanceof Error && e.message === "permit-unsupported")) throw e;
                      }
                      if (permit) {
                        const p = permit;
                        await tx.run("Funding", "fund", () =>
                          wallet!.client.writeContract({
                            address: chain.escrow!, abi: escrowAbi, functionName: "fundWithPermit",
                            args: [args.fundingId, terms, p.deadline, p.v, p.r, p.s], account, chain: wallet!.client.chain,
                          }),
                        );
                      } else {
                        const ok = await tx.run("Allowance", "approve", () =>
                          wallet!.client.writeContract({ address: chain.token.address, abi: erc20Abi, functionName: "approve", args: [chain.escrow!, total], account, chain: wallet!.client.chain }),
                        );
                        if (ok) await fund();
                      }
                    }
                    refreshBalances();
                  })
                }
              >
                <Lock size={15} aria-hidden /> Sign and fund {formatAmount(total)} tUSD8
              </button>
            </WalletGate>
          </>
        ) : (
          <p className="text-[0.8125rem] text-muted">Share this page with @{v.developer.login} and @{v.reviewer.login}. Each accepts terms v{v.version} from their own GitHub account and wallet. Editing resets both acceptances.</p>
        )}
        <div className="flex flex-wrap gap-2">
          <Link href={`/app/bounties/new?edit=${v.id}`} className="btn btn-secondary btn-sm"><Pencil size={13} aria-hidden /> Edit draft</Link>
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => confirm("Cancel this draft? Nothing has been funded.") && call(() => api(`/api/bounties/${v.id}`, { method: "DELETE" }))}>
            Cancel draft
          </button>
          <CopyButton value={`/app/bounties/${v.id}`} label="Copy link" />
        </div>
      </ActionBox>,
    );
  }

  for (const role of ["developer", "reviewer"] as const) {
    const s = v[role];
    if (roles.includes(role) && v.status === "draft" && !s.accepted) {
      boxes.push(
        <ActionBox key={`accept-${role}`} title={`Accept terms v${v.version} as ${role}`} tone="mint">
          <p className="text-[0.8125rem] text-muted">
            You will be paid <Amount units={s.amount} /> to <span className="font-mono text-text">{shortHex(s.address)}</span> when{" "}
            {v.proofSpec
              ? role === "reviewer"
                ? `CI shows "${v.proofSpec.testName}" failing with ${v.proofSpec.expectedFailure} in your reproduction PR`
                : `your PR is merged and CI shows the same test passing on the merge commit`
              : role === "reviewer"
                ? "the maintainer accepts your review"
                : "your PR is merged and the maintainer releases it"}
            , before {utc(v.expiresAt)}. If the terms change you will be asked again.
          </p>
          <WalletGate issue={issueFor(s.address)}>
            <button className="btn btn-primary w-fit" disabled={busy} onClick={() => call(() => api(`/api/bounties/${v.id}/accept`, { body: { version: v.version } }))}>
              <Check size={15} aria-hidden /> Accept terms v{v.version}
            </button>
          </WalletGate>
        </ActionBox>,
      );
    }
  }

  if (isD && v.phase === "active" && v.developer.share === "locked") boxes.push(<LinkPr key="pr" v={v} call={call} busy={busy} />);
  if (isR && v.phase === "active" && v.reviewer.share === "locked" && v.pr && v.payoutMode !== "proof") boxes.push(<AttachReview key="review" v={v} call={call} busy={busy} />);
  if (isR && v.phase === "active" && v.reviewer.share === "locked" && v.payoutMode === "proof" && v.proofs.find((p) => p.kind === "repro")?.status !== "verified")
    boxes.push(<SubmitRepro key="repro" v={v} call={call} busy={busy} />);

  if (isM && v.phase === "active" && v.payoutMode !== "proof") {
    const latest = v.reviews[0];
    const release = (kind: "review" | "developer") =>
      call(async () => {
        const { evidenceHash } = await api<{ evidenceHash: Hash }>(`/api/bounties/${v.id}/release`, { body: { kind } });
        const account = wallet!.client.account ?? wallet!.address;
        await tx.run(kind === "review" ? "Review payout" : "Developer payout", kind === "review" ? "releaseReview" : "releaseDeveloper", () =>
          wallet!.client.writeContract({ address: chain.escrow!, abi: escrowAbi, functionName: kind === "review" ? "releaseReview" : "releaseDeveloper", args: [v.fundingId as Hash, evidenceHash], account, chain: wallet!.client.chain }),
        );
      });
    if (v.reviewer.share === "locked" && latest && !v.reviewer.pendingTx) {
      const ok = !latest.stale && !latest.dismissed;
      boxes.push(
        <ActionBox key="rel-r" title="Accept the review" tone={ok ? "mint" : undefined}>
          <p className="text-[0.8125rem] text-muted">
            @{v.reviewer.login} submitted <span className="text-text">{latest.outcome === "APPROVED" ? "an approval" : "a Request changes review"}</span> on {latest.commitSha.slice(0, 7)}. A useful review can be paid even when the code needs more work.
            {!ok && <span className="mt-1 block text-amber">{latest.dismissed ? "The review was dismissed on GitHub; ask for a new one." : "New commits landed after this review; ask the reviewer to review the latest commit."}</span>}
          </p>
          <WalletGate issue={issueFor(v.maintainer.address)}>
            <button className="btn btn-primary w-fit" disabled={!ok || busy || txBusy} onClick={() => release("review")}>
              <MessageSquareCheck size={15} aria-hidden /> Accept review and pay {formatAmount(BigInt(v.reviewer.amount))}
            </button>
          </WalletGate>
        </ActionBox>,
      );
    }
    if (v.developer.share === "locked" && v.pr?.mergedAt && !v.developer.pendingTx) {
      boxes.push(
        <ActionBox key="rel-d" title="Release developer payout" tone="mint">
          <p className="text-[0.8125rem] text-muted">GitHub reports PR #{v.pr.number} merged into {v.pr.baseRef}. Bountwin re-checks it before you sign. The merge alone never moves money.</p>
          <WalletGate issue={issueFor(v.maintainer.address)}>
            <button className="btn btn-primary w-fit" disabled={busy || txBusy} onClick={() => release("developer")}>
              <GitMerge size={15} aria-hidden /> Release developer payout {formatAmount(BigInt(v.developer.amount))}
            </button>
          </WalletGate>
        </ActionBox>,
      );
    }
  }

  if (!boxes.length && !err) {
    if (!roles.length) return null;
    return <p className="text-[0.8125rem] text-faint">Nothing needs you on this bounty right now.</p>;
  }
  return (
    <div className="grid gap-4">
      {err && <Callout tone="red" title={err} action={<button className="btn btn-ghost btn-sm" onClick={() => setErr(null)}>Dismiss</button>} />}
      {boxes}
    </div>
  );
}

function LinkPr({ v, call, busy }: { v: BountyView; call: (fn: () => Promise<unknown>) => Promise<void>; busy: boolean }) {
  const [n, setN] = useState(v.pr ? String(v.pr.number) : "");
  return (
    <ActionBox title={v.pr ? "Your pull request" : "Link your pull request"} tone={v.pr ? undefined : "mint"}>
      <p className="text-[0.8125rem] text-muted">
        Open a PR from @{v.developer.login} into <span className="font-mono text-text">{v.baseBranch}</span> of {v.repo.fullName} that references #{v.issue.number}, then link it here. After review feedback, push to the same PR.
      </p>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); call(() => api(`/api/bounties/${v.id}/pr`, { body: { number: Number(n.replace(/\D/g, "")) } })); }}>
        <Field id="pr-number" label="PR number">
          <input id="pr-number" className="field num w-32" inputMode="numeric" placeholder="57" value={n} onChange={(e) => setN(e.target.value)} />
        </Field>
        <button className="btn btn-primary" disabled={busy || !n}>{v.pr ? "Re-check PR" : "Link PR"}</button>
      </form>
    </ActionBox>
  );
}

function SubmitRepro({ v, call, busy }: { v: BountyView; call: (fn: () => Promise<unknown>) => Promise<void>; busy: boolean }) {
  const [n, setN] = useState("");
  const spec = v.proofSpec!;
  return (
    <ActionBox title="Reproduce the bug" tone="mint">
      <p className="text-[0.8125rem] text-muted">
        Open a PR against <span className="font-mono text-text">{v.baseBranch}</span> that only adds <span className="font-mono text-text">{spec.testPath}</span> with a test named &ldquo;{spec.testName}&rdquo;. When CI shows it failing with{" "}
        <span className="font-mono text-text">{spec.expectedFailure}</span>, the attestor signs and your share is paid. The fix is not needed for that.
      </p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          call(() => api(`/api/bounties/${v.id}/repro`, { body: { number: Number(n) } }));
        }}
      >
        <Field id="repro-pr" label="Reproduction PR number">
          <input id="repro-pr" className="field num w-32" inputMode="numeric" value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, ""))} />
        </Field>
        <button className="btn btn-primary" disabled={busy || !n}>Submit reproduction</button>
      </form>
    </ActionBox>
  );
}

function AttachReview({ v, call, busy }: { v: BountyView; call: (fn: () => Promise<unknown>) => Promise<void>; busy: boolean }) {
  const [f, setF] = useState({ reviewId: "", testSteps: "", actualResult: "", expectedResult: "" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const latest = v.reviews[0];
  const needNew = !latest || latest.stale || latest.dismissed;
  return (
    <ActionBox title={needNew ? "Attach your GitHub review" : "Review attached"} tone={needNew ? "mint" : undefined}>
      <p className="text-[0.8125rem] text-muted">
        Submit a review on PR #{v.pr!.number} as Approve or Request changes, then paste its link or ID and record how you tested.{" "}
        {!needNew && "If new commits land, attach a fresh review; the same reviewer share covers follow-up rounds."}
      </p>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const id = Number((f.reviewId.match(/pullrequestreview-(\d+)/)?.[1] ?? f.reviewId).replace(/\D/g, ""));
          call(() => api(`/api/bounties/${v.id}/review`, { body: { ...f, reviewId: id } }));
        }}
      >
        <Field id="review-id" label="GitHub review link or ID" hint="Looks like …/pull/57#pullrequestreview-2104837715">
          <input id="review-id" className="field font-mono text-[0.8125rem]" value={f.reviewId} onChange={set("reviewId")} />
        </Field>
        <Field id="test-steps" label="Test steps">
          <textarea id="test-steps" className="field min-h-20" value={f.testSteps} onChange={set("testSteps")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="actual" label="Actual result">
            <textarea id="actual" className="field min-h-16" value={f.actualResult} onChange={set("actualResult")} />
          </Field>
          <Field id="expected" label="Expected result">
            <textarea id="expected" className="field min-h-16" value={f.expectedResult} onChange={set("expectedResult")} />
          </Field>
        </div>
        <button className="btn btn-primary w-fit" disabled={busy || !f.reviewId}>Attach review</button>
      </form>
    </ActionBox>
  );
}

/* ---------------------------------------------------------------------- CI proof */
function ProofPanel({ v, tx }: { v: BountyView; tx: ReturnType<typeof useTx> }) {
  const { wallet } = useApp();
  const spec = v.proofSpec!;
  const rows = [
    { kind: "repro" as const, title: "Bug reproduced", who: v.reviewer, share: "releaseReview" as const, wait: `@${v.reviewer.login} opens a PR that only adds ${spec.testPath}; CI must show "${spec.testName}" failing with ${spec.expectedFailure}.` },
    { kind: "fix" as const, title: "Fix verified", who: v.developer, share: "releaseDeveloper" as const, wait: `After @${v.developer.login}'s PR merges, CI runs the same test file on the merge commit and it must pass.` },
  ];
  return (
    <section className="card p-5 lg:row-span-2" aria-label="CI proof">
      <h2 className="mb-4 flex items-center gap-2 text-sm font-medium text-text">
        <span className="text-faint" aria-hidden><FileCheck2 size={14} /></span>
        CI proof
      </h2>
      <ol className="grid gap-5">
        {rows.map((r, i) => {
          const p = v.proofs.find((x) => x.kind === r.kind);
          const paid = r.who.share === "paid";
          return (
            <li key={r.kind} className={cx("grid gap-2 text-[0.8125rem]", i > 0 && "border-t border-line pt-5")}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-text">{i + 1}. {r.title}</span>
                {p ? (
                  <Pill tone={p.status === "verified" ? (paid ? "mint" : "blue") : "red"}>{p.status === "verified" ? (paid ? "Paid" : "Verified") : "Rejected"}</Pill>
                ) : (
                  <Pill icon={<Clock3 size={12} aria-hidden />}>Waiting</Pill>
                )}
                {r.who.isAgent && <span className="inline-flex items-center gap-1 text-xs text-faint"><Bot size={12} aria-hidden /> by an AI agent</span>}
              </div>
              {!p ? (
                <p className="text-faint">{r.wait}</p>
              ) : (
                <dl className="grid gap-1.5">
                  <Term k="PR">
                    <GhLink v={v} href={p.prUrl} className="inline-flex items-center gap-1 hover:text-mint" icon={<ExternalLink size={12} aria-hidden />}>#{p.prNumber}</GhLink>
                  </Term>
                  <Term k="Commit"><span className="font-mono">{p.commitSha.slice(0, 7)}</span></Term>
                  <Term k="CI">
                    {p.runUrl ? (
                      <a href={p.runUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-mint">GitHub Actions <ExternalLink size={12} aria-hidden /></a>
                    ) : (
                      <span className="text-muted">{p.runner === "local-sandbox" ? "Local sandbox run" : p.runner}</span>
                    )}
                  </Term>
                  <Term k={r.kind === "repro" ? "Failure" : "Result"}>
                    <span className={cx("max-w-[18rem] whitespace-pre-wrap break-words text-left font-mono text-xs", p.status === "rejected" && "text-red")}>{(p.message ?? "").replace(/\s+/g, " ").trim()}</span>
                  </Term>
                  {p.testFileHash && <Term k="Test file hash"><HashText value={p.testFileHash} kind="raw" /></Term>}
                  {p.status === "verified" && <Term k="Evidence hash"><HashText value={p.evidenceHash} kind="raw" /></Term>}
                  {p.relayTx && <Term k="Relayed tx"><HashText value={p.relayTx} /></Term>}
                </dl>
              )}
              {p?.status === "verified" && p.signature && p.deadline && r.who.share === "locked" && !r.who.pendingTx && (!p.relayTx || p.relayError) && (
                <div className="mt-1 grid gap-2 rounded-lg bg-white/[0.03] p-3 ring-1 ring-inset ring-line">
                  <p className="text-muted">The attestor signed this proof. Anyone can submit it; the escrow still pays only @{r.who.login}.</p>
                  {p.relayError && <p className="text-xs text-amber">Automatic relay failed: {p.relayError}</p>}
                  {wallet ? (
                    <button
                      className="btn btn-secondary btn-sm w-fit"
                      disabled={tx.state.phase === "wallet" || tx.state.phase === "pending"}
                      onClick={() =>
                        tx.run(r.kind === "repro" ? "Review payout" : "Developer payout", r.share, () =>
                          wallet.client.writeContract({
                            address: chain.escrow!, abi: escrowAbi, functionName: "releaseWithAttestation",
                            args: [v.fundingId as Hash, r.kind === "repro" ? 0 : 1, p.evidenceHash as Hash, BigInt(p.deadline!), p.signature as Hash],
                            account: wallet.client.account ?? wallet.address, chain: wallet.client.chain,
                          }),
                        )
                      }
                    >
                      Submit signed proof
                    </button>
                  ) : (
                    <p className="text-xs text-faint">Connect any wallet to submit it.</p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/* ---------------------------------------------------------------------- local fixture GitHub */
function FxBtn({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button className="btn btn-secondary btn-sm" onClick={onClick}>{children}</button>;
}

function FixturePanel({ v, refresh }: { v: BountyView; refresh: () => Promise<void> }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [agentLog, setAgentLog] = useState<string[] | null>(null);
  const runAgent = async () => {
    setAgentLog(["starting repro-agent…"]);
    try {
      const r = await api<{ log: string[]; code: number }>("/api/dev/agent", { body: { bountyId: v.id } });
      setAgentLog(r.log.length ? r.log : [`agent exited with ${r.code}`]);
    } catch (e) {
      setAgentLog([(e as Error).message]);
    }
    await refresh();
  };
  const act = async (body: Record<string, unknown>, label: string) => {
    try {
      const r = await api<{ number?: number; reviewId?: number }>("/api/dev/fixture", { body: { bountyId: v.id, ...body } });
      setMsg(r.number ? `${label}: PR #${r.number}` : r.reviewId ? `${label}: review ID ${r.reviewId}` : `${label}: done`);
      await refresh();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  return (
    <section className="rounded-2xl border border-dashed border-blue/30 bg-blue/[0.03] p-5" aria-label="Simulated GitHub">
      <h2 className="flex items-center gap-2 text-sm font-medium text-blue">
        <FlaskConical size={14} aria-hidden /> Simulated GitHub (local demo only)
      </h2>
      <p className="mt-1 text-[0.8125rem] text-muted">These buttons stand in for what people do on github.com. Bountwin still verifies everything through its normal sync.</p>
      {v.payoutMode === "proof" ? (
        <div className="mt-4 grid gap-3">
          <div className="flex flex-wrap gap-2">
            {v.reviewer.isAgent && v.reviewer.share === "locked" && (
              <button className="btn btn-primary btn-sm" onClick={runAgent} disabled={agentLog?.[0] === "starting repro-agent…"}>
                <Bot size={14} aria-hidden /> Run @{v.reviewer.login} (AI agent)
              </button>
            )}
            <FxBtn onClick={() => act({ action: "openPull" }, "Opened")}>Open fix PR as @{v.developer.login}</FxBtn>
            <FxBtn onClick={() => act({ action: "pushCommit" }, "New commit pushed")}>Push a commit</FxBtn>
            <FxBtn onClick={() => act({ action: "merge" }, "Merged")}>Merge fix PR</FxBtn>
          </div>
          {agentLog && (
            <pre className="max-h-72 overflow-auto rounded-lg bg-black/40 p-3 font-mono text-[0.72rem] leading-relaxed text-muted ring-1 ring-inset ring-line" aria-live="polite">
              {agentLog.join("\n")}
            </pre>
          )}
        </div>
      ) : (
      <div className="mt-4 flex flex-wrap gap-2">
        <FxBtn onClick={() => act({ action: "openPull" }, "Opened")}>Open PR as @{v.developer.login}</FxBtn>
        <FxBtn onClick={() => act({ action: "openPull", wrongBranch: true }, "Opened (wrong branch)")}>Open PR to wrong branch</FxBtn>
        <FxBtn onClick={() => act({ action: "review", outcome: "CHANGES_REQUESTED" }, "Review submitted")}>Review: request changes</FxBtn>
        <FxBtn onClick={() => act({ action: "review", outcome: "APPROVED" }, "Review submitted")}>Review: approve</FxBtn>
        <FxBtn onClick={() => act({ action: "pushCommit" }, "New commit pushed")}>Push a commit</FxBtn>
        <FxBtn onClick={() => act({ action: "dismissReview" }, "Review dismissed")}>Dismiss review</FxBtn>
        <FxBtn onClick={() => act({ action: "merge" }, "Merged")}>Merge PR</FxBtn>
      </div>
      )}
      {msg && <p className="animate-slide-up-fade mt-3 font-mono text-xs text-text" role="status">{msg}</p>}
    </section>
  );
}
