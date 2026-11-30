"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Clock3, FileSignature, GitBranch, GitCommitHorizontal,
  GitMerge, GitPullRequest, Hash, Lock, MessageSquareWarning, ShieldCheck, Undo2, UserRound, Wallet, X,
} from "lucide-react";
import { Avatar, Pill, cx } from "../ui";

/* ------------------------------------------------------------ Keycaps: what the contract guarantees */
type Key = { w?: 1 | 2; glyph?: string; title?: string; body?: string };
const KEYS: Key[][] = [
  [{ glyph: "esc" }, { glyph: "20" }, { glyph: "80" }, { glyph: "%" }, { glyph: "$" }],
  [{ w: 2, title: "Once.", body: "Each share pays a single time." }, { glyph: "#" }, { w: 2, title: "On time.", body: "Releases stop at expiry." }],
  [{ glyph: "⇥" }, { w: 2, title: "To them.", body: "Only the stored address." }, { glyph: "@" }, { glyph: "↑" }],
  [{ w: 2, title: "No admin.", body: "No withdrawal backdoor." }, { glyph: "⌥" }, { glyph: "↵" }, { glyph: "→" }],
];

const TITLED = KEYS.flatMap((row, r) => row.map((k, i) => (k.title ? `${r}-${i}` : null))).filter(Boolean) as string[];

function Keyboard() {
  const [pressed, setPressed] = useState<string | null>(null);
  const [hover, setHover] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // While on screen, "type" each guarantee key in turn; hovering hands control to the pointer.
  useEffect(() => {
    if (hover || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let i = 0;
    let visible = false;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(ref.current!);
    const id = setInterval(() => {
      if (!visible) return;
      setPressed(TITLED[i++ % TITLED.length]);
      setTimeout(() => setPressed(null), 380);
    }, 1400);
    return () => {
      clearInterval(id);
      io.disconnect();
    };
  }, [hover]);
  return (
    <div ref={ref} onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)} className="mx-auto grid w-full max-w-[600px] gap-2.5 sm:gap-3" aria-label="Contract guarantees" role="list">
      {KEYS.map((row, r) => (
        <div key={r} className="grid auto-rows-[64px] grid-cols-5 gap-2.5 sm:auto-rows-[104px] sm:gap-3">
          {row.map((k, i) => {
            const id = `${r}-${i}`;
            const lit = !!k.title || pressed === id;
            return (
              <div
                key={id}
                role={k.title ? "listitem" : undefined}
                aria-hidden={!k.title}
                data-lit={lit}
                data-pressed={pressed === id}
                onPointerEnter={() => setPressed(id)}
                onPointerLeave={() => setPressed(null)}
                className={cx("rc-key", k.w === 2 && "col-span-2 place-items-start p-2.5 text-left sm:p-4")}
              >
                {k.title ? (
                  <span className="text-[0.8125rem] leading-snug sm:text-sm">
                    <span className="font-medium text-text">{k.title}</span> <span className="text-faint">{k.body}</span>
                  </span>
                ) : (
                  <span className="text-base text-muted sm:text-xl">{k.glyph}</span>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function Guarantees() {
  return (
    <section className="mx-auto grid max-w-6xl items-center gap-14 px-4 py-28 sm:px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:py-40">
      <div>
        <h2 className="rc-section-title">It is not about trusting the maintainer.</h2>
        <p className="rc-section-sub max-w-sm">It is about rules the escrow enforces for everyone, every time.</p>
        <Link href="/app" className="btn btn-light mt-8 h-9 px-3.5">
          <Wallet size={15} aria-hidden /> Open the app
        </Link>
      </div>
      <Keyboard />
    </section>
  );
}

/* ------------------------------------------------------------ Carousel: GitHub checks */
const CHECKS: { title: string; icon: ReactNode; body: string; bg: string; glow: string; visual: ReactNode }[] = [
  {
    title: "Author",
    icon: <UserRound size={15} />,
    body: "The PR must come from the GitHub account named in the terms, matched by numeric ID.",
    bg: "radial-gradient(94% 78% at 50% 30%, rgb(43 120 98 / 0.7), rgb(9 26 22 / 0.5))",
    glow: "rgb(46 212 150 / 0.08)",
    visual: (
      <CheckList rows={[["@andi-dev · id 9002", true], ["@someone-else", false]]} />
    ),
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
    <section id="checks" className="scroll-mt-20 py-28 lg:py-56">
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
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 sm:px-6">
        <a href="#faq" className="inline-flex items-center gap-1 text-sm text-muted transition-colors hover:text-text">
          Read the trust model <ArrowRight size={14} aria-hidden />
        </a>
        <div className="flex gap-2">
          <button className="btn btn-secondary size-9 rounded-full p-0" onClick={() => scroll(-1)} aria-label="Previous checks">
            <ChevronLeft size={16} aria-hidden />
          </button>
          <button className="btn btn-secondary size-9 rounded-full p-0" onClick={() => scroll(1)} aria-label="Next checks">
            <ChevronRight size={16} aria-hidden />
          </button>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ Three steps */
function Line({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] px-4 py-2.5 text-[0.8125rem] first:border-t-0">
      <span className="flex min-w-0 items-center gap-2 truncate text-muted">{label}</span>
      <span className="flex shrink-0 items-center gap-2 text-text">{children}</span>
    </div>
  );
}

export function ReviewEvidence({ compact = false }: { compact?: boolean }) {
  return (
    <figure className="overflow-hidden">
      <div className="flex items-center gap-3 border-b border-white/[0.06] px-4 py-3">
        <Avatar login="budi-review" size={24} />
        <div className="min-w-0 flex-1 text-[0.8125rem]">
          <p className="truncate text-text">@budi-review on PR #57</p>
          <p className="truncate text-faint">commit 3f9c2a1</p>
        </div>
        <Pill tone="amber" icon={<MessageSquareWarning size={12} aria-hidden />}>Changes requested</Pill>
      </div>
      <dl className="grid gap-3 px-4 py-3.5 text-[0.8125rem]">
        <div>
          <dt className="text-faint">Test steps</dt>
          <dd className="mt-0.5 text-text">Invoice in JPY with three lines of ¥333, then export CSV.</dd>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <dt className="text-faint">Actual</dt>
            <dd className="mt-0.5 text-text">UI ¥999 · CSV ¥1,000</dd>
          </div>
          <div>
            <dt className="text-faint">Expected</dt>
            <dd className="mt-0.5 text-text">Both ¥999</dd>
          </div>
        </div>
      </dl>
      {!compact && (
        <figcaption className="flex items-center justify-between gap-3 border-t border-dashed border-white/10 px-4 py-2.5 text-xs text-faint">
          <span>Evidence hash, stored with the payout</span>
          <span className="font-mono">0xc93e…41af</span>
        </figcaption>
      )}
    </figure>
  );
}

const STEPS = [
  {
    title: "Agree, then fund",
    body: "Both contributors sign in, prove their wallets and accept the same terms version. Any edit resets both acceptances.",
    visual: (
      <>
        <Line label={<span className="text-text">Terms v2</span>}>100.00 tUSD8</Line>
        <Line label={<><Avatar login="andi-dev" size={18} /> @andi-dev</>}>
          <span className="num">80.00</span>
          <Check size={13} className="text-mint" aria-label="accepted" />
        </Line>
        <Line label={<><Avatar login="budi-review" size={18} /> @budi-review</>}>
          <span className="num">20.00</span>
          <Check size={13} className="text-mint" aria-label="accepted" />
        </Line>
        <Line label="Escrow">
          <Lock size={12} aria-hidden /> 100.00 locked
        </Line>
      </>
    ),
  },
  { title: "Review gets paid", body: "A careful review earns its share even when it asks for changes. The developer share stays locked.", visual: <ReviewEvidence compact /> },
  {
    title: "Merge gets paid",
    body: "Once GitHub confirms the matching PR merged, the maintainer releases the developer share from their wallet.",
    visual: (
      <>
        <Line label={<><GitPullRequest size={13} aria-hidden /> PR #57 · Fixes #42</>}>
          <span className="text-blue">Merged</span>
        </Line>
        <Line label="Author · branch">@andi-dev · main</Line>
        <Line label="Merge commit">
          <span className="font-mono text-xs">a41d07e</span>
        </Line>
        <Line label={<span className="text-text">Developer payout</span>}>
          <span className="num">80.00</span>
          <span className="text-mint">Paid</span>
        </Line>
      </>
    ),
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-28 sm:px-6 lg:py-40">
      <div className="text-center">
        <h2 className="text-[2rem] font-medium tracking-[-0.8px] text-text">One issue, start to finish</h2>
        <p className="mx-auto mt-3 max-w-md text-lg text-text/50">The maintainer approves every payout. GitHub supplies the evidence. The escrow keeps the books.</p>
      </div>
      <div className="mt-14 grid gap-4 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <article key={s.title} className="rc-bento flex flex-col p-2">
            <div className="rc-frame-inner min-h-[13.5rem] bg-[#050506]">{s.visual}</div>
            <div className="px-3 pb-3 pt-5">
              <h3 className="flex items-baseline gap-2 text-base font-medium text-text">
                <span className="num text-sm text-faint">{i + 1}</span>
                {s.title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-faint">{s.body}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ Proof (testimonial layout) */
export function Proof() {
  return (
    <section id="proof" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-28 sm:px-6 lg:py-40">
      <div className="text-center">
        <h2 className="rc-section-title">Proof anyone can open.</h2>
        <p className="rc-section-sub">Every bounty has a public page. No wallet needed to read it.</p>
      </div>
      <div className="mt-14 grid overflow-hidden rounded-2xl border border-white/[0.07] lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="grid content-start gap-5 border-b border-white/[0.07] p-6 lg:border-b-0 lg:border-r sm:p-8">
          {[
            ["Funded", "100.00", <Lock key="l" size={12} />],
            ["Paid", "20.00", <Check key="c" size={12} />],
            ["Locked", "80.00", <Lock key="l2" size={12} />],
            ["Refunded", "0.00", <Undo2 key="u" size={12} />],
          ].map(([k, v, icon]) => (
            <div key={k as string} className="flex items-center gap-4">
              <span className="w-24 font-mono text-xs text-faint">{k as string}:</span>
              <span className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.05] px-2 py-1 text-xs text-muted" aria-hidden>
                {icon}
              </span>
              <span className="num text-sm text-text">{v as string} tUSD8</span>
            </div>
          ))}
          <p className="border-t border-dashed border-white/10 pt-4 font-mono text-xs leading-relaxed text-faint">
            funded = developerPaid + reviewerPaid + locked + refunded
          </p>
        </div>
        <blockquote className="relative p-6 sm:p-10">
          <span aria-hidden className="absolute left-6 top-6 text-5xl leading-none text-white/10 sm:left-10">&ldquo;</span>
          <p className="relative pt-8 text-xl leading-relaxed text-faint sm:text-[1.375rem]">
            <span className="text-text">Budi</span> · Review accepted · <span className="text-text">20 tUSD8 paid.</span> <span className="text-text">Andi</span> · Changes requested ·{" "}
            <span className="text-text">80 tUSD8 locked.</span> Next action: <span className="text-text">waiting for the developer to update the PR.</span>
          </p>
          <footer className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.8125rem] text-muted">
            <span className="inline-flex items-center gap-1.5"><Hash size={13} aria-hidden /> Issue #42</span>
            <span className="inline-flex items-center gap-1.5"><GitPullRequest size={13} aria-hidden /> PR #57</span>
            <span className="inline-flex items-center gap-1.5"><FileSignature size={13} aria-hidden /> 2 transactions</span>
          </footer>
        </blockquote>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ Bento: the states that break escrow apps */
export function EdgeCases() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-28 sm:px-6 lg:py-40">
      <div className="text-center">
        <h2 className="rc-section-title">Built for the awkward moments.</h2>
        <p className="rc-section-sub">The states that usually break payout tools.</p>
      </div>
      <div className="mt-14 grid gap-4 md:grid-cols-2">
        <Bento icon={<Clock3 size={15} />} title="Expiry refunds" body="Warns before the deadline. After it, anyone can return unpaid shares, and only to the funder.">
          <div className="grid gap-2">
            <div className="flex h-2 overflow-hidden rounded-full bg-white/[0.06]">
              <span className="h-full w-[20%] bg-mint" />
              <span className="h-full w-[80%] bg-amber/70" />
            </div>
            <div className="flex justify-between text-xs text-faint">
              <span className="text-mint">20 paid</span>
              <span className="text-amber">80 refundable → funder</span>
            </div>
          </div>
        </Bento>
        <Bento icon={<CircleAlert size={15} />} title="Stale reviews" body="New commits after a review hold the reviewer payout until a fresh review arrives.">
          <div className="grid gap-1.5 font-mono text-xs">
            <span className="text-faint">review.commit <span className="text-text">3f9c2a1</span></span>
            <span className="text-faint">pr.head <span className="text-amber">8be41d0</span> <span className="font-sans text-amber">· needs a new review</span></span>
          </div>
        </Bento>
        <Bento icon={<ShieldCheck size={15} />} title="Wallet proof" body="A one-time signature ties each GitHub account to its wallet: domain, chain, nonce and expiry included.">
          <p className="font-mono text-xs leading-relaxed text-faint">
            Link this wallet to GitHub @andi-dev
            <br />
            Chain ID: 44005 · Nonce: k3Fq…
          </p>
        </Bento>
        <Bento icon={<GitMerge size={15} />} title="Pending, then paid" body="A payout shows Pending with its hash once the wallet sends it, and Paid only after the receipt confirms.">
          <div className="flex items-center gap-2">
            <Pill tone="amber" icon={<Clock3 size={12} aria-hidden />}>Pending</Pill>
            <ArrowRight size={14} className="text-faint" aria-hidden />
            <Pill tone="mint" icon={<Check size={12} aria-hidden />}>Paid</Pill>
            <span className="ml-auto font-mono text-xs text-faint">0x2be8…77a9</span>
          </div>
        </Bento>
      </div>
    </section>
  );
}

function Bento({ icon, title, body, children }: { icon: ReactNode; title: string; body: string; children: ReactNode }) {
  return (
    <article className="rc-bento flex flex-col gap-8 p-6 sm:p-7">
      <div className="rounded-xl border border-white/[0.06] bg-[#050506] p-5">{children}</div>
      <div>
        <h3 className="flex items-center gap-2 text-[0.9375rem] font-medium text-text">
          <span className="text-muted" aria-hidden>{icon}</span>
          {title}
        </h3>
        <p className="mt-1.5 text-sm leading-relaxed text-faint">{body}</p>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------ Contract interface (developer section) */
const FNS = [
  { sig: "fund(id, termsHash, developer, reviewer, total, reviewerBps, expiresAt)", note: "Locks the total and fixes the split. Rejects zero values, duplicate roles, used IDs and past expiry." },
  { sig: "releaseReview(id, evidenceHash)", note: "Funder only, once, before expiry. Pays the stored reviewer address." },
  { sig: "releaseDeveloper(id, mergeEvidenceHash)", note: "Funder only, once, before expiry. Pays the stored developer address." },
  { sig: "refundExpired(id)", note: "Anyone, at or after expiry. Returns only what is still locked, always to the funder." },
];

export function ContractSection() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-28 sm:px-6 lg:py-40">
      <div className="grid overflow-hidden rounded-2xl border border-white/[0.07] lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div className="border-b border-white/[0.07] p-6 sm:p-10 lg:border-b-0 lg:border-r">
          <h2 className="text-5xl font-normal leading-[1.05] tracking-[-0.03em] text-text sm:text-[3.5rem]">
            Settled on
            <br />
            QDay Aevum.
          </h2>
          <p className="mt-8 max-w-xs font-mono text-sm leading-relaxed text-faint">
            One Solidity escrow, one immutable ERC-20 (tUSD8, 6 decimals), SafeERC20 and a reentrancy guard. Events indexed by bounty ID.
          </p>
          <a href="https://qday.io/" target="_blank" rel="noreferrer" className="mt-10 inline-flex items-center gap-1.5 text-sm text-text hover:text-mint">
            About QDay <ArrowRight size={14} aria-hidden />
          </a>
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

/* ------------------------------------------------------------ FAQ */
const FAQ = [
  { q: "Who approves a payout?", a: "The maintainer who funded the bounty. Bountwin checks GitHub (PR author, repository, target branch, issue link, review commit, merge) and prepares the transaction, but money only moves when the maintainer signs it. Merging a PR on its own does nothing on-chain." },
  { q: "Can the reviewer be paid if the code still needs work?", a: "Yes. A careful review that finds a bug is useful work. The maintainer can accept a Request changes review and pay the reviewer share while the developer share stays locked. Later rounds of review use the same reviewer share." },
  { q: "What happens when a bounty expires?", a: "Releases stop at the expiry time. From then on anyone can trigger a refund, and every unpaid share goes back to the funder's wallet, never anywhere else. Evidence that was not approved before the deadline does not block the refund, so the app warns everyone as expiry approaches." },
  { q: "Can the contract check GitHub itself?", a: "No. A smart contract cannot read GitHub. It stores the hash of the evidence the maintainer approved and enforces who can be paid, how much, once, and before expiry. That trust boundary is shown on every bounty page." },
  { q: "Can the terms change after funding?", a: "No. While the bounty is a draft the maintainer can edit it, and every edit resets both acceptances. Once funded, recipients, amounts and expiry are fixed in the escrow." },
  { q: "Is this real money?", a: "No. Bountwin runs on the QDay Aevum testnet (chain 44005) with the tUSD8 test stablecoin. Gas is paid in tQDAY from the official faucet." },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  const base = useId();
  return (
    <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-4 py-28 sm:px-6 lg:py-40">
      <div className="text-center">
        <h2 className="rc-section-title">Questions, answered.</h2>
        <p className="rc-section-sub">Approvals, expiry and the testnet.</p>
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

/* ------------------------------------------------------------ Closing CTA keyboard */
const ROWS = ["QWERTYUIOP".split(""), "ASDFGHJKL".split(""), "ZXCVBNM".split("")];
export function ClosingCta() {
  return (
    <section className="relative overflow-hidden pb-20 pt-10">
      <div aria-hidden className="mx-auto grid w-[min(1100px,140vw)] -translate-x-[0%] gap-3 opacity-90 [mask-image:linear-gradient(to_bottom,transparent,#000_30%,#000_70%,transparent)]" style={{ marginLeft: "50%", transform: "translateX(-50%)" }}>
        {ROWS.map((r, i) => (
          <div key={i} className="flex justify-center gap-3" style={{ paddingLeft: i * 28 }}>
            {r.map((k) => (
              <span key={k} data-lit={k === "B"} className={cx("rc-key size-[64px] text-lg sm:size-[92px] sm:text-2xl", k === "B" && "text-mint")}>
                {k}
              </span>
            ))}
          </div>
        ))}
      </div>
      <div className="relative mt-14 text-center">
        <h2 className="rc-section-title">Fund the next issue.</h2>
        <p className="rc-section-sub">Free to try on the QDay Aevum testnet.</p>
        <div className="mt-10 flex flex-col items-center gap-3">
          <Link href="/app/bounties/new" className="btn btn-light h-9 px-3.5">
            Create a bounty
          </Link>
          <Link href="/app" className="text-xs text-text/60 transition-colors hover:text-text">
            or explore open bounties
          </Link>
        </div>
      </div>
    </section>
  );
}
