"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowRight, Bot, Check, FlaskConical, History, Inbox, Lock, PiggyBank, Plus, RefreshCw, Search, ShieldCheck, Undo2, UserCheck } from "lucide-react";
import { api } from "@/lib/client/api";
import { formatAmount } from "@/lib/money";
import type { BountySummary, Phase, Tone } from "@/lib/types";
import type { ShareStatus } from "@/lib/chain";
import { useApp } from "./providers";
import { Amount, Avatar, Callout, Pill, cx, until } from "./ui";

export const PHASE: Record<Phase, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "neutral" },
  ready: { label: "Ready to fund", tone: "blue" },
  active: { label: "Active", tone: "mint" },
  settled: { label: "Settled", tone: "mint" },
  closed: { label: "Closed", tone: "neutral" },
  expired: { label: "Expired", tone: "amber" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export function PhasePill({ phase }: { phase: Phase }) {
  return <Pill tone={PHASE[phase].tone}>{PHASE[phase].label}</Pill>;
}

function useBounties() {
  const [data, setData] = useState<BountySummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { me } = useApp();
  const load = async () => {
    setError(null);
    try {
      setData((await api<{ bounties: BountySummary[] }>("/api/bounties")).bounties);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => {
    void load();
  }, [me?.user?.login]);
  return { data, error, load };
}

// ------------------------------------------------------------------ the split bar
// Same idea as the logo: one bar split reviewer / developer. A share is drawn open (dashed) while it is
// locked in escrow and filled once it is paid, so the state of both payouts reads at a glance.

const SEGMENT: Record<ShareStatus, { cls: string; icon: ReactNode; word: string }> = {
  paid: { cls: "bg-mint/[0.13] text-mint ring-1 ring-inset ring-mint/30", icon: <Check size={13} aria-hidden />, word: "paid" },
  locked: { cls: "border border-dashed border-white/25 text-text", icon: <Lock size={12} aria-hidden />, word: "locked in escrow" },
  refunded: { cls: "bg-white/[0.04] text-faint", icon: <Undo2 size={12} aria-hidden />, word: "refunded" },
  none: { cls: "border border-dashed border-white/[0.12] text-faint", icon: null, word: "not funded yet" },
};

function SplitBar({ b }: { b: BountySummary }) {
  const { me } = useApp();
  const revPct = b.reviewerBps / 100;
  // Keep the small share wide enough to read; the label below states the exact percentage.
  const revFlex = Math.min(Math.max(revPct, 24), 50);
  const roleWord = (role: "reviewer" | "developer") =>
    role === "developer" ? "Fix" : b.payoutMode === "proof" ? "Reproduce" : "Review";
  const shares = [
    { role: "reviewer" as const, s: b.reviewer, flex: revFlex, pct: revPct },
    { role: "developer" as const, s: b.developer, flex: 100 - revFlex, pct: 100 - revPct },
  ];
  return (
    <div className="grid gap-2">
      <div className="flex h-9 gap-1" role="img" aria-label={shares.map(({ role, s, pct }) => `${role} ${pct}%: ${formatAmount(BigInt(s.amount))} tUSD8 ${SEGMENT[s.share].word}`).join("; ")}>
        {shares.map(({ role, s, flex }) => (
          <span
            key={role}
            style={{ flex: `${flex} 1 0` }}
            className={cx("flex min-w-0 items-center gap-1.5 rounded-lg px-2.5 text-[0.8125rem] transition-colors duration-300", SEGMENT[s.share].cls)}
          >
            {SEGMENT[s.share].icon}
            <span className="num truncate">{formatAmount(BigInt(s.amount))}</span>
          </span>
        ))}
      </div>
      <div className="flex justify-between gap-3">
        {shares.map(({ role, s, pct }) => (
          <div key={role} className={cx("flex min-w-0 items-center gap-1.5 px-0.5", role === "developer" && "flex-row-reverse text-right")}>
            <Avatar login={s.login} size={18} github={me?.mode === "live" && !b.rehearsal} />
            <div className="min-w-0 leading-tight">
              <p className={cx("flex items-center gap-1 truncate text-xs text-text", role === "developer" && "justify-end")}>
                <span className="truncate">@{s.login}</span>
                {s.isAgent && (
                  <span title="AI agent" className="inline-flex shrink-0 items-center text-blue">
                    <Bot size={12} aria-hidden />
                    <span className="sr-only">(AI agent)</span>
                  </span>
                )}
              </p>
              <p className="truncate text-[0.6875rem] text-faint">
                {roleWord(role)} · {pct}%
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ card
function BountyCard({ b }: { b: BountySummary }) {
  const needsMe = b.needs.length > 0;
  const proof = b.payoutMode === "proof";
  return (
    <li className="animate-slide-up-fade">
      <Link
        href={`/app/bounties/${b.id}`}
        className={cx(
          "card group grid h-full content-start gap-4 p-4 transition-[transform,border-color,background-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-line-strong hover:bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint sm:p-5",
          needsMe && "ring-1 ring-inset ring-mint/25",
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <p className="truncate font-mono text-xs text-faint">
            {b.repo} <span className="text-muted">#{b.issueNo}</span>
          </p>
          <PhasePill phase={b.phase} />
        </div>

        <div className="grid gap-3">
          <h2 className="line-clamp-2 min-h-[2.75rem] text-[0.9375rem] font-medium leading-snug text-text group-hover:text-white">{b.title}</h2>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <p className="text-[1.5rem] font-semibold leading-none tracking-[-0.02em] text-text">
              <Amount units={b.totalUnits} />
            </p>
            <div className="flex flex-wrap gap-1.5">
              {b.fundingSource === "budget" && (
                <Chip icon={<PiggyBank size={12} aria-hidden />} title="Funded by the Bountwin keeper from the maintainer's capped, revocable BountwinBudget">
                  From a budget
                </Chip>
              )}
              {b.reviewerAgentId !== null && (
                <Chip icon={<ShieldCheck size={12} aria-hidden />} title="The reviewer must own this ERC-8004 agent identity">
                  ERC-8004 #{b.reviewerAgentId}
                </Chip>
              )}
              {b.rehearsal && (
                <Chip icon={<History size={12} aria-hidden />} title="Recorded on QDay Aevum with Bountwin's built-in GitHub: the payouts are real transactions, the repository is a demo">
                  Testnet rehearsal
                </Chip>
              )}
              <Chip
                icon={proof ? <FlaskConical size={12} aria-hidden /> : <UserCheck size={12} aria-hidden />}
                title={proof ? "Each share is released by a signed CI result" : "Each share is released by the maintainer"}
              >
                {proof ? "Pays on CI proof" : "Maintainer approval"}
              </Chip>
            </div>
          </div>
        </div>

        <SplitBar b={b} />

        <div className="flex items-start gap-2 border-t border-line pt-3 text-[0.8125rem]">
          <ArrowRight size={14} aria-hidden className="mt-0.5 shrink-0 text-faint transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-mint" />
          <p className="line-clamp-2 min-w-0 flex-1 text-muted">
            {b.phase === "settled" ? "Both shares paid on-chain" : b.phase === "closed" ? "Settled; unpaid shares went back to the funder" : b.nextAction}
            {b.phase === "active" && <span className="text-faint"> · expires {until(b.expiresAt)}</span>}
          </p>
          {needsMe && (
            <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-mint">
              <span aria-hidden className="size-1.5 rounded-full bg-mint" /> Needs you
            </span>
          )}
        </div>
      </Link>
    </li>
  );
}

function Chip({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <span title={title} className="inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-md bg-white/[0.05] px-2 text-[0.6875rem] text-muted ring-1 ring-inset ring-white/[0.08]">
      {icon}
      {children}
    </span>
  );
}

function CardSkeleton() {
  return (
    <li className="card grid gap-4 p-5" aria-hidden>
      <div className="flex justify-between"><span className="skeleton h-3 w-32" /><span className="skeleton h-5 w-16 rounded-full" /></div>
      <span className="skeleton h-4 w-3/4" />
      <span className="skeleton h-6 w-28" />
      <div className="flex gap-1"><span className="skeleton h-9 w-1/4 rounded-lg" /><span className="skeleton h-9 flex-1 rounded-lg" /></div>
      <span className="skeleton h-3 w-2/3" />
    </li>
  );
}

// ------------------------------------------------------------------ filters
type Filter = { id: string; label: string; test: (b: BountySummary) => boolean };

const EXPLORE_FILTERS: Filter[] = [
  { id: "all", label: "All", test: () => true },
  { id: "review", label: "Needs a reviewer", test: (b) => b.phase === "active" && b.reviewer.share === "locked" },
  { id: "fix", label: "Needs a fix", test: (b) => b.phase === "active" && b.reviewer.share !== "locked" && b.developer.share === "locked" },
  { id: "funding", label: "Not funded yet", test: (b) => b.phase === "draft" || b.phase === "ready" },
  { id: "paid", label: "Paid out", test: (b) => b.phase === "settled" || b.phase === "closed" },
  { id: "expired", label: "Refundable", test: (b) => b.phase === "expired" },
];

const MINE_FILTERS: Filter[] = [
  { id: "all", label: "All mine", test: () => true },
  { id: "review", label: "Needs my review", test: (b) => b.needs.includes("review") },
  { id: "revision", label: "Needs revision", test: (b) => b.needs.includes("revision") },
  { id: "approval", label: "Awaiting my approval", test: (b) => b.needs.includes("approval") },
];

function Stats({ data }: { data: BountySummary[] }) {
  let locked = 0n, paid = 0n;
  for (const b of data)
    for (const s of [b.reviewer, b.developer]) {
      if (s.share === "locked") locked += BigInt(s.amount);
      if (s.share === "paid") paid += BigInt(s.amount);
    }
  const tusd = <span className="ml-1 hidden text-[0.8em] font-normal text-faint sm:inline">tUSD8</span>;
  const items = [
    { k: "Bounties", short: "Bounties", v: <span className="num">{data.length}</span> },
    { k: "Locked in escrow", short: "Locked · tUSD8", v: <><Amount units={locked} symbol={false} />{tusd}</> },
    { k: "Paid out", short: "Paid · tUSD8", v: <><Amount units={paid} symbol={false} />{tusd}</> },
  ];
  return (
    <dl className="grid grid-cols-3 divide-x divide-line overflow-hidden rounded-xl border border-line bg-white/[0.015]">
      {items.map((i) => (
        <div key={i.k} className="min-w-0 px-3 py-3 sm:px-5">
          <dt className="truncate text-xs text-faint">
            <span className="sm:hidden">{i.short}</span>
            <span className="hidden sm:inline">{i.k}</span>
          </dt>
          <dd className="mt-1 truncate text-[0.9375rem] font-medium text-text sm:text-lg">{i.v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function BountyList({ mine = false }: { mine?: boolean }) {
  const { data, error, load } = useBounties();
  const { me } = useApp();
  const filters = mine ? MINE_FILTERS : EXPLORE_FILTERS;
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");

  const base = useMemo(() => (data ? (mine ? data.filter((b) => b.roles.length) : data) : null), [data, mine]);
  const rows = useMemo(() => {
    if (!base) return null;
    const f = filters.find((x) => x.id === filter) ?? filters[0];
    const q = query.trim().toLowerCase().replace(/^@/, "");
    return base.filter(
      (b) =>
        f.test(b) &&
        (!q || [b.title, b.repo, `#${b.issueNo}`, b.reviewer.login, b.developer.login].some((x) => x.toLowerCase().includes(q))),
    );
  }, [base, filters, filter, query]);

  // Hide filters that match nothing (except "All" and the one selected), so every chip leads somewhere.
  const chips = filters
    .map((f) => ({ ...f, n: base?.filter(f.test).length }))
    .filter((f) => f.id === "all" || f.id === filter || base === null || (f.n ?? 0) > 0);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {!mine && base && base.length > 0 && <Stats data={base} />}

      {(base === null || base.length > 0) && (
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 sm:flex-wrap sm:overflow-visible" style={{ scrollbarWidth: "none" }} role="tablist" aria-label={mine ? "Filter my work" : "Filter bounties"}>
            {chips.map((f) => (
              <button
                key={f.id}
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={cx(
                  "inline-flex h-8 shrink-0 items-center gap-2 rounded-full px-3 text-[0.8125rem] transition-colors duration-150",
                  filter === f.id ? "bg-white/[0.09] text-text shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)]" : "text-muted hover:bg-white/[0.04] hover:text-text",
                )}
              >
                {f.label}
                {f.n !== undefined && <span className="num text-xs text-faint">{f.n}</span>}
              </button>
            ))}
          </div>
          <label className="relative block sm:w-64">
            <span className="sr-only">Search bounties</span>
            <Search size={14} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search issue, repo or @user"
              className="field h-9 w-full pl-8 text-[0.8125rem]"
            />
          </label>
        </div>
      )}

      {error && (
        <Callout tone="red" title="Could not load bounties" action={<button className="btn btn-secondary btn-sm" onClick={() => void load()}><RefreshCw size={13} aria-hidden /> Retry</button>}>
          {error}
        </Callout>
      )}

      {!rows ? (
        !error && (
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy>
            {[0, 1, 2].map((i) => <CardSkeleton key={i} />)}
          </ul>
        )
      ) : rows.length ? (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 xl:grid-cols-3">{rows.map((b) => <BountyCard key={b.id} b={b} />)}</ul>
      ) : base && base.length > 0 ? (
        <div className="card grid place-items-center gap-2 px-6 py-12 text-center">
          <p className="text-[0.9375rem] font-medium text-text">No bounty matches</p>
          <p className="text-sm text-faint">Try another filter or clear the search.</p>
          <button className="btn btn-secondary btn-sm mt-2" onClick={() => { setFilter("all"); setQuery(""); }}>Show all bounties</button>
        </div>
      ) : (
        <div className="card">
          <Empty mine={mine} signedIn={!!me?.user} filtered={filter !== "all"} />
        </div>
      )}
    </div>
  );
}

function Empty({ mine, signedIn, filtered }: { mine: boolean; signedIn: boolean; filtered: boolean }) {
  const text = !mine
    ? { t: "Fund the first bounty", b: "Pick an issue in a public repository you maintain. The reviewer and developer accept the terms before any money moves." }
    : !signedIn
      ? { t: "Sign in to see your work", b: "Bounties where you are the maintainer, developer or reviewer show up here." }
      : filtered
        ? { t: "Nothing needs you right now", b: "When a review, revision or approval is waiting on you, it appears in this filter." }
        : { t: "You are not on any bounty yet", b: "Maintainers create bounties and name a developer and reviewer by GitHub account." };
  return (
    <div className="grid place-items-center gap-3 px-6 py-16 text-center">
      <span className="grid size-10 place-items-center rounded-xl bg-white/[0.05] text-muted" aria-hidden>
        <Inbox size={18} />
      </span>
      <p className="text-[0.9375rem] font-medium text-text">{text.t}</p>
      <p className="max-w-sm text-sm text-faint">{text.b}</p>
      <Link href="/app/bounties/new" className="btn btn-primary btn-sm mt-2">
        <Plus size={14} aria-hidden /> Create bounty
      </Link>
    </div>
  );
}
