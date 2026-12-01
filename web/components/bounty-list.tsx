"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Inbox, Plus, RefreshCw } from "lucide-react";
import { api } from "@/lib/client/api";
import type { BountySummary, Phase, Tone } from "@/lib/types";
import { useApp } from "./providers";
import { Amount, Avatar, Callout, Pill, SharePill, cx, until } from "./ui";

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
    load();
  }, [me?.user?.login]);
  return { data, error, load };
}

function Row({ b }: { b: BountySummary }) {
  const { me } = useApp();
  const share = (s: BountySummary["developer"], role: string) => (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar login={s.login} size={22} github={me?.mode === "live"} />
      <div className="min-w-0">
        <p className="truncate text-[0.8125rem] text-text">
          <Amount units={s.amount} /> <span className="text-faint">· {role}</span>
        </p>
        <p className="truncate text-xs text-faint">@{s.login}</p>
      </div>
      <span className="ml-auto lg:ml-2">
        <SharePill share={s.share} />
      </span>
    </div>
  );
  return (
    <li>
      <Link
        href={`/app/bounties/${b.id}`}
        className="grid gap-4 px-4 py-4 transition-colors duration-150 hover:bg-white/[0.025] focus-visible:bg-white/[0.03] sm:px-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] lg:items-center"
      >
        <div className="min-w-0">
          <p className="truncate text-[0.9375rem] font-medium text-text">{b.title}</p>
          <p className="mt-0.5 truncate text-[0.8125rem] text-faint">
            {b.repo} #{b.issueNo} · <Amount units={b.totalUnits} />
          </p>
        </div>
        {share(b.reviewer, "reviewer")}
        {share(b.developer, "developer")}
        <div className="flex items-center justify-between gap-3 lg:block">
          <PhasePill phase={b.phase} />
          <p className="mt-1 truncate text-xs text-faint">{b.phase === "active" ? `${b.nextAction} · expires ${until(b.expiresAt)}` : b.nextAction}</p>
        </div>
      </Link>
    </li>
  );
}

const FILTERS = [
  { id: "all", label: "All mine" },
  { id: "review", label: "Needs my review" },
  { id: "revision", label: "Needs revision" },
  { id: "approval", label: "Awaiting my approval" },
] as const;

export function BountyList({ mine = false }: { mine?: boolean }) {
  const { data, error, load } = useBounties();
  const { me } = useApp();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const rows = useMemo(() => {
    if (!data) return null;
    if (!mine) return data;
    const m = data.filter((b) => b.roles.length);
    return filter === "all" ? m : m.filter((b) => b.needs.includes(filter));
  }, [data, mine, filter]);

  return (
    <div className="grid gap-5">
      {mine && (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter my work">
          {FILTERS.map((f) => {
            const n = data?.filter((b) => b.roles.length && (f.id === "all" || b.needs.includes(f.id))).length;
            return (
              <button
                key={f.id}
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={cx(
                  "inline-flex h-8 items-center gap-2 rounded-full px-3 text-[0.8125rem] transition-colors",
                  filter === f.id ? "bg-white/[0.09] text-text shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)]" : "text-muted hover:bg-white/[0.04] hover:text-text",
                )}
              >
                {f.label}
                {n !== undefined && <span className="num text-xs text-faint">{n}</span>}
              </button>
            );
          })}
        </div>
      )}
      {error && <Callout tone="red" title="Could not load bounties" action={<button className="btn btn-secondary btn-sm" onClick={load}><RefreshCw size={13} aria-hidden /> Retry</button>}>{error}</Callout>}
      <div className="card overflow-hidden">
        <div className="hidden grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-4 border-b border-line px-5 py-2.5 text-xs text-faint lg:grid">
          <span>Issue</span>
          <span>Reviewer share</span>
          <span>Developer share</span>
          <span>Status</span>
        </div>
        {!rows ? (
          <ul className="grid gap-px">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex items-center gap-4 px-5 py-5">
                <span className="skeleton h-4 w-1/3" />
                <span className="skeleton ml-auto h-4 w-24" />
              </li>
            ))}
          </ul>
        ) : rows.length ? (
          <ul className="divide-y divide-line">{rows.map((b) => <Row key={b.id} b={b} />)}</ul>
        ) : (
          <Empty mine={mine} signedIn={!!me?.user} filtered={filter !== "all"} />
        )}
      </div>
    </div>
  );
}

function Empty({ mine, signedIn, filtered }: { mine: boolean; signedIn: boolean; filtered: boolean }) {
  const text = !mine
    ? { t: "No bounties yet", b: "Fund an issue in a public repository you maintain. Contributors accept the terms before any money moves." }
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
