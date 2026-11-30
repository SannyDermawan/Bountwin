"use client";
import Link from "next/link";
import { useId, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight, Check, ChevronDown, ChevronLeft, ChevronRight, Clock3, GitBranch, GitCommitHorizontal, GitMerge, GitPullRequest,
  Hash, Lock, MessageSquareWarning, UserRound, X,
} from "lucide-react";
import { Avatar, Pill, cx } from "../ui";

/* ------------------------------------------------------------ Carousel: GitHub checks */
const CHECKS: { title: string; icon: ReactNode; body: string; bg: string; glow: string; visual: ReactNode }[] = [
  {
    title: "Author",
    icon: <UserRound size={15} />,
    body: "The PR must come from the GitHub account named in the terms, matched by numeric ID.",
    bg: "radial-gradient(94% 78% at 50% 30%, rgb(43 120 98 / 0.7), rgb(9 26 22 / 0.5))",
    glow: "rgb(46 212 150 / 0.08)",
    visual: <CheckList rows={[["@andi-dev · id 9002", true], ["@someone-else", false]]} />,
  },
  {
    title: "Repository and branch",
    icon: <GitBranch size={15} />,
    body: "Same repository ID and the base branch agreed before funding. Forks and side branches are rejected with the field named.",
    bg: "radial-gradient(94% 78% at 50% 30%, rgb(43 94 180 / 0.7), rgb(13 16 35 / 0.45))",
    glow: "rgb(7 13 79 / 0.1)",
    visual: <CheckList rows={[["ledger-kit → main", true], ['targets "develop"', false]]} />,
  },
  {
    title: "Issue link",
    icon: <Hash size={15} />,
    body: "The PR title or body has to reference the bounty issue, like Fixes #42.",
    bg: "radial-gradient(90% 60% at 50% 35%, rgb(120 86 30 / 0.7), rgb(32 22 8 / 0.45))",
    glow: "rgb(242 196 109 / 0.06)",
    visual: <CheckList rows={[["Fixes #42", true], ["no reference", false]]} />,
  },
  {
    title: "Review commit",
    icon: <GitCommitHorizontal size={15} />,
    body: "A review only counts for the commit it was written on. New commits make it stale until the reviewer looks again.",
    bg: "radial-gradient(99% 100% at 50% 0%, rgb(84 44 120 / 0.7), rgb(26 10 38 / 0.45))",
    glow: "rgb(85 0 98 / 0.1)",
    visual: <CheckList rows={[["3f9c2a1 = PR head", true], ["dismissed review", false]]} />,
  },
  {
    title: "Merge",
    icon: <GitMerge size={15} />,
    body: "The developer payout unlocks only after GitHub reports the matching PR as merged, and only when the maintainer signs.",
    bg: "radial-gradient(84% 70% at 50% 38%, rgb(2 96 101 / 0.6), rgb(5 40 52 / 0.25))",
    glow: "rgb(3 122 129 / 0.09)",
    visual: <CheckList rows={[["merged_at 2026-12-03", true], ["closed, not merged", false]]} />,
  },
];

function CheckList({ rows }: { rows: [string, boolean][] }) {
  return (
    <ul className="grid gap-2">
      {rows.map(([t, ok]) => (
        <li key={t} className="flex items-center gap-2.5 rounded-lg bg-black/25 px-3 py-2.5 text-[0.8125rem] backdrop-blur-sm">
          <span className={cx("grid size-5 place-items-center rounded-full", ok ? "bg-mint/20 text-mint" : "bg-red/15 text-red")} aria-hidden>
            {ok ? <Check size={12} /> : <X size={12} />}
          </span>
          <span className="font-mono text-text/90">{t}</span>
          <span className="sr-only">{ok ? "passes" : "rejected"}</span>
        </li>
      ))}
    </ul>
  );
}

export function Checks() {
  const track = useRef<HTMLDivElement>(null);
  const scroll = (dir: number) => track.current?.scrollBy({ left: dir * 340, behavior: "smooth" });
  return (
    <section id="checks" className="scroll-mt-20 py-28 lg:py-40">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <h2 className="rc-section-title">There is a check for that.</h2>
        <p className="rc-section-sub">Bountwin reads GitHub before it prepares any payout.</p>
      </div>
      <div ref={track} className="hide-scrollbar mt-12 flex snap-x snap-mandatory gap-6 overflow-x-auto px-4 pb-10 sm:px-[max(1.5rem,calc((100vw-72rem)/2+1.5rem))]" tabIndex={0} aria-label="GitHub checks">
        {CHECKS.map((c) => (
          <article key={c.title} className="rc-card flex w-[300px] shrink-0 snap-start flex-col p-5 sm:w-[320px]" style={{ backgroundImage: c.bg, boxShadow: `inset 0 1px 0 rgb(255 255 255 / 0.1), 0 0 20px 3px ${c.glow}, 0 0 40px 20px ${c.glow}, inset 0 0 0 1px rgb(255 255 255 / 0.06)` }}>
            <div className="flex items-center gap-2.5">
              <span className="grid size-7 place-items-center rounded-lg bg-white/10 text-text" aria-hidden>
                {c.icon}
              </span>
              <h3 className="flex-1 text-[0.9375rem] font-medium text-text">{c.title}</h3>
            </div>
            <p className="mt-3 min-h-[4.5rem] text-sm leading-relaxed text-text/80">{c.body}</p>
            <div className="mt-auto pt-10">{c.visual}</div>
          </article>
        ))}
      </div>
      <div className="mx-auto flex max-w-6xl items-center justify-end gap-2 px-4 sm:px-6">
        <button className="btn btn-secondary size-9 rounded-full p-0" onClick={() => scroll(-1)} aria-label="Previous checks">
          <ChevronLeft size={16} aria-hidden />
        </button>
        <button className="btn btn-secondary size-9 rounded-full p-0" onClick={() => scroll(1)} aria-label="Next checks">
          <ChevronRight size={16} aria-hidden />
        </button>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ Proof: the public bounty page, in miniature */
function ShareRow({ login, role, amount, status }: { login: string; role: string; amount: string; status: ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-t border-white/[0.06] px-5 py-4 first:border-t-0">
      <Avatar login={login} size={28} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-text">@{login}</p>
        <p className="text-xs text-faint">{role}</p>
      </div>
      <span className="num text-sm text-text">{amount}</span>
      {status}
    </div>
  );
}

export function Proof() {
  return (
    <section id="proof" className="mx-auto max-w-5xl scroll-mt-24 px-4 py-28 sm:px-6 lg:py-40">
      <div className="text-center">
        <h2 className="rc-section-title">Proof anyone can open.</h2>
        <p className="rc-section-sub">Every bounty has a public, read-only page. No wallet needed.</p>
      </div>
      <div className="rc-bento mt-14 overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-white/[0.07] px-5 py-4">
          <span className="text-sm text-text">ledger-kit #42 · CSV export rounds JPY totals</span>
          <Pill tone="blue" icon={<Lock size={12} aria-hidden />}>Funded</Pill>
          <span className="ml-auto flex items-center gap-4 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5"><GitPullRequest size={13} aria-hidden /> PR #57</span>
            <span className="num">100.00 tUSD8</span>
          </span>
        </div>
        <div className="grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
          <div className="border-b border-white/[0.07] lg:border-b-0 lg:border-r">
            <ShareRow login="budi-review" role="Reviewer · Changes requested" amount="20.00" status={<Pill tone="mint" icon={<Check size={12} aria-hidden />}>Paid</Pill>} />
            <ShareRow login="andi-dev" role="Developer · PR open" amount="80.00" status={<Pill tone="amber" icon={<Lock size={12} aria-hidden />}>Locked</Pill>} />
            <p className="flex items-center gap-2 border-t border-dashed border-white/10 px-5 py-3.5 text-[0.8125rem] text-muted">
              <MessageSquareWarning size={14} className="text-amber" aria-hidden /> Next: waiting for the developer to update the PR.
            </p>
          </div>
          <dl className="grid content-start gap-3 p-5 text-[0.8125rem]">
            {[["Funded", "100.00"], ["Paid", "20.00"], ["Locked", "80.00"], ["Refunded", "0.00"]].map(([k, v]) => (
              <div key={k} className="flex justify-between">
                <dt className="text-faint">{k}</dt>
                <dd className="num text-text">{v}</dd>
              </div>
            ))}
            <p className="mt-1 border-t border-dashed border-white/10 pt-3 font-mono text-[0.6875rem] leading-relaxed text-faint">
              read from the escrow, not the database
            </p>
          </dl>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ Contract: rules the escrow enforces */
const FNS = [
  { sig: "fund(id, termsHash, developer, reviewer, total, reviewerBps, expiresAt)", note: "Locks the total and fixes the split. Rejects zero values, duplicate roles, used IDs and past expiry." },
  { sig: "releaseReview(id, evidenceHash)", note: "Funder only, once, before expiry. Pays the stored reviewer address." },
  { sig: "releaseDeveloper(id, mergeEvidenceHash)", note: "Funder only, once, before expiry. Pays the stored developer address." },
  { sig: "refundExpired(id)", note: "Anyone, at or after expiry. Returns only what is still locked, always to the funder." },
];

export function ContractSection() {
  return (
    <section id="contract" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-28 sm:px-6 lg:py-40">
      <div className="grid overflow-hidden rounded-2xl border border-white/[0.07] lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div className="flex flex-col border-b border-white/[0.07] p-6 sm:p-10 lg:border-b-0 lg:border-r">
          <h2 className="text-5xl font-normal leading-[1.05] tracking-[-0.03em] text-text sm:text-[3.5rem]">
            Rules, not
            <br />
            promises.
          </h2>
          <p className="mt-6 max-w-xs text-sm leading-relaxed text-faint">
            One Solidity escrow on QDay Aevum holding tUSD8. No admin key and no withdrawal path: each share pays once, only to its stored address, only before expiry.
          </p>
          <ul className="mt-8 grid gap-2 text-[0.8125rem] text-muted">
            <li className="flex items-center gap-2"><Check size={14} className="text-mint" aria-hidden /> SafeERC20 + reentrancy guard</li>
            <li className="flex items-center gap-2"><Check size={14} className="text-mint" aria-hidden /> Fee-on-transfer tokens rejected</li>
            <li className="flex items-center gap-2"><Clock3 size={14} className="text-mint" aria-hidden /> Unpaid shares refund to the funder</li>
          </ul>
        </div>
        <ul className="grid sm:grid-cols-2">
          {FNS.map((f, i) => (
            <li key={f.sig} className={cx("grid content-between gap-8 p-6 sm:p-7", i % 2 === 0 && "sm:border-r", i < 2 && "border-b", "border-white/[0.07]", i === 2 && "border-b sm:border-b-0")}>
              <code className="break-words font-mono text-[0.8125rem] leading-relaxed text-mint">{f.sig}</code>
              <p className="text-sm leading-relaxed text-faint">{f.note}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ FAQ (only what the sections above don't say) */
const FAQ = [
  { q: "Who approves a payout?", a: "The maintainer who funded the bounty. Bountwin checks GitHub and prepares the transaction, but money only moves when the maintainer signs it. Merging a PR on its own does nothing on-chain." },
  { q: "Why pay the reviewer before the code is done?", a: "A careful review that finds a bug is useful work. The maintainer can accept a Request changes review and pay the reviewer share while the developer share stays locked." },
  { q: "Can the contract check GitHub itself?", a: "No. A smart contract cannot read GitHub. It stores the hash of the evidence the maintainer approved and enforces who can be paid, how much, once, and before expiry. That trust boundary is shown on every bounty page." },
  { q: "Can the terms change after funding?", a: "While the bounty is a draft the maintainer can edit it, and every edit resets both acceptances. Once funded, recipients, amounts and expiry are fixed in the escrow." },
  { q: "Is this real money?", a: "No. Bountwin runs on the QDay Aevum testnet (chain 44005) with the tUSD8 test stablecoin. Gas is paid in tQDAY from the official faucet." },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  const base = useId();
  return (
    <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-4 py-28 sm:px-6 lg:py-32">
      <div className="text-center">
        <h2 className="rc-section-title">Questions, answered.</h2>
      </div>
      <ul className="mt-12 grid gap-2">
        {FAQ.map((f, i) => {
          const on = open === i;
          return (
            <li key={f.q} className={cx("rounded-xl border transition-colors duration-300", on ? "border-white/[0.09] bg-white/[0.025]" : "border-transparent")}>
              <h3>
                <button
                  id={`${base}-q${i}`}
                  aria-expanded={on}
                  aria-controls={`${base}-a${i}`}
                  onClick={() => setOpen(on ? null : i)}
                  className="flex w-full items-center justify-between gap-4 px-4 py-4 text-left text-[0.9375rem] font-medium text-text"
                >
                  {f.q}
                  <ChevronDown size={16} aria-hidden className={cx("shrink-0 text-faint transition-transform duration-300 ease-[var(--ease-out-quint)]", on && "rotate-180")} />
                </button>
              </h3>
              <div id={`${base}-a${i}`} role="region" aria-labelledby={`${base}-q${i}`} className="grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-out-quint)]" style={{ gridTemplateRows: on ? "1fr" : "0fr", opacity: on ? 1 : 0 }}>
                <p className="overflow-hidden px-4 text-[0.9375rem] leading-relaxed text-faint" style={{ paddingBottom: on ? "1rem" : 0 }}>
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

/* ------------------------------------------------------------ Closing CTA: the split itself */
export function ClosingCta() {
  return (
    <section className="mx-auto max-w-3xl px-4 pb-10 pt-16 text-center sm:px-6">
      <div aria-hidden className="mx-auto flex h-24 max-w-md gap-2 sm:h-28">
        <div className="flex w-[20%] flex-col justify-end rounded-2xl border border-mint/25 bg-gradient-to-b from-mint/25 to-mint/[0.04] p-3 text-left shadow-[0_0_60px_-10px_rgb(131_233_188/0.45)]">
          <span className="text-[0.6875rem] text-mint">Review</span>
          <span className="num text-sm text-text">20</span>
        </div>
        <div className="flex flex-1 flex-col justify-end rounded-2xl border border-white/[0.09] bg-gradient-to-b from-white/[0.08] to-white/[0.01] p-3 text-left">
          <span className="text-[0.6875rem] text-muted">Fix</span>
          <span className="num text-sm text-text">80</span>
        </div>
      </div>
      <h2 className="mt-12 text-[2rem] font-medium tracking-[-0.8px] text-text">Fund the next issue.</h2>
      <p className="rc-section-sub">One issue, two payouts. Free on the QDay Aevum testnet.</p>
      <div className="mt-8 flex flex-col items-center gap-3">
        <Link href="/app/bounties/new" className="btn btn-light h-9 px-3.5">
          Create a bounty <ArrowRight size={14} aria-hidden />
        </Link>
        <Link href="/app" className="text-xs text-text/60 transition-colors hover:text-text">
          or explore open bounties
        </Link>
      </div>
    </section>
  );
}
