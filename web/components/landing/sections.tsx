"use client";
import { useId, useState, type ReactNode } from "react";
import { Check, ChevronDown, GitMerge, GitPullRequest, Lock, MessageSquareWarning } from "lucide-react";
import { Avatar, Pill, cx } from "../ui";

/* ------------------------------------------------------------ How it works */
const STEPS = [
  {
    title: "Agree on the split, then fund",
    body: "Maya opens issue #42 with 100 tUSD8 split 80/20. Andi (developer) and Budi (reviewer) sign in with GitHub, prove their wallets and accept terms v2. Maya approves the allowance and funds the escrow.",
  },
  {
    title: "A useful review gets paid",
    body: "Budi tests PR #57 on commit 3f9c2a1, requests changes and writes down the steps, actual and expected result. Maya accepts the review: 20 tUSD8 goes to Budi while 80 stays locked.",
  },
  {
    title: "A merged fix gets paid",
    body: "Andi pushes the fix and the PR is merged on GitHub. Bountwin confirms the merge, then Maya releases the developer payout from her wallet. A merge alone never moves money.",
  },
];

function Line({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-[0.8125rem] first:border-t-0">
      <span className="flex min-w-0 items-center gap-2 text-muted">{label}</span>
      <span className="flex shrink-0 items-center gap-2 text-text">{children}</span>
    </div>
  );
}

function StepVisual({ i }: { i: number }) {
  if (i === 0)
    return (
      <div className="card overflow-hidden">
        <Line label={<span className="text-text">Terms v2 · ledger-kit #42</span>}>
          <span className="num text-muted">100.00 tUSD8</span>
        </Line>
        <Line label={<><Avatar login="andi-dev" size={22} /> @andi-dev · developer</>}>
          <span className="num">80.00</span>
          <Pill tone="mint">Accepted v2</Pill>
        </Line>
        <Line label={<><Avatar login="budi-review" size={22} /> @budi-review · reviewer</>}>
          <span className="num">20.00</span>
          <Pill tone="mint">Accepted v2</Pill>
        </Line>
        <Line label="Expires">2026-12-20 12:00 UTC</Line>
        <Line label="Terms hash">
          <span className="font-mono text-xs text-muted">0x51c0…9e2d</span>
        </Line>
        <Line label={<span className="text-text">Funded on QDay Aevum</span>}>
          <Pill icon={<Lock size={11} aria-hidden />}>100.00 locked</Pill>
        </Line>
      </div>
    );
  if (i === 1) return <ReviewEvidence />;
  return (
    <div className="card overflow-hidden">
      <Line label={<><GitPullRequest size={14} aria-hidden /> PR #57 · Round once at invoice level</>}>
        <Pill tone="blue" icon={<GitMerge size={12} aria-hidden />}>Merged</Pill>
      </Line>
      <Line label="Target">bountwin-labs/ledger-kit · main</Line>
      <Line label="Author">@andi-dev (matches terms)</Line>
      <Line label="References">Fixes #42</Line>
      <Line label="Merge commit">
        <span className="font-mono text-xs text-muted">a41d07e</span>
      </Line>
      <Line label={<span className="text-text">Developer payout</span>}>
        <span className="num">80.00</span>
        <Pill tone="mint" icon={<Check size={12} aria-hidden />}>Paid</Pill>
      </Line>
    </div>
  );
}

export function HowItWorks() {
  const [active, setActive] = useState(0);
  const base = useId();
  return (
    <section id="how-it-works" className="mx-auto max-w-6xl px-4 pt-28 sm:px-6">
      <h2 className="max-w-xl text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">One issue, followed from terms to two payouts</h2>
      <p className="mt-3 max-w-xl text-muted">The same bounty at each step. Every payout waits for the maintainer&rsquo;s wallet; GitHub only supplies the evidence.</p>
      <div className="mt-12 grid gap-10 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:gap-14">
        <ol className="relative grid content-start gap-1 border-l border-line pl-0" role="tablist" aria-orientation="vertical">
          {STEPS.map((s, i) => {
            const on = active === i;
            return (
              <li key={s.title} className="relative">
                <span aria-hidden className={cx("absolute -left-[4.5px] top-[1.15rem] size-2 transition-colors duration-300", on ? "bg-mint" : "bg-[rgb(243_245_247/0.16)]")} />
                <button
                  role="tab"
                  id={`${base}-t${i}`}
                  aria-selected={on}
                  aria-controls={`${base}-p`}
                  onClick={() => setActive(i)}
                  className="w-full rounded-lg py-3 pl-6 pr-2 text-left"
                >
                  <span className={cx("flex items-baseline gap-3 text-lg font-medium transition-colors duration-300", on ? "text-text" : "text-faint hover:text-muted")}>
                    <span className="num text-sm text-faint">{i + 1}</span>
                    {s.title}
                  </span>
                  {on && <p className="animate-fade-blur-in mt-2 pl-6 text-[0.9375rem] leading-relaxed text-muted">{s.body}</p>}
                </button>
              </li>
            );
          })}
        </ol>
        <div id={`${base}-p`} role="tabpanel" aria-labelledby={`${base}-t${active}`} key={active} className="animate-content-show">
          <StepVisual i={active} />
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ Evidence + payout */
export function ReviewEvidence() {
  return (
    <figure className="card overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <Avatar login="budi-review" size={26} />
        <div className="min-w-0 flex-1 text-[0.8125rem]">
          <p className="truncate text-text">@budi-review reviewed PR #57</p>
          <p className="truncate text-faint">on commit 3f9c2a1 · GitHub review 2104837715</p>
        </div>
        <Pill tone="amber" icon={<MessageSquareWarning size={12} aria-hidden />}>Changes requested</Pill>
      </div>
      <dl className="grid gap-3 px-4 py-4 text-[0.8125rem]">
        <div>
          <dt className="text-faint">Test steps</dt>
          <dd className="mt-1 text-text">Create an invoice in JPY with three lines of ¥333. Export to CSV.</dd>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-faint">Actual</dt>
            <dd className="mt-1 text-text">UI total ¥999, CSV total ¥1,000</dd>
          </div>
          <div>
            <dt className="text-faint">Expected</dt>
            <dd className="mt-1 text-text">Both show ¥999</dd>
          </div>
        </div>
      </dl>
      <figcaption className="flex items-center justify-between gap-3 border-t border-dashed border-line-strong px-4 py-3 text-xs text-faint">
        <span>Evidence hash stored on-chain with the payout</span>
        <span className="font-mono">0xc93e…41af</span>
      </figcaption>
    </figure>
  );
}

const ROWS = [
  { share: "Reviewer", who: "@budi-review", amount: "20.00", when: "Review accepted", status: <Pill tone="mint" icon={<Check size={12} aria-hidden />}>Paid</Pill> },
  { share: "Developer", who: "@andi-dev", amount: "80.00", when: "PR merged + released", status: <Pill icon={<Lock size={11} aria-hidden />}>Locked</Pill> },
];

export function Proof() {
  return (
    <section className="mx-auto max-w-6xl px-4 pt-28 sm:px-6">
      <h2 className="max-w-xl text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">Proof anyone can open</h2>
      <p className="mt-3 max-w-xl text-muted">
        Every bounty has a public page with who was paid, what is still locked, and links to the issue, PR, review and transactions. No wallet needed to read it.
      </p>
      <div className="mt-12 grid gap-6 lg:grid-cols-2">
        <ReviewEvidence />
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[30rem] text-left text-[0.8125rem]">
              <caption className="sr-only">Payout breakdown</caption>
              <thead className="text-faint">
                <tr className="border-b border-line">
                  <th className="px-4 py-3 font-normal">Share</th>
                  <th className="px-4 py-3 font-normal">Unlocks when</th>
                  <th className="px-4 py-3 text-right font-normal">tUSD8</th>
                  <th className="px-4 py-3 font-normal">Status</th>
                </tr>
              </thead>
              <tbody>
                {ROWS.map((r) => (
                  <tr key={r.share} className="border-b border-line">
                    <td className="px-4 py-3.5">
                      <p className="text-text">{r.share}</p>
                      <p className="text-faint">{r.who}</p>
                    </td>
                    <td className="px-4 py-3.5 text-muted">{r.when}</td>
                    <td className="num px-4 py-3.5 text-right text-text">{r.amount}</td>
                    <td className="px-4 py-3.5">{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="grid grid-cols-4 gap-px bg-line text-[0.8125rem]">
            {[["Funded", "100.00"], ["Paid", "20.00"], ["Locked", "80.00"], ["Refunded", "0.00"]].map(([k, v]) => (
              <div key={k} className="bg-panel px-4 py-3">
                <dt className="text-faint">{k}</dt>
                <dd className="num mt-0.5 text-base text-text">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="border-t border-line px-4 py-3 text-[0.8125rem] text-muted">
            <span className="text-text">Next action:</span> Waiting for the developer to update the PR.
          </p>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ FAQ */
const FAQ = [
  {
    q: "Who approves a payout?",
    a: "The maintainer who funded the bounty. Bountwin checks GitHub (PR author, repository, target branch, issue link, review commit, merge) and prepares the transaction, but money only moves when the maintainer signs it. Merging a PR on its own does nothing on-chain.",
  },
  {
    q: "Can the reviewer be paid if the code still needs work?",
    a: "Yes. A careful review that finds a bug is useful work. The maintainer can accept a Request changes review and pay the reviewer share while the developer share stays locked. Later rounds of review on the same bounty use the same reviewer share.",
  },
  {
    q: "What happens when a bounty expires?",
    a: "Releases stop at the expiry time. From then on anyone can trigger a refund, and every unpaid share goes back to the funder's wallet, never anywhere else. Evidence that was not approved before the deadline does not block the refund, so the app warns everyone as expiry approaches.",
  },
  {
    q: "Can the contract check GitHub itself?",
    a: "No. A smart contract cannot read GitHub. It stores the hash of the evidence the maintainer approved and enforces who can be paid, how much, once, and before expiry. That trust boundary is shown on every bounty page.",
  },
  {
    q: "Can the terms change after funding?",
    a: "No. While the bounty is a draft the maintainer can edit it, and every edit resets both acceptances. Once funded, recipients, amounts and expiry are fixed in the escrow.",
  },
  {
    q: "Is this real money?",
    a: "No. Bountwin runs on the QDay Aevum testnet (chain 44005) with the tUSD8 test stablecoin. Gas is paid in tQDAY from the official faucet.",
  },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  const base = useId();
  return (
    <section id="faq" className="mx-auto max-w-6xl px-4 pt-28 sm:px-6">
      <div className="grid gap-10 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div>
          <h2 className="text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">Questions</h2>
          <p className="mt-3 max-w-sm text-muted">Approvals, expiry and the testnet. If something is unclear, the bounty page shows the exact state on-chain.</p>
        </div>
        <ul className="border-t border-line">
          {FAQ.map((f, i) => {
            const on = open === i;
            return (
              <li key={f.q} className="border-b border-line">
                <h3>
                  <button
                    id={`${base}-q${i}`}
                    aria-expanded={on}
                    aria-controls={`${base}-a${i}`}
                    onClick={() => setOpen(on ? null : i)}
                    className="flex w-full items-center justify-between gap-4 py-4 text-left text-[0.9375rem] font-medium text-text"
                  >
                    {f.q}
                    <ChevronDown size={16} aria-hidden className={cx("shrink-0 text-faint transition-transform duration-300 ease-[var(--ease-out-quint)]", on && "rotate-180")} />
                  </button>
                </h3>
                <div
                  id={`${base}-a${i}`}
                  role="region"
                  aria-labelledby={`${base}-q${i}`}
                  className="grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-out-quint)]"
                  style={{ gridTemplateRows: on ? "1fr" : "0fr", opacity: on ? 1 : 0 }}
                >
                  <p className="overflow-hidden pb-0 text-[0.9375rem] leading-relaxed text-muted" style={{ paddingBottom: on ? "1rem" : 0 }}>
                    {f.a}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
