"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { ChevronDown, LogOut, Plus, RefreshCw, Wallet as WalletIcon, ShieldCheck, TriangleAlert } from "lucide-react";
import { chain, shortHex } from "@/lib/chain";
import { demoWalletsEnabled } from "@/lib/client/wallet";
import { formatAmount } from "@/lib/money";
import type { Role } from "@/lib/types";
import { useApp, type WalletIssue } from "./providers";
import { Avatar, Callout, Github, Logo, cx } from "./ui";

function Popover({ trigger, children, label }: { trigger: (open: boolean) => ReactNode; children: (close: () => void) => ReactNode; label: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", off);
    return () => {
      document.removeEventListener("mousedown", off);
      document.removeEventListener("keydown", off);
    };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button type="button" aria-expanded={open} aria-haspopup="dialog" aria-label={label} onClick={() => setOpen((o) => !o)} className="btn btn-sm hdr-btn gap-2 px-2.5">
        {trigger(open)}
      </button>
      {open && (
        <div role="dialog" aria-label={label} className="card animate-content-show absolute right-0 top-[calc(100%+8px)] z-50 w-[min(20rem,calc(100vw-2rem))] origin-top-right bg-raised p-1.5">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

const PERSONAS: { role: Role; login: string; label: string }[] = [
  { role: "maintainer", login: "maya-maintainer", label: "Maya · maintainer" },
  { role: "developer", login: "andi-dev", label: "Andi · developer" },
  { role: "reviewer", login: "budi-review", label: "Budi · reviewer" },
];

function Account() {
  const { me, signInDemo, signOut, busy } = useApp();
  if (!me) return <span className="skeleton h-8 w-28" />;
  if (!me.user && me.mode === "live")
    return (
      <a href="/api/auth/github/login" className="btn btn-sm hdr-btn" aria-label="Sign in with GitHub">
        <Github size={14} aria-hidden /> <span className="hidden sm:inline">Sign in with GitHub</span>
      </a>
    );
  return (
    <Popover
      label="Account"
      trigger={() =>
        me.user ? (
          <>
            <Avatar login={me.user.login} size={20} />
            <span className="hidden max-w-[9rem] truncate sm:inline">{me.user.login}</span>
            <ChevronDown size={13} aria-hidden className="text-faint" />
          </>
        ) : (
          <>
            <Github size={14} aria-hidden /> <span className="hidden sm:inline">{busy === "signin" ? "Signing in…" : "Sign in"}</span>
          </>
        )
      }
    >
      {(close) => (
        <div className="grid gap-0.5 text-sm">
          {me.mode === "fixture" && (
            <>
              <p className="px-2.5 pb-1 pt-1.5 text-xs text-faint">Local demo · sign in as</p>
              {PERSONAS.map((p) => (
                <button
                  key={p.role}
                  onClick={async () => {
                    close();
                    await signInDemo(p.role);
                  }}
                  className={cx("flex items-center gap-2.5 rounded-md px-2.5 py-2 text-left hover:bg-[rgb(243_245_247/0.06)]", me.user?.login === p.login && "text-mint")}
                >
                  <Avatar login={p.login} size={22} />
                  {p.label}
                </button>
              ))}
            </>
          )}
          {me.user && (
            <button
              onClick={async () => {
                close();
                await signOut();
              }}
              className="mt-1 flex items-center gap-2.5 rounded-md border-t border-line px-2.5 py-2 text-left text-muted hover:bg-[rgb(243_245_247/0.06)] hover:text-text"
            >
              <LogOut size={14} aria-hidden /> Sign out
            </button>
          )}
        </div>
      )}
    </Popover>
  );
}

function WalletButton() {
  const { wallet, chainId, me, balances, connect, switchChain, bindWallet, refreshBalances, busy } = useApp();
  const wrongChain = wallet && chainId !== chain.id;
  const bound = !!(wallet && me?.user?.wallet && me.user.wallet.toLowerCase() === wallet.address.toLowerCase());
  if (!wallet)
    return (
      <button className="btn btn-sm hdr-btn px-2.5" aria-label="Connect wallet" onClick={() => connect()} disabled={busy === "connect"}>
        <WalletIcon size={14} aria-hidden /> <span className="hidden sm:inline">{busy === "connect" ? "Connecting…" : "Connect wallet"}</span>
      </button>
    );
  const lowGas = balances && balances.native === 0n;
  const lowToken = balances && balances.token === 0n;
  return (
    <Popover
      label="Wallet"
      trigger={() => (
        <>
          <span aria-hidden className={cx("size-2 rounded-full", wrongChain ? "bg-amber" : "bg-mint")} />
          <span className="font-mono text-[0.8125rem]">{shortHex(wallet.address, 4, 3)}</span>
          {wrongChain && <span className="sr-only">Wrong network</span>}
        </>
      )}
    >
      {() => (
        <div className="grid gap-2 p-2 text-[0.8125rem]">
          <div className="flex items-center justify-between">
            <span className="text-faint">{wallet.kind === "demo" ? "Local demo wallet" : "Browser wallet"}</span>
            <span className="font-mono text-text">{shortHex(wallet.address)}</span>
          </div>
          {wrongChain ? (
            <button className="btn btn-primary btn-sm w-full" onClick={switchChain} disabled={busy === "chain"}>
              <TriangleAlert size={14} aria-hidden /> Switch to {chain.name}
            </button>
          ) : (
            <p className="flex items-center gap-1.5 text-muted">
              <span aria-hidden className="size-1.5 rounded-full bg-mint" /> {chain.label} · {chain.id}
            </p>
          )}
          {me?.user &&
            (bound ? (
              <p className="flex items-center gap-1.5 text-mint">
                <ShieldCheck size={14} aria-hidden /> Linked to @{me.user.login}
              </p>
            ) : (
              <button className="btn btn-secondary btn-sm w-full" onClick={() => bindWallet()} disabled={busy === "bind" || !!wrongChain}>
                {busy === "bind" ? "Waiting for signature…" : "Verify this wallet"}
              </button>
            ))}
          <div className="grid grid-cols-2 gap-2 border-t border-line pt-2">
            <div>
              <p className="text-faint">Gas</p>
              <p className={cx("num", lowGas ? "text-amber" : "text-text")}>{balances ? `${(Number(balances.native) / 1e18).toFixed(4)} ${chain.native.symbol}` : "—"}</p>
            </div>
            <div>
              <p className="text-faint">Payout token</p>
              <p className={cx("num", lowToken ? "text-amber" : "text-text")}>{balances ? `${formatAmount(balances.token)} tUSD8` : "—"}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button className="btn btn-ghost btn-sm flex-1" onClick={refreshBalances}>
              <RefreshCw size={13} aria-hidden /> Refresh balance
            </button>
            {chain.faucet && (lowGas || lowToken) && (
              <a className="btn btn-ghost btn-sm flex-1 text-mint" href={chain.faucet} target="_blank" rel="noreferrer">
                Get test tokens
              </a>
            )}
          </div>
        </div>
      )}
    </Popover>
  );
}

const TABS = [
  { href: "/app", label: "Explore" },
  { href: "/app/work", label: "My work" },
];

export function AppHeader() {
  const path = usePathname();
  const { error, setError } = useApp();
  return (
    <header className="app-header-in sticky top-0 z-40 border-b border-line bg-[rgb(7_8_10/0.82)] backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:px-6">
        <Link href="/" aria-label="Bountwin home" className="flex h-9 items-center rounded-md pr-1">
          <Logo />
        </Link>
        <span aria-hidden className="mx-3 hidden h-5 w-px bg-white/[0.1] sm:block" />
        <nav aria-label="Workspace" className="hidden items-center gap-0.5 sm:flex">
          {TABS.map((t) => {
            const on = path === t.href;
            return (
              <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} className={cx("relative inline-flex h-8 items-center rounded-md px-3 text-sm transition-colors", on ? "text-text" : "text-muted hover:text-text")}>
                {on && <motion.span layoutId="tab-bg" className="absolute inset-0 rounded-md bg-[rgb(243_245_247/0.07)]" transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1] }} />}
                <span className="relative">{t.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Link href="/app/bounties/new" className="btn btn-light btn-sm px-2.5 sm:px-3" aria-label="Create bounty">
            <Plus size={15} aria-hidden /> <span className="hidden sm:inline">Create bounty</span>
          </Link>
          <WalletButton />
          <Account />
        </div>
      </div>
      <nav aria-label="Workspace" className="mx-auto flex max-w-6xl gap-1 px-4 pb-2 sm:hidden">
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} aria-current={path === t.href ? "page" : undefined} className={cx("rounded-md px-3 py-1 text-sm", path === t.href ? "bg-[rgb(243_245_247/0.07)] text-text" : "text-muted")}>
            {t.label}
          </Link>
        ))}
      </nav>
      {error && (
        <div className="mx-auto max-w-6xl px-4 pb-3 sm:px-6" role="alert">
          <Callout tone="red" title={error} action={<button className="btn btn-ghost btn-sm" onClick={() => setError(null)}>Dismiss</button>} />
        </div>
      )}
    </header>
  );
}

/** Explains the one thing standing between the viewer and an action, with the button that fixes it. */
export function WalletGate({ issue, children }: { issue: WalletIssue; children?: ReactNode }) {
  const { connect, switchChain, bindWallet, busy, me } = useApp();
  if (!issue) return <>{children}</>;
  const map: Record<NonNullable<WalletIssue>["kind"], { title: string; body: string; action: ReactNode }> = {
    signin: {
      title: "Sign in to act on this bounty",
      body: "Anyone can read this page. Actions need the GitHub account named in the terms.",
      action:
        me?.mode === "fixture" ? (
          <span className="text-[0.8125rem] text-muted">Use the account menu to pick a demo role.</span>
        ) : (
          <a href="/api/auth/github/login" className="btn btn-secondary btn-sm">
            <Github size={14} aria-hidden /> Sign in with GitHub
          </a>
        ),
    },
    install: {
      title: "No wallet found",
      body: "Install MetaMask to sign and send transactions. You can keep browsing without it.",
      action: (
        <a href="https://metamask.io/download/" target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
          Install MetaMask
        </a>
      ),
    },
    connect: {
      title: "Connect your wallet",
      body: demoWalletsEnabled ? "Pick a demo role in the account menu to load its local wallet." : "Connect the wallet you want to use for this bounty.",
      action: (
        <button className="btn btn-secondary btn-sm" onClick={() => connect()} disabled={busy === "connect"}>
          Connect wallet
        </button>
      ),
    },
    chain: {
      title: `Your wallet is on another network`,
      body: `Bountwin runs on ${chain.label} (chain ${chain.id}).`,
      action: (
        <button className="btn btn-primary btn-sm" onClick={switchChain} disabled={busy === "chain"}>
          Switch to {chain.name}
        </button>
      ),
    },
    bind: {
      title: "Verify that this wallet is yours",
      body: "Sign a one-time message. It proves control of the address and does not move funds.",
      action: (
        <button className="btn btn-primary btn-sm" onClick={() => bindWallet()} disabled={busy === "bind"}>
          {busy === "bind" ? "Waiting for signature…" : "Sign to verify"}
        </button>
      ),
    },
    mismatch: {
      title: "This action needs a different wallet",
      body: issue.kind === "mismatch" ? `Switch your wallet to ${shortHex(issue.expected)}, the address named in the terms.` : "",
      action: null,
    },
  };
  const m = map[issue.kind];
  return <Callout tone={issue.kind === "chain" || issue.kind === "mismatch" ? "amber" : "neutral"} title={m.title} action={m.action}>{m.body}</Callout>;
}
