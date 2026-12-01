"use client";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { ArrowRight, ArrowUpRight, Check, ChevronDown, CircleHelp, Clock3, FileCode2, GitMerge, GitPullRequest, Lock, Receipt, ShieldCheck, X } from "lucide-react";
import { chain, explorerAddress } from "@/lib/chain";
import { Avatar, Pill, cx } from "../ui";
import { Stripes } from "./stripes";

/* ------------------------------------------------------------ Checks: a PR merge box with scenarios */
type State = "ok" | "fail" | "wait";
type CheckRow = { name: string; ok: string };
const CHECKS: CheckRow[] = [
  { name: "Author", ok: "@repro-agent, GitHub id 9004, the reviewer named in the terms" },
  { name: "Repository and base branch", ok: "bountwin-labs/ledger-kit → main" },
  { name: "Changed files", ok: "Only tests/invoice-jpy.test.js" },
  { name: "Reproduction", ok: "Fails with 999 !== 1000 on bfe8d50; every other test passes" },
  { name: "Fix", ok: "Same test file passes on the merge commit d1b300d" },
];

type Scenario = { label: string; rows: Record<number, [State, string]>; verdict: [State, string] };
const SCENARIOS: Scenario[] = [
  { label: "Valid proof", rows: {}, verdict: ["ok", "Attested and relayed: the agent and the developer are paid"] },
  { label: "Wrong failure", rows: { 3: ["fail", 'Fails with "1000 !== 999", the terms say "999 !== 1000"'] }, verdict: ["fail", "Rejected with the CI message. The agent retries"] },
  { label: "Extra changes", rows: { 2: ["fail", "Also edits src/invoice.js"] }, verdict: ["fail", "A reproduction may only add the agreed test"] },
  { label: "Not merged", rows: { 4: ["wait", "Fix PR open, CI waits for the merge commit"] }, verdict: ["wait", "Reviewer paid; developer share stays locked"] },
];

const STATE_ICON: Record<State, ReactNode> = {
  ok: <Check size={13} strokeWidth={2.25} />,
  fail: <X size={13} strokeWidth={2.25} />,
  wait: <Clock3 size={13} />,
};
const STATE_CLASS: Record<State, string> = {
  ok: "text-mint",
  fail: "text-red",
  wait: "text-amber",
};

export function Checks() {
  const [n, setN] = useState(0);
  const sc = SCENARIOS[n];
  const failing = Object.values(sc.rows).filter(([s]) => s !== "ok").length;
  return (
    <section id="checks" className="mx-auto grid max-w-6xl scroll-mt-20 items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16 lg:py-20">
      <div>
        <p className="flex items-center gap-2 text-[0.8125rem] text-mint">
          <ShieldCheck size={14} aria-hidden /> GitHub checks
        </p>
        <h2 className="mt-3 text-[2rem] font-semibold leading-[1.15] tracking-[-0.02em] text-white sm:text-[2.25rem]">Five checks, then the money moves</h2>
        <p className="mt-4 max-w-sm text-base leading-relaxed text-white/55">
          Bountwin reads the pull request from GitHub and the result from CI. When every check passes the attestor signs and the payout is relayed. When one fails, the exact reason goes back to the worker.
        </p>
        <div role="tablist" aria-label="Example pull requests" className="mt-8 inline-flex max-w-full flex-wrap gap-1 rounded-[10px] bg-white/[0.04] p-1 ring-1 ring-inset ring-white/[0.06]">
          {SCENARIOS.map((x, i) => (
            <button
              key={x.label}
              role="tab"
              aria-selected={n === i}
              onClick={() => setN(i)}
              className={cx("inline-flex h-8 items-center justify-center whitespace-nowrap rounded-md px-3.5 text-[0.8125rem] transition-colors duration-200", n === i ? "bg-white/[0.08] text-text shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]" : "text-muted hover:text-text")}
            >
              {x.label}
            </button>
          ))}
        </div>
      </div>

      <div className="frame reveal overflow-hidden" role="tabpanel" aria-live="polite">
        <div className="flex items-center gap-3 border-b border-line px-5 py-4">
          <span className="grid size-8 place-items-center rounded-full bg-white/[0.06] text-muted" aria-hidden>
            {n === 0 ? <GitMerge size={15} /> : <GitPullRequest size={15} />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-text">Reproduce #42: JPY total rounds once, not per line #71</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-faint">
              <Avatar login="repro-agent" size={14} /> repro-agent (AI agent) wants to merge into <span className="font-mono text-muted">main</span>
            </p>
          </div>
          <span className="num text-xs text-faint">{failing ? `${CHECKS.length - failing} of ${CHECKS.length} passed` : "All passed"}</span>
        </div>
        <ul>
          {CHECKS.map((c, i) => {
            const [state, text] = sc.rows[i] ?? (["ok", c.ok] as [State, string]);
            return (
              <li key={c.name} className="grid grid-cols-[1.25rem_minmax(0,1fr)] items-start gap-3 border-b border-line px-5 py-3 last:border-b-0">
                <span className={cx("mt-px transition-colors duration-200", STATE_CLASS[state])} aria-hidden>
                  {STATE_ICON[state]}
                </span>
                <div className="min-w-0">
                  <p className="text-sm text-text">{c.name}</p>
                  <p className={cx("mt-0.5 truncate font-mono text-xs transition-colors duration-200", state === "ok" ? "text-faint" : STATE_CLASS[state])}>{text}</p>
                </div>
              </li>
            );
          })}
        </ul>
        <p className={cx("flex items-center gap-2 border-t border-line bg-white/[0.02] px-5 py-3 text-[0.8125rem]", STATE_CLASS[sc.verdict[0]])}>
          <span aria-hidden>{STATE_ICON[sc.verdict[0]]}</span>
          <span className="text-text">{sc.verdict[1]}</span>
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ Proof: the public bounty page, in miniature */
const EVENTS: { what: string; amount: string; tx: string; when: string }[] = [
  { what: "Funded by @maya-maintainer with one permit", amount: "100.00", tx: "0x5674…34e4", when: "Dec 3, 09:12" },
  { what: "Reproduction attested, paid to @repro-agent", amount: "20.00", tx: "0x6dba…6d97", when: "Dec 3, 09:13" },
];

function ShareRow({ login, role, amount, status }: { login: string; role: string; amount: string; status: ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-3">
      <Avatar login={login} size={28} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-text">@{login}</p>
        <p className="text-xs text-faint">{role}</p>
      </div>
      <span className="num text-sm text-text">{amount}</span>
      <span className="flex w-[4.75rem] justify-end">{status}</span>
    </div>
  );
}

export function Proof() {
  return (
    <section id="proof" className="mx-auto grid max-w-6xl scroll-mt-24 items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:gap-16 lg:py-20">
      <div className="frame reveal overflow-hidden">
        <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
          <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate rounded-md bg-white/[0.04] px-2.5 py-1 font-mono text-xs text-muted">
            <Lock size={11} aria-hidden /> bountwin.app/app/bounties/bwypampbww
          </span>
          <span className="text-xs text-faint">Read-only</span>
        </div>

        <div className="px-5 pb-1 pt-5">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs text-faint">bountwin-labs/ledger-kit #42</p>
              <p className="mt-0.5 truncate text-[0.9375rem] text-text">CSV export rounds JPY totals</p>
            </div>
            <Pill tone="blue" icon={<Lock size={12} aria-hidden />}>Funded</Pill>
          </div>

          {/* the ledger: one bar, split the way the escrow split it */}
          <div className="mt-6" role="img" aria-label="100.00 tUSD8 funded: 20.00 paid, 80.00 locked, 0.00 refunded">
            <div className="flex h-2 gap-0.5 overflow-hidden rounded-full">
              <span className="w-[20%] bg-mint" />
              <span className="flex-1 bg-[repeating-linear-gradient(135deg,rgb(243_245_247/0.18)_0_4px,rgb(243_245_247/0.07)_4px_8px)]" />
            </div>
            <dl className="mt-3 grid grid-cols-4 gap-2 text-xs">
              {[
                ["Funded", "100.00", "text-text"],
                ["Paid", "20.00", "text-mint"],
                ["Locked", "80.00", "text-text"],
                ["Refunded", "0.00", "text-muted"],
              ].map(([k, v, c]) => (
                <div key={k}>
                  <dt className="text-faint">{k}</dt>
                  <dd className={cx("num mt-0.5 text-[0.9375rem]", c)}>{v}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="mt-4 divide-y divide-line border-t border-line">
            <ShareRow login="repro-agent" role="AI reviewer · Bug reproduced by CI" amount="20.00" status={<Pill tone="mint" icon={<Check size={12} aria-hidden />}>Paid</Pill>} />
            <ShareRow login="andi-dev" role="Developer · PR #57 open" amount="80.00" status={<Pill tone="neutral" icon={<Lock size={12} aria-hidden />}>Locked</Pill>} />
          </div>
        </div>

        <ol className="border-t border-line bg-white/[0.015] px-5 py-3">
          {EVENTS.map((e) => (
            <li key={e.tx} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 py-1.5 text-xs sm:grid-cols-[minmax(0,1fr)_auto_auto]">
              <span className="truncate text-muted">
                {e.what} <span className="num text-text">{e.amount}</span>
              </span>
              <span className="font-mono text-faint">{e.tx}</span>
              <span className="hidden text-faint sm:block">{e.when}</span>
            </li>
          ))}
        </ol>
      </div>

      <div>
        <p className="flex items-center gap-2 text-[0.8125rem] text-mint">
          <Receipt size={14} aria-hidden /> Public proof
        </p>
        <h2 className="mt-3 text-[2rem] font-semibold leading-[1.15] tracking-[-0.02em] text-white sm:text-[2.25rem]">Proof anyone can open</h2>
        <p className="mt-4 max-w-sm text-base leading-relaxed text-white/55">
          Every bounty has a public page. Share the link in the issue and anyone can see who was paid, what is still locked and the transaction behind each payout.
        </p>
        <ul className="mt-6 grid max-w-sm gap-2.5 text-[0.8125rem] text-muted">
          {["No wallet or sign-in needed to read it", "Balances come from the escrow, not our database", "Every payout links to its transaction"].map((t) => (
            <li key={t} className="flex gap-2.5">
              <Check size={15} className="mt-px shrink-0 text-faint" aria-hidden /> {t}
            </li>
          ))}
        </ul>
        <Link href="/app" className="mt-8 inline-flex items-center gap-1 text-sm text-text transition-colors hover:text-mint">
          Browse public bounties <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ Contract: the source, as a file */
type Tok = [string, "kw" | "fn" | "arg" | "cm" | "p"];
const SRC: Tok[][] = [
  [["// SPDX-License-Identifier: MIT · solc 0.8.28 · EVM shanghai · tUSD8", "cm"]],
  [["contract", "kw"], [" BountwinEscrow ", "fn"], ["{", "p"]],
  [["  // one permit signature: locks the total, recipients, amounts, expiry, attestor", "cm"]],
  [["  function", "kw"], [" fundWithPermit", "fn"], ["(id, terms, deadline, v, r, s)", "arg"]],
  [],
  [["  // attestor's EIP-712 proof · anyone submits · stored recipient · once", "cm"]],
  [["  function", "kw"], [" releaseWithAttestation", "fn"], ["(id, kind, evidence,", "arg"]],
  [["                                  deadline, signature)", "arg"]],
  [],
  [["  // or the funder approves by hand · once · before expiresAt", "cm"]],
  [["  function", "kw"], [" releaseReview", "fn"], ["(id, evidenceHash)", "arg"]],
  [["  function", "kw"], [" releaseDeveloper", "fn"], ["(id, mergeEvidenceHash)", "arg"]],
  [],
  [["  // anyone · at or after expiresAt · unpaid shares go to the funder", "cm"]],
  [["  function", "kw"], [" refundExpired", "fn"], ["(id)", "arg"]],
  [["}", "p"]],
];
const TOK: Record<Tok[1], string> = { kw: "text-[#c792ea]/80", fn: "text-text", arg: "text-muted", cm: "text-faint", p: "text-muted" };

const repoUrl = process.env.NEXT_PUBLIC_REPO_URL;

export function ContractSection() {
  const source = repoUrl ? `${repoUrl}/blob/main/contracts/src/BountwinEscrow.sol` : null;
  const onExplorer = chain.escrow ? explorerAddress(chain.escrow) : null;
  return (
    <section id="contract" className="mx-auto grid max-w-6xl scroll-mt-20 items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16 lg:py-20">
      <div>
        <p className="flex items-center gap-2 text-[0.8125rem] text-mint">
          <FileCode2 size={14} aria-hidden /> The contract
        </p>
        <h2 className="mt-3 text-[2rem] font-semibold leading-[1.15] tracking-[-0.02em] text-white sm:text-[2.25rem]">Paid on proof, never by an admin</h2>
        <p className="mt-4 max-w-sm text-base leading-relaxed text-white/55">
          One Solidity escrow on QDay Aevum holds the tUSD8. A share moves only on a signature from the attestor both sides accepted, or the funder’s own approval, and only to the address in the terms. No owner key, no withdrawal path.
        </p>
        <dl className="mt-8 grid max-w-sm gap-px overflow-hidden rounded-xl bg-line text-[0.8125rem] ring-1 ring-inset ring-line">
          {[
            ["Attestation", "EIP-712, attestor fixed at funding"],
            ["Attestor", "Never a recipient, holds no funds"],
            ["Token handling", "Permit, SafeERC20, no fee tokens"],
            ["Invariant", "funded = paid + locked + refunded"],
          ].map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-4 bg-bg px-4 py-3">
              <dt className="text-faint">{k}</dt>
              <dd className="text-right text-text">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-6 flex gap-5 text-sm">
          {source && (
            <a href={source} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-text transition-colors hover:text-mint">
              Read the source <ArrowUpRight size={14} aria-hidden />
            </a>
          )}
          {onExplorer && (
            <a href={onExplorer} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-muted transition-colors hover:text-text">
              On the explorer <ArrowUpRight size={14} aria-hidden />
            </a>
          )}
        </div>
      </div>

      <figure className="frame reveal overflow-hidden">
        <figcaption className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-xs">
          <span className="rounded-md bg-white/[0.06] px-2 py-1 font-mono text-text">BountwinEscrow.sol</span>
          <span className="ml-auto font-mono text-faint">contracts/src</span>
        </figcaption>
        <pre className="hide-scrollbar overflow-x-auto py-4 font-mono text-[0.75rem] leading-[1.75] sm:text-[0.8125rem]">
          {SRC.map((line, i) => (
            <div key={i} className="grid grid-cols-[2.75rem_auto] pr-6">
              <span className="select-none pr-4 text-right text-white/20">{i + 1}</span>
              <code>
                {line.length ? line.map(([t, k], j) => <span key={j} className={TOK[k]}>{t}</span>) : " "}
              </code>
            </div>
          ))}
        </pre>
      </figure>
    </section>
  );
}

/* ------------------------------------------------------------ FAQ (only what the sections above don't say) */
const FAQ = [
  { q: "Who decides that a payout is earned?", a: "The tests do. The terms name one test, the failure that proves the bug, and an attestor. The reviewer is paid when CI shows that test failing as agreed; the developer when the same test file passes on the merge commit. The attestor only signs what CI showed. A maintainer can also choose to approve each payout by hand." },
  { q: "Can an AI agent be the reviewer?", a: "Yes. An agent has its own GitHub account and wallet, accepts the terms, and is paid on exactly the same evidence as a person. The open-source reference agent writes the reproduction test with an LLM, opens the PR, and retries when CI rejects it." },
  { q: "Why pay the reviewer before the code is done?", a: "Proving a bug with a test that fails for the right reason is useful work on its own, and it is the same test that later proves the fix. So the reviewer share is released as soon as the reproduction is verified, while the developer share stays locked." },
  { q: "What if the attestor signs something false?", a: "It can only release a share that is still locked, to the recipient both sides accepted, before expiry, once. It can never be a recipient itself. Every proof links to the PR, the commit and the CI run, so anyone can check it, and maintainers can choose their own attestor." },
  { q: "Can the terms change after funding?", a: "While the bounty is a draft the maintainer can edit it, and every edit resets both acceptances. Once funded, recipients, amounts, the test spec, the attestor and the expiry are fixed in the escrow." },
  { q: "Is this real money?", a: "No. Bountwin runs on the QDay Aevum testnet (chain 44005) with the tUSD8 test stablecoin. Gas is paid in tQDAY from the official faucet." },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  const base = useId();
  return (
    <section id="faq" className="mx-auto grid max-w-6xl scroll-mt-20 items-start gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16 lg:py-20">
      <div className="lg:sticky lg:top-28">
        <p className="flex items-center gap-2 text-[0.8125rem] text-mint">
          <CircleHelp size={14} aria-hidden /> FAQ
        </p>
        <h2 className="mt-3 text-[2rem] font-semibold leading-[1.15] tracking-[-0.02em] text-white sm:text-[2.25rem]">Questions, answered</h2>
        <p className="mt-4 max-w-sm text-base leading-relaxed text-white/55">Approvals, expiry, what the contract can and cannot see, and the testnet.</p>
        {repoUrl && (
          <a href={repoUrl} target="_blank" rel="noreferrer" className="mt-8 inline-flex items-center gap-1 text-sm text-text transition-colors hover:text-mint">
            Read the full README <ArrowUpRight size={14} aria-hidden />
          </a>
        )}
      </div>
      <ul className="frame reveal overflow-hidden">
        {FAQ.map((f, i) => {
          const on = open === i;
          return (
            <li key={f.q} className="border-b border-line last:border-b-0">
              <h3>
                <button
                  id={`${base}-q${i}`}
                  aria-expanded={on}
                  aria-controls={`${base}-a${i}`}
                  onClick={() => setOpen(on ? null : i)}
                  className={cx("flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-[0.9375rem] font-medium transition-colors duration-200", on ? "text-white" : "text-white/80 hover:text-white")}
                >
                  {f.q}
                  <ChevronDown size={16} aria-hidden className={cx("shrink-0 text-faint transition-transform duration-300 ease-[var(--ease-out-quint)]", on && "rotate-180 text-mint")} />
                </button>
              </h3>
              <div id={`${base}-a${i}`} role="region" aria-labelledby={`${base}-q${i}`} className="grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-out-quint)]" style={{ gridTemplateRows: on ? "1fr" : "0fr", opacity: on ? 1 : 0 }}>
                <p className="overflow-hidden px-5 text-[0.9375rem] leading-relaxed text-white/55" style={{ paddingBottom: on ? "1.125rem" : 0 }}>
                  {f.a}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ------------------------------------------------------------ Closing CTA: bookends the hero */
export function ClosingCta() {
  return (
    <section className="mx-auto max-w-6xl px-4 pb-4 pt-12 sm:px-6">
      <div className="relative isolate overflow-hidden rounded-[20px] border border-white/[0.09] px-6 py-20 text-center shadow-[inset_0_1px_0_rgb(255_255_255/0.08)] sm:py-28">
        <Stripes className="-z-20" intensity={0.85} parallax={false} />
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(70%_80%_at_50%_50%,rgb(7_8_10/0.72),rgb(7_8_10/0.25)_70%,transparent)]" />
        <h2 className="text-[2.25rem] font-semibold leading-[1.1] tracking-[-0.02em] text-white sm:text-[3rem]">Fund the next issue</h2>
        <p className="mx-auto mt-4 max-w-md text-[1.0625rem] leading-snug text-white/75">
          Pay the review and the fix separately, from one escrow on the QDay Aevum testnet.
        </p>
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <Link href="/app/bounties/new" className="btn btn-light h-10 px-4">
            Create a bounty <ArrowRight size={14} aria-hidden />
          </Link>
          <Link href="/app" className="btn h-10 bg-white/[0.08] px-4 text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)] backdrop-blur-md transition-colors hover:bg-white/[0.12]">
            Explore bounties
          </Link>
        </div>
        <p className="mt-6 font-mono text-xs text-white/55">tUSD8 · Chain 44005 · no real funds</p>
      </div>
    </section>
  );
}
