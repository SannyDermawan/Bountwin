"use client";
import Link from "next/link";
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  ArrowUpRight, Bot, Check, ChevronDown, CircleAlert, Clock3, ExternalLink, FlaskConical, GitMerge, History, Lock, MessageSquareCheck, Pencil,
  PiggyBank, RefreshCw, ShieldCheck, Star, Undo2, UserCheck, X,
} from "lucide-react";
import type { Hash } from "viem";
import { budgetAbi, chain, erc20Abi, escrowAbi, explorerAddress, explorerTx, shortHex, type ShareStatus } from "@/lib/chain";
import { bountyFeedbackTag, reputationAbi } from "@/lib/erc8004";
import { ApiError, api } from "@/lib/client/api";
import { useTx, useWalletTx, type TxState } from "@/lib/client/use-tx";
import { publicClient, signPermit } from "@/lib/client/wallet";
import { formatAmount } from "@/lib/money";
import type { BountyView, FundArgs, ShareView } from "@/lib/types";
import { WalletGate } from "./app-shell";
import { PhasePill } from "./bounty-list";
import { useApp } from "./providers";
import { Amount, Avatar, Callout, CopyButton, Field, Github, Hash as HashText, Pill, ago, cx, until, utc } from "./ui";

// Rehearsal bounties ran on the built-in GitHub; their code lives in this repository as the demo repo.
const DEMO_REPO_URL = `${process.env.NEXT_PUBLIC_REPO_URL || "https://github.com/SannyDermawan/Bountwin"}/tree/main/examples/demo-repo`;

/** Calendar date in UTC, so the server render and the browser agree. */
const day = (ts: number) => new Date(ts * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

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

  // The server already rendered this page for the signed-in viewer; re-read only when the identity or wallet
  // differs from that render (sign-in, sign-out, wallet change), not on every mount.
  const viewerLogin = me ? (me.user?.login ?? null) : undefined;
  const viewerWallet = me ? (me.user?.wallet ?? null) : undefined;
  useEffect(() => {
    if (viewerLogin === undefined) return;
    if (viewerLogin === v.viewer.login && (viewerWallet ?? null)?.toLowerCase() === (v.viewer.wallet ?? null)?.toLowerCase()) return;
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- compare against the last render, refresh on identity change only
  }, [viewerLogin, viewerWallet, refresh]);

  const tx = useTx(v.id, refresh);
  const expiringSoon = v.phase === "active" && v.expiresAt - v.sync.at < 86400 * 2;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {/* ---------- title */}
      <header className="grid gap-3">
        <nav aria-label="Breadcrumb" className="text-[0.8125rem] text-faint">
          <Link href="/app" className="hover:text-text">Explore</Link> <span aria-hidden>/</span>{" "}
          <span className="text-muted">{v.repo.fullName}</span>
        </nav>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold leading-tight tracking-[-0.02em] sm:text-[2rem]">{v.title}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-muted">
              <GhLink v={v} href={v.issue.url} className="inline-flex items-center gap-1 hover:text-text" icon={<ArrowUpRight size={12} aria-hidden />}>
                <span title={v.issue.title}>Issue #{v.issue.number}</span>
              </GhLink>
              <span>Posted by @{v.maintainer.login}</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <PhasePill phase={v.phase} />
            <a
              href={v.rehearsal ? DEMO_REPO_URL : v.issue.url}
              target="_blank"
              rel="noreferrer"
              className="btn btn-secondary btn-sm"
              aria-label={v.rehearsal ? "View the demo repository on GitHub" : `View issue #${v.issue.number} on GitHub`}
              title={v.rehearsal ? "This rehearsal used Bountwin's built-in GitHub. Its code is the demo repository." : `${v.repo.fullName}#${v.issue.number}`}
            >
              <Github size={14} aria-hidden />
              <span>{v.rehearsal ? "View demo repo" : "View on GitHub"}</span>
              <ArrowUpRight size={12} aria-hidden className="hidden text-faint sm:inline" />
            </a>
            <button className="btn btn-secondary btn-sm" onClick={() => void refresh()} disabled={syncing} aria-label="Refresh from GitHub and chain" title="Refresh">
              <RefreshCw size={13} aria-hidden className={cx(syncing && "animate-spin")} />
              <span className="hidden sm:inline">{syncing ? "Updating" : "Refresh"}</span>
            </button>
          </div>
        </div>
      </header>

      {v.rehearsal && (
        <p className="flex items-start gap-2.5 rounded-xl bg-blue/[0.06] px-4 py-3 text-[0.8125rem] leading-relaxed text-muted ring-1 ring-inset ring-blue/20">
          <History size={15} aria-hidden className="mt-0.5 shrink-0 text-blue" />
          <span>
            <span className="font-medium text-text">Testnet rehearsal.</span> Every payout here is a real QDay Aevum transaction. The repository and pull requests
            were demo records, so they are not linked.
          </span>
        </p>
      )}

      <Hero v={v} syncing={syncing} syncError={syncError} onRetry={() => void refresh()} />

      {expiringSoon && (
        <Callout tone="amber" title={`The deadline is ${until(v.expiresAt)}`}>
          Work that is not proven by {utc(v.expiresAt)} cannot be paid. Unpaid money then goes back to the funder.
        </Callout>
      )}

      <TxBanner state={tx.state} onClose={tx.reset} />

      <Actions v={v} refresh={refresh} tx={tx} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="grid min-w-0 gap-6">
          <Steps v={v} tx={tx} />
          {v.reviewerAgent && <AgentPanel v={v} refresh={refresh} />}
          <Deal v={v} />
        </div>
        <aside className="grid min-w-0 gap-6">
          <Receipts v={v} />
          <Activity v={v} />
        </aside>
      </div>

      {me?.mode === "fixture" && v.status === "funded" && <FixturePanel v={v} refresh={refresh} />}
    </div>
  );
}

/* ---------------------------------------------------------------------- hero */

function heroLine(v: BountyView) {
  const paid = BigInt(v.totals.paid), locked = BigInt(v.totals.locked), refunded = BigInt(v.totals.refunded);
  switch (v.phase) {
    case "draft": return "Not funded yet. The developer and the reviewer accept the terms first.";
    case "ready": return "Both people accepted. Next, the maintainer locks the money in escrow.";
    case "active": return paid > 0n ? `${formatAmount(paid)} paid out, ${formatAmount(locked)} still locked in escrow.` : "Locked in escrow. Each share is paid when its work is proven.";
    case "settled": return "Fully paid out to both people.";
    case "closed": return `${formatAmount(paid)} paid out, ${formatAmount(refunded)} returned to the funder.`;
    case "expired": return `The deadline passed. ${formatAmount(locked)} tUSD8 can go back to the funder.`;
    case "cancelled": return "This draft was cancelled. No money moved.";
  }
}

const BAR: Record<ShareStatus, string> = {
  paid: "bg-mint",
  locked: "border border-dashed border-white/30",
  refunded: "bg-white/[0.12]",
  none: "border border-dashed border-white/[0.14]",
};

function Hero({ v, syncing, syncError, onRetry }: { v: BountyView; syncing: boolean; syncError: string | null; onRetry: () => void }) {
  const revPct = v.reviewerBps / 100;
  // The bar and the two columns below share one grid, so each person sits under their part of the money.
  // Proportional from sm up; two equal columns on phones, where 20% would be too narrow to read.
  const cols = { "--split": `minmax(10rem, ${revPct}fr) minmax(10rem, ${100 - revPct}fr)` } as CSSProperties;
  const grid = "grid grid-cols-2 sm:[grid-template-columns:var(--split)]";
  const proof = v.payoutMode === "proof";
  const shares = [
    { s: v.reviewer, pct: revPct, job: proof ? "Proves the bug" : "Reviews the fix" },
    { s: v.developer, pct: 100 - revPct, job: "Fixes the bug" },
  ];
  return (
    <section aria-label="Summary" className="card overflow-hidden">
      <div className="grid gap-7 p-5 sm:p-7">
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start lg:gap-10">
          <div className="min-w-0">
            <p className="text-sm text-muted">Bounty</p>
            <p className="mt-1 flex flex-wrap items-baseline gap-x-2.5">
              <span className="num text-[2.75rem] font-semibold leading-none tracking-[-0.045em] text-text sm:text-[3.75rem]">{formatAmount(BigInt(v.totalUnits))}</span>
              <span className="text-lg font-medium text-faint sm:text-xl">tUSD8</span>
            </p>
            <p className="mt-3 max-w-[38rem] text-[0.9375rem] leading-relaxed text-muted">{heroLine(v)}</p>
          </div>
          <NextStep v={v} />
        </div>

        <div className="grid gap-4">
          <div className={cx(grid, "h-3 gap-1.5")} style={cols} aria-hidden>
            {shares.map(({ s }) => (
              <span key={s.role} className={cx("rounded-full transition-colors duration-500", BAR[s.share], s.pendingTx && "animate-pulse")} />
            ))}
          </div>
          <div className={cx(grid, "gap-1.5")} style={cols}>
            {shares.map(({ s, pct, job }) => <ShareColumn key={s.role} v={v} s={s} pct={pct} job={job} />)}
          </div>
        </div>
      </div>
      <Facts v={v} syncing={syncing} error={syncError} onRetry={onRetry} />
    </section>
  );
}

function ShareColumn({ v, s, pct, job }: { v: BountyView; s: ShareView; pct: number; job: string }) {
  const { me } = useApp();
  const receipt = s.payoutTx ?? s.pendingTx;
  const status =
    s.pendingTx ? { icon: <Clock3 size={13} aria-hidden />, text: "Sending payout", cls: "text-amber" }
    : s.share === "paid" ? { icon: <Check size={13} aria-hidden />, text: "Paid", cls: "text-mint" }
    : s.share === "locked" ? { icon: <Lock size={12} aria-hidden />, text: "Locked in escrow", cls: "text-muted" }
    : s.share === "refunded" ? { icon: <Undo2 size={12} aria-hidden />, text: "Returned to funder", cls: "text-faint" }
    : s.accepted ? { icon: <Check size={13} aria-hidden />, text: "Accepted the terms", cls: "text-muted" }
    : { icon: <Clock3 size={12} aria-hidden />, text: "Has not accepted yet", cls: "text-faint" };
  return (
    <article className="grid min-w-0 content-start gap-2.5 pr-2" aria-label={`${s.role} share`}>
      <p className="text-xs text-faint">
        {job} <span className="num">· {pct}%</span>
      </p>
      <p className="text-xl font-semibold leading-none tracking-[-0.02em] text-text sm:text-2xl">
        <Amount units={s.amount} />
      </p>
      <p className={cx("flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.8125rem]", status.cls)}>
        <span className="inline-flex items-center gap-1">{status.icon} {status.text}</span>
        {receipt && explorerTx(receipt) && (
          <a href={explorerTx(receipt)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-xs text-faint underline-offset-2 hover:text-text hover:underline">
            receipt <ArrowUpRight size={11} aria-hidden />
          </a>
        )}
      </p>
      <div className="mt-1 flex min-w-0 items-center gap-2">
        <Avatar login={s.login} size={26} github={me?.mode === "live" && !v.rehearsal} />
        <div className="min-w-0 leading-tight">
          <p className="truncate text-[0.8125rem] text-text" title={s.address}>@{s.login}</p>
          {s.isAgent && (
            <p className="mt-0.5 inline-flex items-center gap-1 text-[0.6875rem] text-blue">
              <Bot size={11} aria-hidden /> AI agent
            </p>
          )}
          {s.role === "reviewer" && v.reviewerAgent && <AgentBadge a={v.reviewerAgent} />}
        </div>
      </div>
    </article>
  );
}

function NextStep({ v }: { v: BountyView }) {
  const mine = v.nextAction.actor && v.nextAction.actor !== "anyone" && v.viewer.roles.includes(v.nextAction.actor);
  const done = v.phase === "settled" || v.phase === "closed" || v.phase === "cancelled";
  return (
    <div
      className={cx(
        "grid h-fit content-start gap-2 rounded-xl p-4 ring-1 ring-inset lg:self-start",
        mine ? "bg-mint/[0.07] ring-mint/30" : done ? "bg-white/[0.025] ring-line" : "bg-white/[0.035] ring-line",
      )}
      aria-live="polite"
    >
      <p className="flex items-center justify-between gap-2 text-xs text-faint">
        {done ? "Status" : "Next step"}
        {mine && <Pill tone="mint">Your turn</Pill>}
      </p>
      <p className="flex items-start gap-2 text-[0.9375rem] leading-snug text-text">
        {done && v.phase !== "cancelled" && <Check size={16} aria-hidden className="mt-0.5 shrink-0 text-mint" />}
        <span>{v.nextAction.text}</span>
      </p>
    </div>
  );
}

function Facts({ v, syncing, error, onRetry }: { v: BountyView; syncing: boolean; error: string | null; onRetry: () => void }) {
  const problems = [v.sync.githubError && !v.rehearsal && `GitHub: ${v.sync.githubError}`, !v.sync.chainOk && `Chain: ${v.sync.chainError}`, error].filter(Boolean) as string[];
  const proof = v.payoutMode === "proof";
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line bg-white/[0.012] px-5 py-3 text-[0.8125rem] text-muted sm:px-7">
      <span className="inline-flex items-center gap-1.5">
        {proof ? <FlaskConical size={14} aria-hidden className="text-faint" /> : <UserCheck size={14} aria-hidden className="text-faint" />}
        {proof ? "Paid when CI proves the work" : "Paid when the maintainer approves"}
      </span>
      {(v.funding.via ?? v.funding.source) === "budget" && (
        <span className="inline-flex items-center gap-1.5">
          <PiggyBank size={14} aria-hidden className="text-faint" />
          {v.funding.via === "budget" ? "Funded from the maintainer's budget" : "Funds from the maintainer's budget"}
        </span>
      )}
      <span className="inline-flex items-center gap-1.5">
        <Clock3 size={14} aria-hidden className="text-faint" />
        Deadline {day(v.expiresAt)}
        {v.phase === "active" && <span className="text-faint">({until(v.expiresAt)})</span>}
      </span>
      <span className={cx("inline-flex items-center gap-1.5 sm:ml-auto", problems.length ? "text-amber" : "text-faint")}>
        <span aria-hidden className={cx("relative inline-flex size-1.5 rounded-full", problems.length ? "bg-amber" : "bg-mint")}>
          {!problems.length && !syncing && <span className="absolute inset-0 rounded-full bg-mint motion-safe:animate-pulse-glow" />}
        </span>
        {syncing ? "Updating…" : problems.length ? `${problems[0]}. Showing the last known state.` : `Live from ${chain.label}`}
        {problems.length > 0 && !syncing && (
          <button className="underline underline-offset-2 hover:text-text" onClick={onRetry}>Retry</button>
        )}
      </span>
    </div>
  );
}

/* ---------------------------------------------------------------------- pieces */

/** GitHub link, or plain text for rehearsal records whose repository only existed in the built-in GitHub. */
function GhLink({ v, href, className, icon, children }: { v: BountyView; href: string; className?: string; icon?: ReactNode; children: ReactNode }) {
  if (v.rehearsal) return <span className={className} title="Demo record from the testnet rehearsal">{children}</span>;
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

/** Quiet disclosure for the technical layer: the plain story stays on top, proofs and hashes one click away. */
function Disclosure({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <details className={cx("group", className)}>
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-md text-xs text-muted transition-colors hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint [&::-webkit-details-marker]:hidden">
        {label}
        <ChevronDown size={13} aria-hidden className="transition-transform duration-200 group-open:rotate-180" />
      </summary>
      <div className="animate-slide-up-fade mt-3">{children}</div>
    </details>
  );
}

/* ---------------------------------------------------------------------- how the money is released */

type StepState = "done" | "ready" | "rejected" | "waiting";
type StepItem = { title: string; share: ShareView; state: StepState; line: ReactNode; evidence?: ReactNode; details?: ReactNode; extra?: ReactNode };

function Steps({ v, tx }: { v: BountyView; tx: ReturnType<typeof useTx> }) {
  const proof = v.payoutMode === "proof";
  const items = proof ? proofSteps(v, tx) : manualSteps(v);
  return (
    <section aria-label={proof ? "CI proof" : "Review evidence"} className="card p-5 sm:p-6">
      <h2 className="text-base font-semibold tracking-[-0.01em] text-text">How the money is released</h2>
      <p className="mt-1 text-[0.8125rem] text-faint">
        {proof ? "Two steps, each paying its own share. A test result decides, not a person." : "Two steps, each paying its own share once the maintainer approves it."}
      </p>
      <ol className="mt-6 grid">
        {items.map((it, i) => (
          <li key={it.share.role} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4">
            <div className="flex flex-col items-center">
              <span
                className={cx(
                  "grid size-8 shrink-0 place-items-center rounded-full text-[0.8125rem] font-semibold",
                  it.state === "done" && "bg-mint text-mint-ink",
                  it.state === "ready" && "bg-blue/15 text-blue ring-1 ring-inset ring-blue/40",
                  it.state === "rejected" && "bg-red/10 text-red ring-1 ring-inset ring-red/40",
                  it.state === "waiting" && "text-faint ring-1 ring-inset ring-white/15",
                )}
                aria-hidden
              >
                {it.state === "done" ? <Check size={15} /> : it.state === "rejected" ? <X size={14} /> : i + 1}
              </span>
              {i < items.length - 1 && <span aria-hidden className={cx("my-1.5 w-px flex-1", it.state === "done" ? "bg-mint/40" : "bg-line")} />}
            </div>
            <div className={cx("min-w-0", i < items.length - 1 && "pb-7")}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h3 className="text-[0.9375rem] font-medium text-text">{it.title}</h3>
                <p className="text-[0.8125rem] text-muted">
                  <Amount units={it.share.amount} />{" "}
                  <span className={cx(it.share.share === "paid" ? "text-mint" : "text-faint")}>
                    {it.share.share === "paid" ? "paid" : it.share.share === "refunded" ? "returned" : it.share.share === "locked" ? "locked" : "not funded"}
                  </span>
                </p>
              </div>
              <div className="mt-1 text-[0.8125rem] leading-relaxed text-muted">{it.line}</div>
              {it.evidence}
              {it.details && <Disclosure label="Details" className="mt-2.5">{it.details}</Disclosure>}
              {it.extra}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

const by = (s: ShareView) => (
  <>
    @{s.login}
    {s.isAgent && (
      <span className="ml-1 inline-flex items-center gap-0.5 text-blue">
        <Bot size={12} aria-hidden /> AI agent
      </span>
    )}
  </>
);

function ResultBox({ ok, label, children }: { ok: boolean; label: string; children: ReactNode }) {
  return (
    <div className={cx("mt-2.5 grid gap-1 rounded-lg px-3 py-2.5 ring-1 ring-inset", ok ? "bg-white/[0.03] ring-line" : "bg-red/[0.06] ring-red/25")}>
      <p className="text-xs text-faint">{label}</p>
      <p className={cx("break-words font-mono text-xs leading-relaxed", ok ? "text-text" : "text-red")}>{children}</p>
    </div>
  );
}

function proofSteps(v: BountyView, tx: ReturnType<typeof useTx>): StepItem[] {
  const spec = v.proofSpec!;
  const steps = [
    { kind: "repro" as const, title: "Reviewer proves the bug", s: v.reviewer },
    { kind: "fix" as const, title: "Developer fixes it", s: v.developer },
  ];
  return steps.map(({ kind, title, s }) => {
    const p = v.proofs.find((x) => x.kind === kind);
    const state: StepState = s.share === "paid" ? "done" : p?.status === "verified" ? "ready" : p?.status === "rejected" ? "rejected" : "waiting";
    const clean = (p?.message ?? "").replace(/\s+/g, " ").trim();
    const line: ReactNode =
      p?.status === "verified" ? (
        <>Done {ago(p.at)} by {by(s)}{s.share !== "paid" && <span className="block">The payout is on its way.</span>}</>
      ) : p?.status === "rejected" ? (
        <>The last attempt by {by(s)} was not accepted<span className="block">They can try again.</span></>
      ) : kind === "repro" ? (
        <>Waiting for {by(s)} to add a test that fails with <code className="font-mono text-xs text-text">{spec.expectedFailure}</code>. That proves the bug exists.</>
      ) : v.pr?.mergedAt ? (
        <>PR #{v.pr.number} is merged. Waiting for CI to run the same test on it.</>
      ) : v.pr ? (
        <>PR #{v.pr.number} is open. Once it merges, the same test must pass.</>
      ) : (
        <>Waiting for {by(s)} to open a fix. The same test must pass after it merges.</>
      );
    const evidence = p ? (
      <ResultBox ok={p.status === "verified"} label={kind === "repro" ? (p.status === "verified" ? "CI result: the test failed as agreed" : "CI result") : p.status === "verified" ? "CI result: the test passes" : "CI result"}>
        {clean}
      </ResultBox>
    ) : undefined;
    const details = p ? (
      <dl className="grid gap-2 rounded-lg bg-white/[0.02] p-3 text-[0.8125rem] ring-1 ring-inset ring-line">
        <Term k="Pull request">
          <GhLink v={v} href={p.prUrl} className="inline-flex items-center gap-1 hover:text-mint" icon={<ExternalLink size={12} aria-hidden />}>#{p.prNumber}</GhLink>
        </Term>
        <Term k="Commit"><span className="font-mono">{p.commitSha.slice(0, 7)}</span></Term>
        <Term k="Ran on">
          {p.runUrl ? (
            <a href={p.runUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-mint">GitHub Actions <ExternalLink size={12} aria-hidden /></a>
          ) : (
            <span className="text-muted">{p.runner === "local-sandbox" ? "Sandboxed test runner" : p.runner}</span>
          )}
        </Term>
        {kind === "fix" && v.pr?.mergedAt && <Term k="Merged"><span>{ago(Date.parse(v.pr.mergedAt) / 1000)}</span></Term>}
        {p.testFileHash && <Term k="Test file hash"><HashText value={p.testFileHash} kind="raw" /></Term>}
        {p.status === "verified" && <Term k="Evidence hash"><HashText value={p.evidenceHash} kind="raw" /></Term>}
        {p.relayTx && <Term k="Payout tx"><HashText value={p.relayTx} /></Term>}
      </dl>
    ) : undefined;
    const extra =
      p?.status === "verified" && p.signature && p.deadline && s.share === "locked" && !s.pendingTx && (!p.relayTx || p.relayError) ? (
        <SubmitProof v={v} tx={tx} kind={kind} s={s} p={p} />
      ) : undefined;
    return { title, share: s, state, line, evidence, details, extra };
  });
}

function SubmitProof({ v, tx, kind, s, p }: { v: BountyView; tx: ReturnType<typeof useTx>; kind: "repro" | "fix"; s: ShareView; p: BountyView["proofs"][number] }) {
  const { wallet } = useApp();
  return (
    <div className="mt-3 grid gap-2 rounded-lg bg-blue/[0.05] p-3 text-[0.8125rem] ring-1 ring-inset ring-blue/20">
      <p className="text-muted">The proof is signed. Anyone can send it to the escrow, and it still pays only @{s.login}.</p>
      {p.relayError && <p className="text-xs text-amber">Automatic sending failed: {p.relayError}</p>}
      {wallet ? (
        <button
          className="btn btn-secondary btn-sm w-fit"
          disabled={tx.state.phase === "wallet" || tx.state.phase === "pending"}
          onClick={() =>
            void tx.run(kind === "repro" ? "Review payout" : "Developer payout", kind === "repro" ? "releaseReview" : "releaseDeveloper", () =>
              wallet.client.writeContract({
                address: chain.escrow!, abi: escrowAbi, functionName: "releaseWithAttestation",
                args: [v.fundingId as Hash, kind === "repro" ? 0 : 1, p.evidenceHash as Hash, BigInt(p.deadline!), p.signature as Hash],
                account: wallet.client.account ?? wallet.address, chain: wallet.client.chain,
              }),
            )
          }
        >
          Submit signed proof
        </button>
      ) : (
        <p className="text-xs text-faint">Connect any wallet to send it.</p>
      )}
    </div>
  );
}

function manualSteps(v: BountyView): StepItem[] {
  const latest = v.reviews[0];
  const rev = v.reviewer, dev = v.developer;
  const review: StepItem = {
    title: "Reviewer reviews the fix",
    share: rev,
    state: rev.share === "paid" ? "done" : latest && !latest.stale && !latest.dismissed ? "ready" : latest?.dismissed ? "rejected" : "waiting",
    line: latest ? (
      <>
        {by(rev)} {latest.outcome === "APPROVED" ? "approved" : "requested changes on"} commit <span className="font-mono">{latest.commitSha.slice(0, 7)}</span>.{" "}
        {rev.share === "paid" ? "The maintainer accepted the review." : latest.dismissed ? "The review was dismissed on GitHub." : latest.stale ? "New commits landed since, so a fresh review is needed." : "Waiting for the maintainer to accept it."}
      </>
    ) : v.pr ? (
      <>Waiting for {by(rev)} to review PR #{v.pr.number}.</>
    ) : (
      <>Waiting for a pull request to review.</>
    ),
    evidence: latest?.summary ? <ResultBox ok label="Review note">{latest.summary}</ResultBox> : undefined,
    details: latest ? (
      <dl className="grid gap-3 rounded-lg bg-white/[0.02] p-3 text-[0.8125rem] ring-1 ring-inset ring-line">
        <div><dt className="text-faint">How it was tested</dt><dd className="mt-0.5 whitespace-pre-wrap text-text">{latest.testSteps}</dd></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><dt className="text-faint">What happened</dt><dd className="mt-0.5 whitespace-pre-wrap text-text">{latest.actualResult}</dd></div>
          <div><dt className="text-faint">What should happen</dt><dd className="mt-0.5 whitespace-pre-wrap text-text">{latest.expectedResult}</dd></div>
        </div>
        <Term k="Evidence hash"><HashText value={latest.evidenceHash} kind="raw" /></Term>
        {!v.rehearsal && (
          <a href={latest.htmlUrl} target="_blank" rel="noreferrer" className="inline-flex w-fit items-center gap-1 text-muted hover:text-mint">
            Open the review on GitHub <ExternalLink size={12} aria-hidden />
          </a>
        )}
      </dl>
    ) : undefined,
  };
  const merge: StepItem = {
    title: "Developer's fix is merged",
    share: dev,
    state: dev.share === "paid" ? "done" : v.pr?.mergedAt ? "ready" : "waiting",
    line: v.pr ? (
      v.pr.mergedAt ? (
        <>PR #{v.pr.number} by {by(dev)} was merged {ago(Date.parse(v.pr.mergedAt) / 1000)}.{dev.share !== "paid" && " Waiting for the maintainer to release the payout."}</>
      ) : (
        <>PR #{v.pr.number} by {by(dev)} is open, targeting <span className="font-mono">{v.pr.baseRef}</span>.</>
      )
    ) : (
      <>Waiting for {by(dev)} to link a pull request.</>
    ),
    details: v.pr ? (
      <dl className="grid gap-2 rounded-lg bg-white/[0.02] p-3 text-[0.8125rem] ring-1 ring-inset ring-line">
        <Term k="Pull request">
          <GhLink v={v} href={v.pr.htmlUrl} className="inline-flex items-center gap-1 hover:text-mint" icon={<ExternalLink size={12} aria-hidden />}>#{v.pr.number} {v.pr.title}</GhLink>
        </Term>
        <Term k="State">{v.pr.mergedAt ? <Pill tone="blue" icon={<GitMerge size={12} aria-hidden />}>Merged</Pill> : <Pill>{v.pr.state === "open" ? "Open" : "Closed"}</Pill>}</Term>
        <Term k="Latest commit"><span className="font-mono">{v.pr.headSha.slice(0, 7)}</span></Term>
        {v.pr.mergeCommitSha && <Term k="Merge commit"><span className="font-mono">{v.pr.mergeCommitSha.slice(0, 7)}</span></Term>}
      </dl>
    ) : undefined,
  };
  return [review, merge];
}

/* ---------------------------------------------------------------------- the deal */

function Deal({ v }: { v: BountyView }) {
  const spec = v.proofSpec;
  const matches = v.onchainTermsHash ? v.onchainTermsHash.toLowerCase() === v.termsHash.toLowerCase() : null;
  const facts: [string, ReactNode][] = [
    ["Split", <span key="s" className="num">{(10000 - v.reviewerBps) / 100} / {v.reviewerBps / 100}</span>],
    ["Deadline", day(v.expiresAt)],
    ["Target branch", <span key="b" className="font-mono">{v.baseBranch}</span>],
    ["Terms", `Version ${v.version}`],
    ...(v.reviewerAgent
      ? ([["Reviewer identity", `ERC-8004 agent #${v.reviewerAgent.agentId}${v.reviewerAgent.minFeedback ? `, ${v.reviewerAgent.minFeedback}+ ratings` : ""}`]] as [string, ReactNode][])
      : []),
  ];
  return (
    <section aria-labelledby="deal-h" className="card p-5 sm:p-6">
      <h2 id="deal-h" className="text-base font-semibold tracking-[-0.01em] text-text">The deal</h2>
      <p className="mt-1 text-[0.8125rem] text-faint">
        {v.status === "draft" ? "The developer and the reviewer accept this before any money is locked." : "Accepted by everyone before the money was locked. It can no longer change."}
      </p>

      <div className="mt-5 rounded-xl bg-white/[0.03] p-4 ring-1 ring-inset ring-line">
        <p className="text-xs text-faint">The work is done when</p>
        <p className="mt-1.5 whitespace-pre-wrap text-[0.9375rem] leading-relaxed text-text">{v.acceptanceCriteria}</p>
        {spec && (
          <p className="mt-3 border-t border-line pt-3 text-[0.8125rem] leading-relaxed text-muted">
            The proof is a test: <span className="text-text">&ldquo;{spec.testName}&rdquo;</span> must fail with{" "}
            <code className="font-mono text-xs text-text">{spec.expectedFailure}</code> before the fix, and pass after it.
          </p>
        )}
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
        {facts.map(([k, val]) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs text-faint">{k}</dt>
            <dd className="mt-1 truncate text-[0.9375rem] text-text">{val}</dd>
          </div>
        ))}
      </dl>

      <Disclosure label="Technical details" className="mt-5 border-t border-line pt-4">
        <dl className="grid gap-2 text-[0.8125rem]">
          {spec && (
            <>
              <Term k="Test file"><span className="font-mono text-xs">{spec.testPath}</span></Term>
              <Term k="Attestor"><HashText value={spec.attestor} kind="address" />{v.attestor.isBountwin && <span className="text-xs text-faint">this server</span>}</Term>
            </>
          )}
          <Term k="Terms hash"><HashText value={v.termsHash} kind="raw" /></Term>
          {matches !== null && (
            <Term k="Matches the contract">
              {matches ? (
                <span className="inline-flex items-center gap-1 text-mint"><Check size={13} aria-hidden /> Yes</span>
              ) : (
                <span className="inline-flex items-center gap-1 text-red"><X size={13} aria-hidden /> No</span>
              )}
            </Term>
          )}
          <Term k="Escrow ID"><HashText value={v.fundingId} kind="raw" /></Term>
        </dl>
        <p className="mt-4 text-[0.8125rem] leading-relaxed text-muted">
          {v.payoutMode === "proof"
            ? "Why this is safe: the escrow cannot read GitHub. CI produces the result, the attestor chosen at funding signs it, and the contract checks that signature. It pays only the stored recipient, once per share, before the deadline. The attestor can never be a recipient."
            : "Why this is safe: Bountwin checks the PR and the review, and the maintainer signs each payout. The contract fixes who is paid, how much, once per share, and refunds the funder after the deadline."}
        </p>
      </Disclosure>
    </section>
  );
}

/* ---------------------------------------------------------------------- receipts and activity */

const RECEIPT: Record<string, { label: string; icon: ReactNode }> = {
  approve: { label: "Spending approved", icon: <Check size={13} aria-hidden /> },
  fund: { label: "Money locked in escrow", icon: <Lock size={12} aria-hidden /> },
  releaseReview: { label: "Reviewer paid", icon: <Check size={13} aria-hidden /> },
  releaseDeveloper: { label: "Developer paid", icon: <Check size={13} aria-hidden /> },
  refund: { label: "Returned to funder", icon: <Undo2 size={12} aria-hidden /> },
};

function Receipts({ v }: { v: BountyView }) {
  const amountOf = (kind: string) =>
    kind === "fund" ? v.totalUnits : kind === "releaseReview" ? v.reviewer.amount : kind === "releaseDeveloper" ? v.developer.amount : kind === "refund" ? v.totals.refunded : null;
  const rows = [...v.txs].reverse();
  return (
    <section aria-label="Receipts" className="card p-5">
      <h2 className="text-sm font-semibold text-text">Receipts</h2>
      <p className="mt-0.5 text-xs text-faint">Every time money moved, on {chain.label}.</p>
      {rows.length ? (
        <ul className="mt-4 grid gap-3">
          {rows.map((t) => {
            const r = RECEIPT[t.kind];
            const amt = amountOf(t.kind);
            const href = explorerTx(t.hash);
            return (
              <li key={t.hash} className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-3 text-[0.8125rem]">
                <span
                  aria-hidden
                  className={cx(
                    "grid size-7 place-items-center rounded-full",
                    t.status === "confirmed" ? "bg-mint/10 text-mint" : t.status === "pending" ? "bg-amber/10 text-amber" : "bg-red/10 text-red",
                  )}
                >
                  {t.status === "pending" ? <Clock3 size={13} /> : t.status === "failed" ? <CircleAlert size={13} /> : r.icon}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-text">{r.label}</p>
                  <p className="truncate text-xs text-faint">
                    {t.status === "pending" ? "Waiting for confirmation" : t.status === "failed" ? "Failed" : ago(t.at)}
                    {amt && t.kind !== "approve" && <> · <Amount units={amt} /></>}
                  </p>
                  {t.error && <p className="mt-0.5 text-xs text-red">{t.error}</p>}
                </div>
                {href ? (
                  <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-xs text-muted hover:text-mint" aria-label={`${r.label}: open the transaction in the explorer`}>
                    View <ArrowUpRight size={12} aria-hidden />
                  </a>
                ) : (
                  <span className="font-mono text-xs text-faint">{shortHex(t.hash)}</span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-4 text-[0.8125rem] text-faint">No money has moved yet.</p>
      )}
    </section>
  );
}

function Activity({ v }: { v: BountyView }) {
  const [open, setOpen] = useState(false);
  const list = open ? v.activity : v.activity.slice(0, 5);
  return (
    <section aria-label="Activity" className="card p-5">
      <h2 className="text-sm font-semibold text-text">Activity</h2>
      <ol className="relative mt-4 grid gap-3.5 text-[0.8125rem]">
        {list.map((a, i) => (
          <li key={i} className="grid grid-cols-[0.75rem_minmax(0,1fr)] gap-3">
            <span aria-hidden className={cx("mt-1.5 size-1.5 rounded-full", i === 0 ? "bg-mint" : "bg-white/25")} />
            <div className="min-w-0">
              <p className="text-text">
                {a.message}
                {a.ref?.startsWith("0x") && explorerTx(a.ref) && (
                  <a href={explorerTx(a.ref)!} target="_blank" rel="noreferrer" className="ml-1.5 inline-flex items-center text-muted hover:text-mint" aria-label="Open the transaction in the explorer">
                    <ArrowUpRight size={12} aria-hidden />
                  </a>
                )}
              </p>
              <p className="mt-0.5 text-xs text-faint">
                {a.actor ? `@${a.actor}, ` : ""}
                <time dateTime={new Date(a.at * 1000).toISOString()}>{ago(a.at)}</time>
              </p>
            </div>
          </li>
        ))}
      </ol>
      {v.activity.length > 5 && (
        <button className="mt-4 inline-flex items-center gap-1 text-xs text-muted hover:text-text" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? "Show less" : `Show all ${v.activity.length} updates`}
          <ChevronDown size={13} aria-hidden className={cx("transition-transform", open && "rotate-180")} />
        </button>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------------- ERC-8004 reviewer identity */

function AgentBadge({ a }: { a: NonNullable<BountyView["reviewerAgent"]> }) {
  const href = a.registrationTx ? explorerTx(a.registrationTx) : a.registry ? explorerAddress(a.registry) : null;
  const label = (
    <>
      <ShieldCheck size={11} aria-hidden /> ERC-8004 #{a.agentId}
      {a.feedback.count > 0 && <span className="text-faint"> · {a.feedback.count} rating{a.feedback.count === 1 ? "" : "s"}{a.feedback.average !== null && `, avg ${a.feedback.average}`}</span>}
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" title={a.ownsReviewerWallet ? "Registered agent, owned by the reviewer wallet" : "This agent is not owned by the reviewer wallet"} className={cx("mt-0.5 flex items-center gap-1 text-[0.6875rem] hover:underline", a.ownsReviewerWallet ? "text-mint" : "text-amber")}>
      {label}
    </a>
  ) : (
    <p className={cx("mt-0.5 flex items-center gap-1 text-[0.6875rem]", a.ownsReviewerWallet ? "text-mint" : "text-amber")}>{label}</p>
  );
}

function AgentPanel({ v, refresh }: { v: BountyView; refresh: () => Promise<void> }) {
  const a = v.reviewerAgent!;
  // A rating is not a bounty payment, so it is not recorded with the bounty's receipts.
  const tx = useWalletTx(refresh);
  const { wallet, issueFor } = useApp();
  const [score, setScore] = useState(90);
  const repro = v.proofs.find((p) => p.kind === "repro" && p.status === "verified");
  const regHref = a.registrationTx ? explorerTx(a.registrationTx) : null;
  return (
    <section aria-label="Agent identity" className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-semibold tracking-[-0.01em] text-text">
            <ShieldCheck size={16} aria-hidden className="text-faint" /> The reviewer&apos;s on-chain identity
          </h2>
          <p className="mt-1 max-w-[40rem] text-[0.8125rem] leading-relaxed text-faint">
            @{v.reviewer.login} is ERC-8004 agent #{a.agentId}{a.name ? ` (${a.name})` : ""}. Its track record is public: every maintainer who worked with it can leave a rating, and nobody can rate their own agent.
          </p>
        </div>
        <Pill tone={a.ownsReviewerWallet ? "mint" : "amber"}>{a.ownsReviewerWallet ? "Owned by the reviewer wallet" : "Owner differs from the reviewer wallet"}</Pill>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
        <div><dt className="text-xs text-faint">Bountwin ratings</dt><dd className="mt-1 text-[0.9375rem] text-text"><span className="num">{a.feedback.count}</span></dd></div>
        <div><dt className="text-xs text-faint">Average</dt><dd className="mt-1 text-[0.9375rem] text-text">{a.feedback.average !== null ? <span className="num">{a.feedback.average} / 100</span> : "None yet"}</dd></div>
        <div><dt className="text-xs text-faint">Required by these terms</dt><dd className="mt-1 text-[0.9375rem] text-text">{a.minFeedback ? `${a.minFeedback}+ ratings` : "Open to new agents"}</dd></div>
        <div>
          <dt className="text-xs text-faint">Registered</dt>
          <dd className="mt-1 text-[0.9375rem] text-text">
            {regHref ? <a href={regHref} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 hover:text-mint">View tx <ArrowUpRight size={12} aria-hidden /></a> : a.registry ? <span className="font-mono text-xs">{shortHex(a.registry)}</span> : "—"}
          </dd>
        </div>
      </dl>
      <div className="mt-4"><TxBanner state={tx.state} onClose={tx.reset} /></div>
      {a.ratedByMaintainer ? (
        <p className="mt-5 flex items-center gap-2 border-t border-line pt-4 text-[0.8125rem] text-muted">
          <Check size={14} aria-hidden className="text-mint" /> You rated this agent {a.ratedByMaintainer.value !== null ? `${a.ratedByMaintainer.value} / 100` : ""} for this bounty.
          {explorerTx(a.ratedByMaintainer.tx) && <a href={explorerTx(a.ratedByMaintainer.tx)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-muted hover:text-mint">View tx <ArrowUpRight size={12} aria-hidden /></a>}
        </p>
      ) : a.canRate && v.reviewer.share === "paid" && a.reputation ? (
        <div className="mt-5 grid gap-3 border-t border-line pt-4">
          <p className="text-sm font-medium text-text">Rate the agent&apos;s work on this bounty</p>
          <p className="text-[0.8125rem] text-muted">Your rating is written to the ERC-8004 Reputation Registry from your wallet, tagged with this bounty and the reproduction&apos;s evidence hash. Other maintainers see it before they hire this agent.</p>
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="agent-score" className="sr-only">Score out of 100</label>
            <input id="agent-score" type="range" min={0} max={100} step={5} value={score} onChange={(e) => setScore(Number(e.target.value))} className="w-48 accent-[var(--color-mint)]" />
            <span className="num w-16 text-[0.9375rem] text-text">{score} / 100</span>
            <WalletGate issue={issueFor(v.maintainer.address)}>
              <button
                className="btn btn-primary btn-sm"
                disabled={tx.state.phase === "wallet" || tx.state.phase === "pending"}
                onClick={() =>
                  void tx.run("Rating", () =>
                    wallet!.client.writeContract({
                      address: a.reputation as Hash, abi: reputationAbi, functionName: "giveFeedback",
                      args: [BigInt(a.agentId), BigInt(score), 0, a.tag, bountyFeedbackTag(chain.id, v.id), "", "", (repro?.evidenceHash ?? `0x${"0".repeat(64)}`) as Hash],
                      account: wallet!.client.account ?? wallet!.address, chain: wallet!.client.chain,
                    }),
                  )
                }
              >
                <Star size={14} aria-hidden /> Rate agent
              </button>
            </WalletGate>
          </div>
        </div>
      ) : null}
    </section>
  );
}

/* ---------------------------------------------------------------------- actions */

function ActionBox({ title, children, tone }: { title: string; children: ReactNode; tone?: "mint" }) {
  return (
    <section
      className={cx(
        "card grid gap-4 p-5 sm:p-6",
        tone === "mint" && "bg-mint/[0.035] shadow-[inset_0_0_0_1px_rgb(131_233_188/0.3),0_18px_40px_-24px_rgb(0_0_0/0.6)]",
      )}
      aria-label={title}
    >
      <h2 className="flex items-center gap-2 text-base font-semibold tracking-[-0.01em] text-text">
        {tone === "mint" && <span aria-hidden className="size-2 rounded-full bg-mint" />}
        {title}
      </h2>
      {children}
    </section>
  );
}

export function TxBanner({ state, onClose }: { state: TxState; onClose: () => void }) {
  if (state.phase === "idle") return null;
  const link = "hash" in state && state.hash ? <HashText value={state.hash} /> : null;
  if (state.phase === "wallet") return <Callout tone="blue" title={`${state.label}: confirm in your wallet`}>Nothing is sent until you approve it.</Callout>;
  if (state.phase === "pending") return <Callout tone="amber" title={`${state.label}: pending`} action={link}>Sent. Waiting for the receipt before marking anything as paid.</Callout>;
  if (state.phase === "confirmed") return <Callout tone="mint" title={`${state.label}: confirmed`} action={<span className="flex items-center gap-2">{link}<button className="btn btn-ghost btn-sm" onClick={onClose}>Dismiss</button></span>} />;
  return <Callout tone="red" title={`${state.label} failed`} action={<span className="flex items-center gap-2">{link}<button className="btn btn-ghost btn-sm" onClick={onClose}>Dismiss</button></span>}>{state.error}</Callout>;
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
  if (v.phase === "expired" && v.funding.via === "budget" && v.funding.budget) {
    const issue = issueFor();
    boxes.push(
      <ActionBox key="refund" title="Return the unpaid shares to the budget">
        <p className="text-[0.8125rem] text-muted">
          <Amount units={v.totals.locked} /> goes back to the maintainer&apos;s BountwinBudget balance, where they can reuse or withdraw it. Anyone can trigger it; the destination is fixed by the contracts.
        </p>
        <WalletGate issue={issue && issue.kind !== "bind" ? issue : null}>
          <button
            className="btn btn-primary w-fit"
            disabled={txBusy}
            onClick={() => tx.run("Refund", "refund", () => wallet!.client.writeContract({ address: v.funding.budget as Hash, abi: budgetAbi, functionName: "reclaimExpired", args: [v.fundingId as Hash], account: wallet!.client.account ?? wallet!.address, chain: wallet!.client.chain }))}
          >
            <Undo2 size={15} aria-hidden /> Return {formatAmount(BigInt(v.totals.locked))} tUSD8 to the budget
          </button>
        </WalletGate>
      </ActionBox>,
    );
  } else if (v.phase === "expired") {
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

  if (isM && v.status === "draft" && v.funding.source === "budget") {
    const ready = v.phase === "ready";
    boxes.push(
      <ActionBox key="fund" title={ready ? "Funding from your budget" : "Draft terms"} tone={ready ? "mint" : undefined}>
        <p className="text-[0.8125rem] text-muted">
          {ready
            ? "Both contributors accepted. The Bountwin keeper funds this bounty from your budget; no signature from you is needed."
            : `This bounty funds from your budget. As soon as @${v.developer.login} and @${v.reviewer.login} accept terms v${v.version}, the Bountwin keeper locks it in the escrow.`}
        </p>
        {v.funding.budgetError && (
          <Callout tone="amber" title="The keeper could not fund it yet" action={<Link href="/app/budget" className="btn btn-secondary btn-sm">Open Budget</Link>}>
            {v.funding.budgetError}
          </Callout>
        )}
        <div className="flex flex-wrap gap-2">
          {ready && (
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => call(() => api(`/api/bounties/${v.id}/fundBudget`, { body: {} }))}>
              <RefreshCw size={13} aria-hidden /> Try funding from the budget now
            </button>
          )}
          <Link href={`/app/bounties/new?edit=${v.id}`} className="btn btn-secondary btn-sm"><Pencil size={13} aria-hidden /> Edit draft</Link>
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => confirm("Cancel this draft? Nothing has been funded.") && call(() => api(`/api/bounties/${v.id}`, { method: "DELETE" }))}>
            Cancel draft
          </button>
          <CopyButton value={`/app/bounties/${v.id}`} label="Copy link" />
        </div>
      </ActionBox>,
    );
  }

  if (isM && v.status === "draft" && v.funding.source !== "budget") {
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
