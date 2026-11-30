"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  Check, Clock3, Copy, FilePlus2, GitMerge, Lock, LogIn, MessageSquareCheck, ShieldCheck, Undo2, Users, Vault, Wallet,
} from "lucide-react";
import { Avatar, Github, cx } from "../ui";
import { Stripes } from "./stripes";

/* =====================================================================================
   Scroll-driven product walkthrough: chapters on the left, a sticky app window on the
   right where a scripted cursor uses Bountwin from sign-in to a settled bounty.
   ===================================================================================== */

const EASE = [0.23, 1, 0.32, 1] as const;
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Base = { cursor: string | null; press: boolean };
type Beat<S> = [number, Partial<S>];

const click = <S extends Base>(key: string, t: number): Beat<S>[] => [
  [t, { cursor: key, press: false } as Partial<S>],
  [t + 800, { press: true } as Partial<S>],
  [t + 1000, { press: false } as Partial<S>],
];

/** Plays timed state patches while `playing`; loops; reduced motion jumps to the final frame. */
function useTimeline<S extends Base>(initial: S, beats: Beat<S>[], playing: boolean, loopMs: number) {
  const [s, setS] = useState(initial);
  useEffect(() => {
    if (!playing) return;
    if (reducedMotion()) {
      setS(beats.reduce((acc, [, p]) => ({ ...acc, ...p }), { ...initial, cursor: null }));
      return;
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    const run = () => {
      setS(initial);
      for (const [t, p] of beats) timers.push(setTimeout(() => setS((x) => ({ ...x, ...p })), t));
      timers.push(setTimeout(run, loopMs));
    };
    run();
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);
  return s;
}

/* ------------------------------------------------------------------ cursor + targets */
type Reg = (key: string) => (el: HTMLElement | null) => void;

function useCursor(stage: React.RefObject<HTMLDivElement | null>, target: string | null) {
  const els = useRef(new Map<string, HTMLElement>());
  const [pos, setPos] = useState({ x: 40, y: 60 });
  const reg: Reg = useCallback((key) => (el) => {
    if (el) els.current.set(key, el);
    else els.current.delete(key);
  }, []);
  useLayoutEffect(() => {
    const el = target ? els.current.get(target) : null;
    const st = stage.current;
    if (!el || !st) return;
    const a = el.getBoundingClientRect();
    const b = st.getBoundingClientRect();
    setPos({ x: a.left - b.left + Math.min(a.width * 0.62, a.width - 10), y: a.top - b.top + a.height * 0.58 });
  }, [target, stage]);
  return { reg, pos };
}

function Cursor({ x, y, press, show }: { x: number; y: number; press: boolean; show: boolean }) {
  return (
    <motion.div
      aria-hidden
      className="pointer-events-none absolute left-0 top-0 z-30"
      initial={false}
      animate={{ x, y, opacity: show ? 1 : 0 }}
      transition={{ x: { duration: 0.75, ease: [0.65, 0, 0.35, 1] }, y: { duration: 0.75, ease: [0.65, 0, 0.35, 1] }, opacity: { duration: 0.2 } }}
    >
      <AnimatePresence>
        {press && (
          <motion.span
            key="ring"
            className="absolute -left-3 -top-3 size-6 rounded-full border-2 border-mint"
            initial={{ scale: 0.4, opacity: 0.9 }}
            animate={{ scale: 1.6, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5, ease: EASE }}
          />
        )}
      </AnimatePresence>
      <motion.svg width="20" height="22" viewBox="0 0 20 22" animate={{ scale: press ? 0.82 : 1 }} transition={{ duration: 0.12 }} style={{ filter: "drop-shadow(0 3px 6px rgb(0 0 0 / 0.6))" }}>
        <path d="M2 1.5 L2 17.5 L6.4 13.6 L9.3 20 L12.2 18.7 L9.4 12.4 L15.2 12.4 Z" fill="#fff" stroke="#07080a" strokeWidth="1.4" strokeLinejoin="round" />
      </motion.svg>
    </motion.div>
  );
}

/* ------------------------------------------------------------------ mini app parts */
function Btn({ k, reg, s, children, tone = "mint", className }: { k: string; reg: Reg; s: Base; children: ReactNode; tone?: "mint" | "light" | "ghost"; className?: string }) {
  const pressed = s.press && s.cursor === k;
  return (
    <span
      ref={reg(k)}
      className={cx(
        "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[0.8125rem] font-medium transition-transform duration-100",
        tone === "mint" && "bg-mint text-mint-ink shadow-[0_0_0_2px_rgb(0_0_0/0.5),inset_0_1px_0.4px_rgb(255_255_255/0.75)]",
        tone === "light" && "bg-[#e6e6e6] text-[#2f3031] shadow-[0_0_0_2px_rgb(0_0_0/0.5),inset_0_1px_0.4px_#fff]",
        tone === "ghost" && "bg-white/[0.06] text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]",
        pressed && "scale-95 brightness-90",
        className,
      )}
    >
      {children}
    </span>
  );
}

function Typed({ text, on, speed = 55 }: { text: string; on: boolean; speed?: number }) {
  const [n, setN] = useState(on ? text.length : 0);
  useEffect(() => {
    if (!on) return setN(0);
    if (reducedMotion()) return setN(text.length);
    let i = 0;
    const id = setInterval(() => {
      setN(++i);
      if (i >= text.length) clearInterval(id);
    }, speed);
    return () => clearInterval(id);
  }, [on, text, speed]);
  return (
    <>
      {text.slice(0, n)}
      {on && n < text.length && <span className="ml-px inline-block h-3.5 w-px translate-y-0.5 bg-mint" />}
    </>
  );
}

function Money({ v }: { v: number }) {
  const [x, setX] = useState(v);
  const from = useRef(v);
  useEffect(() => {
    const a = from.current;
    if (a === v || reducedMotion()) return void ((from.current = v), setX(v));
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 700);
      setX(a + (v - a) * (1 - Math.pow(1 - p, 5)));
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = v;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [v]);
  return <span className="num">{x.toFixed(2)}</span>;
}

function Pill({ tone, children }: { tone: "mint" | "amber" | "neutral" | "blue"; children: ReactNode }) {
  const c = { mint: "text-mint bg-mint/10 ring-mint/25", amber: "text-amber bg-amber/10 ring-amber/25", neutral: "text-white/60 bg-white/[0.05] ring-white/10", blue: "text-blue bg-blue/10 ring-blue/25" }[tone];
  return (
    <motion.span layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.25, ease: EASE }} className={cx("inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-full px-2 text-[0.72rem] font-medium ring-1 ring-inset", c)}>
      {children}
    </motion.span>
  );
}

function Fade({ show, children, className }: { show: boolean; children: ReactNode; className?: string }) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div className={className} initial={{ opacity: 0, y: 6, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.35, ease: EASE }}>
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function WalletSheet({ show, title, lines, k, reg, s }: { show: boolean; title: string; lines: [string, string][]; k: string; reg: Reg; s: Base }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="absolute right-3 top-14 z-20 w-60 rounded-xl border border-white/10 bg-[#121316] p-3 shadow-[0_24px_60px_rgb(0_0_0/0.7)]"
          initial={{ opacity: 0, y: -8, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.97 }}
          transition={{ duration: 0.25, ease: EASE }}
        >
          <p className="flex items-center gap-1.5 text-[0.72rem] text-white/50">
            <Wallet size={12} aria-hidden /> Wallet · QDay Aevum
          </p>
          <p className="mt-1.5 text-[0.8125rem] font-medium text-white">{title}</p>
          <dl className="mt-2 grid gap-1 text-[0.72rem]">
            {lines.map(([a, b]) => (
              <div key={a} className="flex justify-between gap-2">
                <dt className="text-white/45">{a}</dt>
                <dd className="truncate font-mono text-white/80">{b}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 flex justify-end gap-2">
            <span className="inline-flex h-7 items-center rounded-md px-2.5 text-xs text-white/50">Reject</span>
            <Btn k={k} reg={reg} s={s} tone="light" className="h-7 px-2.5 text-xs">
              Confirm
            </Btn>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function TxLine({ state, label, hash }: { state: "none" | "pending" | "ok"; label: string; hash: string }) {
  return (
    <Fade show={state !== "none"}>
      <div className={cx("flex items-center gap-2 rounded-lg px-3 py-2 text-[0.75rem] ring-1 ring-inset transition-colors duration-300", state === "ok" ? "bg-mint/[0.07] text-mint ring-mint/20" : "bg-amber/[0.07] text-amber ring-amber/20")}>
        {state === "ok" ? <Check size={13} className="animate-icon-success" aria-hidden /> : <Clock3 size={13} className="animate-spin [animation-duration:2s]" aria-hidden />}
        <span className="font-medium">{label}: {state === "ok" ? "confirmed" : "pending"}</span>
        <span className="ml-auto font-mono text-white/45">{hash}</span>
      </div>
    </Fade>
  );
}

function AppBar({ who, wallet, chainOk = true }: { who: string | null; wallet?: string | null; chainOk?: boolean }) {
  return (
    <div className="flex h-11 items-center gap-2 border-b border-white/[0.07] px-3.5">
      <span className="flex items-center gap-1.5 text-[0.8125rem] font-semibold text-white">
        <svg width="16" height="16" viewBox="0 0 22 22" aria-hidden>
          <rect x="1" y="5" width="5" height="12" rx="2" fill="#83E9BC" />
          <rect x="8" y="5" width="13" height="12" rx="2" fill="#F3F5F7" />
        </svg>
        Bountwin
      </span>
      <span className="ml-auto flex items-center gap-2">
        <AnimatePresence mode="popLayout">
          {wallet && (
            <motion.span key={wallet} initial={{ opacity: 0, x: 6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="hidden h-7 items-center gap-1.5 whitespace-nowrap rounded-md bg-white/[0.06] px-2 font-mono text-[0.7rem] text-white/80 sm:inline-flex">
              <span className={cx("size-1.5 rounded-full", chainOk ? "bg-mint" : "bg-amber")} />
              {wallet}
            </motion.span>
          )}
          {who && (
            <motion.span key={who} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={{ duration: 0.3, ease: EASE }} className="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md bg-white/[0.06] pl-1 pr-2 text-[0.72rem] text-white/80">
              <Avatar login={who} size={18} />@{who}
            </motion.span>
          )}
        </AnimatePresence>
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ scenes */
type SceneProps = { playing: boolean; stage: React.RefObject<HTMLDivElement | null> };

function SceneShell({ s, pos, children }: { s: Base; pos: { x: number; y: number }; children: ReactNode }) {
  return (
    <>
      {children}
      <Cursor x={pos.x} y={pos.y} press={s.press} show={!!s.cursor} />
    </>
  );
}

// 1 · Sign in and prove the wallet
type S1 = Base & { signed: boolean; wallet: boolean; chainOk: boolean; sheet: boolean; linked: boolean };
const S1_INIT: S1 = { cursor: null, press: false, signed: false, wallet: false, chainOk: false, sheet: false, linked: false };
const S1_BEATS: Beat<S1>[] = [
  ...click<S1>("gh", 500), [1600, { signed: true }],
  ...click<S1>("connect", 2100), [3200, { wallet: true }],
  ...click<S1>("switch", 3700), [4800, { chainOk: true }],
  ...click<S1>("verify", 5300), [6300, { sheet: true }],
  ...click<S1>("sheet-ok", 6800), [7900, { sheet: false, linked: true, cursor: null }],
];
function SceneSignIn({ playing, stage }: SceneProps) {
  const s = useTimeline(S1_INIT, S1_BEATS, playing, 11000);
  const { reg, pos } = useCursor(stage, s.cursor);
  const step = (done: boolean, label: string, sub: string, action: ReactNode) => (
    <li className="flex items-center gap-3 border-b border-white/[0.06] py-3 last:border-0">
      <span className={cx("grid size-6 shrink-0 place-items-center rounded-full transition-colors duration-300", done ? "bg-mint text-mint-ink" : "bg-white/[0.07] text-white/40")}>
        {done ? <Check size={13} className="animate-icon-success" /> : <span className="size-1.5 rounded-full bg-current" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[0.8125rem] text-white">{label}</span>
        <span className="block truncate text-[0.72rem] text-white/45">{sub}</span>
      </span>
      {action}
    </li>
  );
  return (
    <SceneShell s={s} pos={pos}>
      <AppBar who={s.signed ? "maya-maintainer" : null} wallet={s.wallet ? "0x7099…79C8" : null} chainOk={s.chainOk} />
      <div className="relative p-5">
        <p className="text-[0.72rem] text-white/45">Before your first bounty</p>
        <p className="mt-1 text-base font-medium text-white">Sign in and prove your wallet</p>
        <ul className="mt-4">
          {step(s.signed, "GitHub account", s.signed ? "@maya-maintainer · id 9001" : "OAuth, server-side session", !s.signed && <Btn k="gh" reg={reg} s={s} tone="light"><Github size={13} /> Sign in</Btn>)}
          {step(s.wallet, "Wallet", s.wallet ? "MetaMask · 0x7099…79C8" : "Any EVM wallet", !s.wallet && <Btn k="connect" reg={reg} s={s} tone="ghost"><Wallet size={13} /> Connect</Btn>)}
          {step(s.chainOk, "Network", s.chainOk ? "QDay Aevum · chain 44005" : s.wallet ? "Wallet is on another network" : "QDay Aevum testnet", s.wallet && !s.chainOk && <Btn k="switch" reg={reg} s={s}>Switch to QDay Aevum</Btn>)}
          {step(s.linked, "Ownership proof", s.linked ? "Linked to @maya-maintainer" : "One-time signature, no funds move", s.chainOk && !s.linked && <Btn k="verify" reg={reg} s={s}>Sign to verify</Btn>)}
        </ul>
        <Fade show={s.linked} className="mt-3">
          <div className="flex items-center gap-2 rounded-lg bg-mint/[0.07] px-3 py-2 text-[0.75rem] text-mint ring-1 ring-inset ring-mint/20">
            <ShieldCheck size={14} /> Ready. Domain, chain, nonce and expiry checked on the server.
          </div>
        </Fade>
        <WalletSheet show={s.sheet} title="Signature request" lines={[["Statement", "Link wallet to @maya…"], ["Chain ID", "44005"], ["Nonce", "k3Fq9aZ2"]]} k="sheet-ok" reg={reg} s={s} />
      </div>
    </SceneShell>
  );
}

// 2 · Create the bounty
type S2 = Base & { f: number; saved: boolean };
const S2_INIT: S2 = { cursor: null, press: false, f: 0, saved: false };
const S2_BEATS: Beat<S2>[] = [
  ...click<S2>("issue", 400), [1300, { f: 1 }],
  ...click<S2>("dev", 2000), [2900, { f: 2 }],
  ...click<S2>("rev", 3800), [4700, { f: 3 }],
  ...click<S2>("total", 5600), [6500, { f: 4 }],
  ...click<S2>("save", 7600), [8700, { saved: true, cursor: null }],
];
function SceneCreate({ playing, stage }: SceneProps) {
  const s = useTimeline(S2_INIT, S2_BEATS, playing, 12000);
  const { reg, pos } = useCursor(stage, s.cursor);
  const field = (k: string, label: string, text: string, on: boolean, mono = false) => (
    <label className="grid gap-1">
      <span className="text-[0.72rem] text-white/50">{label}</span>
      <span ref={reg(k)} className={cx("flex h-8 items-center rounded-md bg-black/40 px-2.5 text-[0.8125rem] text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)] transition-shadow", s.cursor === k && "shadow-[inset_0_0_0_1px_#83e9bc,0_0_0_3px_rgb(131_233_188/0.15)]", mono && "font-mono text-[0.75rem]")}>
        <Typed text={text} on={on} />
      </span>
    </label>
  );
  return (
    <SceneShell s={s} pos={pos}>
      <AppBar who="maya-maintainer" wallet="0x7099…79C8" />
      <div className="grid gap-4 p-5 sm:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <div className="grid content-start gap-3">
          <p className="text-base font-medium text-white">Create bounty</p>
          <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2">
            <label className="grid gap-1">
              <span className="text-[0.72rem] text-white/50">Repository</span>
              <span className="flex h-8 items-center rounded-md bg-black/40 px-2.5 text-[0.8125rem] text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)]">bountwin-labs/ledger-kit</span>
            </label>
            {field("issue", "Issue", "42", s.f >= 1)}
          </div>
          {field("dev", "Developer", "@andi-dev  0x3C44…93BC", s.f >= 2)}
          {field("rev", "Reviewer", "@budi-review  0x90F7…b906", s.f >= 3)}
          <div className="grid grid-cols-2 gap-2">
            {field("total", "Total (tUSD8)", "100", s.f >= 4)}
            <label className="grid gap-1">
              <span className="text-[0.72rem] text-white/50">Reviewer share</span>
              <span className="flex h-8 items-center rounded-md bg-black/40 px-2.5 text-[0.8125rem] text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)]">20%</span>
            </label>
          </div>
        </div>
        <div className="receipt grid content-start gap-2 self-start px-4 py-6 text-[0.75rem]">
          <p className="font-medium text-white">ledger-kit #42 → main</p>
          <p className="text-white/45">Invoice totals drift by one cent</p>
          <div className="my-1 border-t border-dashed border-white/15" />
          {[["Reviewer", 20], ["Developer", 80]].map(([k, v]) => (
            <div key={k} className="flex items-baseline gap-2">
              <span className="text-white/55">{k}</span>
              <span className="leader" />
              <span className="text-white"><Money v={s.f >= 4 ? (v as number) : 0} /></span>
            </div>
          ))}
          <div className="flex items-baseline gap-2 font-medium">
            <span className="text-white">Total</span>
            <span className="leader" />
            <span className="text-white"><Money v={s.f >= 4 ? 100 : 0} /></span>
          </div>
          <div className="mt-2">
            {s.saved ? <Pill tone="mint"><Check size={11} /> Draft saved · terms v1</Pill> : <Btn k="save" reg={reg} s={s}><FilePlus2 size={13} /> Save draft</Btn>}
          </div>
        </div>
      </div>
    </SceneShell>
  );
}

// 3 · Both contributors accept
type S3 = Base & { who: "andi-dev" | "budi-review"; dev: boolean; rev: boolean };
const S3_INIT: S3 = { cursor: null, press: false, who: "andi-dev", dev: false, rev: false };
const S3_BEATS: Beat<S3>[] = [
  ...click<S3>("acc-dev", 700), [1800, { dev: true }],
  [2700, { cursor: null, who: "budi-review" }],
  ...click<S3>("acc-rev", 3500), [4600, { rev: true, cursor: null }],
];
function SceneAccept({ playing, stage }: SceneProps) {
  const s = useTimeline(S3_INIT, S3_BEATS, playing, 8500);
  const { reg, pos } = useCursor(stage, s.cursor);
  const card = (login: string, role: string, amount: number, done: boolean, k: string, mine: boolean) => (
    <div className={cx("grid gap-3 rounded-xl p-4 ring-1 ring-inset transition-colors duration-300", mine && !done ? "bg-mint/[0.04] ring-mint/25" : "bg-white/[0.02] ring-white/[0.07]")}>
      <div className="flex items-center gap-2.5">
        <Avatar login={login} size={26} />
        <span className="min-w-0 flex-1">
          <span className="block text-[0.72rem] text-white/45">{role}</span>
          <span className="block truncate text-[0.8125rem] text-white">@{login}</span>
        </span>
        <span className="num text-sm text-white">{amount}.00</span>
      </div>
      <div className="flex items-center justify-between gap-2">
        {done ? <Pill tone="mint"><Check size={11} /> Accepted v1</Pill> : <Pill tone="neutral"><Clock3 size={11} /> Waiting</Pill>}
        {mine && !done && <Btn k={k} reg={reg} s={s}>Accept terms v1</Btn>}
      </div>
    </div>
  );
  return (
    <SceneShell s={s} pos={pos}>
      <AppBar who={s.who} wallet={s.who === "andi-dev" ? "0x3C44…93BC" : "0x90F7…b906"} />
      <div className="grid gap-4 p-5">
        <div className="rounded-xl bg-white/[0.02] px-4 py-3 ring-1 ring-inset ring-white/[0.07]">
          <p className="text-[0.72rem] text-white/45">Next action</p>
          <AnimatePresence mode="wait">
            <motion.p key={`${s.dev}${s.rev}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-0.5 text-[0.875rem] text-white">
              {s.dev && s.rev ? "Both contributors accepted. The maintainer can fund." : s.dev ? "Waiting for @budi-review to accept the terms" : "Waiting for @andi-dev and @budi-review to accept"}
            </motion.p>
          </AnimatePresence>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {card("andi-dev", "Developer", 80, s.dev, "acc-dev", s.who === "andi-dev")}
          {card("budi-review", "Reviewer", 20, s.rev, "acc-rev", s.who === "budi-review")}
        </div>
        <p className="text-[0.72rem] text-white/40">Terms v1 · hash 0xfd86…6524 · editing the draft resets both acceptances</p>
      </div>
    </SceneShell>
  );
}

// 4 · Fund the escrow
type S4 = Base & { sheet: 0 | 1 | 2; approve: "none" | "pending" | "ok"; fund: "none" | "pending" | "ok" };
const S4_INIT: S4 = { cursor: null, press: false, sheet: 0, approve: "none", fund: "none" };
const S4_BEATS: Beat<S4>[] = [
  ...click<S4>("fund", 600), [1700, { sheet: 1 }],
  ...click<S4>("ok1", 2200), [3300, { sheet: 0, approve: "pending" }], [4300, { approve: "ok" }], [4500, { sheet: 2 }],
  ...click<S4>("ok2", 5000), [6100, { sheet: 0, fund: "pending", cursor: null }], [7300, { fund: "ok" }],
];
function SceneFund({ playing, stage }: SceneProps) {
  const s = useTimeline(S4_INIT, S4_BEATS, playing, 10500);
  const { reg, pos } = useCursor(stage, s.cursor);
  const funded = s.fund === "ok";
  return (
    <SceneShell s={s} pos={pos}>
      <AppBar who="maya-maintainer" wallet="0x7099…79C8" />
      <div className="relative grid gap-4 p-5">
        <div className="grid grid-cols-3 overflow-hidden rounded-xl bg-white/[0.06] ring-1 ring-inset ring-white/[0.07]">
          {[["Total", 100], ["Paid", 0], ["Remaining", funded ? 100 : 0]].map(([k, v], i) => (
            <div key={k as string} className={cx("bg-[#0e0f12] px-4 py-3", i > 0 && "border-l border-white/[0.06]")}>
              <p className="text-[0.72rem] text-white/45">{k}</p>
              <p className="mt-0.5 text-lg font-medium text-white"><Money v={v as number} /></p>
            </div>
          ))}
        </div>
        <div className="grid gap-3 rounded-xl bg-mint/[0.03] p-4 ring-1 ring-inset ring-mint/20">
          <p className="text-[0.8125rem] font-medium text-white">Fund the escrow</p>
          <p className="text-[0.75rem] leading-relaxed text-white/55">Both accepted terms v1. Approve 100.00 tUSD8, then lock it. Deadline 2026-12-14 14:19 UTC.</p>
          {s.approve === "none" ? <Btn k="fund" reg={reg} s={s} className="w-fit"><Lock size={13} /> Approve and fund 100.00 tUSD8</Btn> : null}
          <div className="grid gap-2">
            <TxLine state={s.approve} label="Allowance" hash="0x41c2…a9e0" />
            <TxLine state={s.fund} label="Funding" hash="0xe172…d744" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 text-[0.75rem]">
          {[["@budi-review", "20.00"], ["@andi-dev", "80.00"]].map(([w, a]) => (
            <div key={w} className="flex items-center justify-between rounded-lg bg-white/[0.02] px-3 py-2 ring-1 ring-inset ring-white/[0.07]">
              <span className="text-white/70">{w} <span className="num text-white">{a}</span></span>
              {funded ? <Pill tone="neutral"><Lock size={10} /> Locked</Pill> : <Pill tone="neutral">Not funded</Pill>}
            </div>
          ))}
        </div>
        <WalletSheet show={s.sheet === 1} title="Approve tUSD8 spending" lines={[["Spender", "Escrow 0x5FC8…5707"], ["Amount", "100.00 tUSD8"]]} k="ok1" reg={reg} s={s} />
        <WalletSheet show={s.sheet === 2} title="fund(…)" lines={[["Total", "100.00 tUSD8"], ["Split", "80 / 20"], ["Terms", "0xfd86…6524"]]} k="ok2" reg={reg} s={s} />
      </div>
    </SceneShell>
  );
}

// 5 · Review gets paid
type S5 = Base & { who: "budi-review" | "maya-maintainer"; f: number; attached: boolean; sheet: boolean; pay: "none" | "pending" | "ok" };
const S5_INIT: S5 = { cursor: null, press: false, who: "budi-review", f: 0, attached: false, sheet: false, pay: "none" };
const S5_BEATS: Beat<S5>[] = [
  ...click<S5>("rid", 400), [1300, { f: 1 }],
  ...click<S5>("steps", 2300), [3200, { f: 2 }],
  ...click<S5>("attach", 4600), [5700, { attached: true, cursor: null }],
  [6500, { who: "maya-maintainer" }],
  ...click<S5>("pay", 7100), [8200, { sheet: true }],
  ...click<S5>("ok", 8700), [9800, { sheet: false, pay: "pending", cursor: null }], [11000, { pay: "ok" }],
];
function SceneReview({ playing, stage }: SceneProps) {
  const s = useTimeline(S5_INIT, S5_BEATS, playing, 14500);
  const { reg, pos } = useCursor(stage, s.cursor);
  const paid = s.pay === "ok";
  return (
    <SceneShell s={s} pos={pos}>
      <AppBar who={s.who} wallet={s.who === "budi-review" ? "0x90F7…b906" : "0x7099…79C8"} />
      <div className="relative grid gap-3 p-5">
        <AnimatePresence mode="wait" initial={false}>
          {!s.attached ? (
            <motion.div key="form" exit={{ opacity: 0, y: -6, filter: "blur(4px)" }} transition={{ duration: 0.25 }} className="grid gap-2.5 rounded-xl bg-white/[0.02] p-4 ring-1 ring-inset ring-white/[0.07]">
              <p className="text-[0.8125rem] font-medium text-white">Attach your GitHub review</p>
              <span ref={reg("rid")} className={cx("flex h-8 items-center rounded-md bg-black/40 px-2.5 font-mono text-[0.72rem] text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)]", s.cursor === "rid" && "shadow-[inset_0_0_0_1px_#83e9bc]")}>
                <Typed text="…/pull/57#pullrequestreview-2104837715" on={s.f >= 1} speed={30} />
              </span>
              <span ref={reg("steps")} className={cx("min-h-[3.25rem] rounded-md bg-black/40 px-2.5 py-2 text-[0.75rem] leading-relaxed text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)]", s.cursor === "steps" && "shadow-[inset_0_0_0_1px_#83e9bc]")}>
                <Typed text="JPY invoice, 3 × ¥333, export CSV. Actual: UI ¥999 · CSV ¥1,000. Expected: both ¥999." on={s.f >= 2} speed={22} />
              </span>
              <Btn k="attach" reg={reg} s={s} className="w-fit"><MessageSquareCheck size={13} /> Attach review</Btn>
            </motion.div>
          ) : (
            <motion.div key="ev" initial={{ opacity: 0, y: 8, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.35, ease: EASE }} className="grid gap-2 rounded-xl bg-white/[0.02] p-4 ring-1 ring-inset ring-white/[0.07] text-[0.75rem]">
              <div className="flex flex-wrap items-center gap-2">
                <Avatar login="budi-review" size={20} />
                <span className="text-white">@budi-review · PR #57 · 3f9c2a1</span>
                <Pill tone="amber">Changes requested</Pill>
              </div>
              <p className="text-white/55">UI ¥999 · CSV ¥1,000 · expected both ¥999 · evidence 0xc93e…41af</p>
            </motion.div>
          )}
        </AnimatePresence>
        <Fade show={s.who === "maya-maintainer"}>
          <div className="grid gap-3 rounded-xl bg-mint/[0.03] p-4 ring-1 ring-inset ring-mint/20">
            <p className="text-[0.8125rem] font-medium text-white">Accept the review</p>
            <p className="text-[0.75rem] text-white/55">A useful review can be paid even when the code needs more work.</p>
            {s.pay === "none" && <Btn k="pay" reg={reg} s={s} className="w-fit">Accept review and pay 20.00</Btn>}
            <TxLine state={s.pay} label="Review payout" hash="0xd6f9…d818" />
          </div>
        </Fade>
        <div className="grid grid-cols-2 gap-3 text-[0.75rem]">
          <div className="flex items-center justify-between rounded-lg bg-white/[0.02] px-3 py-2 ring-1 ring-inset ring-white/[0.07]">
            <span className="text-white/70">Reviewer <span className="num text-white">20.00</span></span>
            {paid ? <Pill tone="mint"><Check size={11} /> Paid</Pill> : <Pill tone="neutral"><Lock size={10} /> Locked</Pill>}
          </div>
          <div className="flex items-center justify-between rounded-lg bg-white/[0.02] px-3 py-2 ring-1 ring-inset ring-white/[0.07]">
            <span className="text-white/70">Developer <span className="num text-white">80.00</span></span>
            <Pill tone="neutral"><Lock size={10} /> Locked</Pill>
          </div>
        </div>
        <WalletSheet show={s.sheet} title="releaseReview(…)" lines={[["To", "@budi-review 0x90F7…"], ["Amount", "20.00 tUSD8"], ["Evidence", "0xc93e…41af"]]} k="ok" reg={reg} s={s} />
      </div>
    </SceneShell>
  );
}

// 6 · Merge, release, settle
type S6 = Base & { merged: boolean; sheet: boolean; pay: "none" | "pending" | "ok"; copied: boolean };
const S6_INIT: S6 = { cursor: null, press: false, merged: false, sheet: false, pay: "none", copied: false };
const S6_BEATS: Beat<S6>[] = [
  [900, { merged: true }],
  ...click<S6>("release", 1800), [2900, { sheet: true }],
  ...click<S6>("ok", 3400), [4500, { sheet: false, pay: "pending", cursor: null }], [5700, { pay: "ok" }],
  ...click<S6>("copy", 6600), [7700, { copied: true, cursor: null }],
];
function SceneSettle({ playing, stage }: SceneProps) {
  const s = useTimeline(S6_INIT, S6_BEATS, playing, 11000);
  const { reg, pos } = useCursor(stage, s.cursor);
  const done = s.pay === "ok";
  return (
    <SceneShell s={s} pos={pos}>
      <AppBar who="maya-maintainer" wallet="0x7099…79C8" />
      <div className="relative grid gap-3 p-5">
        <div className="flex items-center gap-3 rounded-xl bg-white/[0.02] px-4 py-3 ring-1 ring-inset ring-white/[0.07] text-[0.8125rem]">
          <GitMerge size={15} className="text-white/50" />
          <span className="min-w-0 flex-1 truncate text-white">PR #57 · Fixes #42 · @andi-dev → main</span>
          {s.merged ? (
            <span className="relative">
              <span className="absolute inset-0 rounded-full bg-blue/30 motion-safe:animate-ping" />
              <Pill tone="blue"><GitMerge size={11} /> Merged</Pill>
            </span>
          ) : (
            <Pill tone="neutral">Open</Pill>
          )}
        </div>
        <Fade show={s.merged}>
          <div className="grid gap-3 rounded-xl bg-mint/[0.03] p-4 ring-1 ring-inset ring-mint/20">
            <p className="text-[0.8125rem] font-medium text-white">Release developer payout</p>
            <p className="text-[0.75rem] text-white/55">GitHub confirms the merge. The merge alone never moves money.</p>
            {s.pay === "none" && <Btn k="release" reg={reg} s={s} className="w-fit"><GitMerge size={13} /> Release developer payout 80.00</Btn>}
            <TxLine state={s.pay} label="Developer payout" hash="0x228c…fbbb" />
          </div>
        </Fade>
        <div className="grid grid-cols-4 overflow-hidden rounded-xl ring-1 ring-inset ring-white/[0.07]">
          {[["Total", 100], ["Paid", done ? 100 : 20], ["Remaining", done ? 0 : 80], ["Refunded", 0]].map(([k, v], i) => (
            <div key={k as string} className={cx("bg-[#0e0f12] px-3 py-2.5", i > 0 && "border-l border-white/[0.06]")}>
              <p className="text-[0.68rem] text-white/45">{k}</p>
              <p className="text-[0.95rem] font-medium text-white"><Money v={v as number} /></p>
            </div>
          ))}
        </div>
        <Fade show={done}>
          <div className="flex items-center gap-2 rounded-xl bg-white/[0.02] px-4 py-2.5 ring-1 ring-inset ring-white/[0.07] text-[0.75rem]">
            <Pill tone="mint"><Check size={11} /> Settled</Pill>
            <span className="truncate font-mono text-white/50">/app/bounties/bwypampbww</span>
            <span className="ml-auto">
              {s.copied ? <Pill tone="mint"><Check size={11} /> Copied</Pill> : <Btn k="copy" reg={reg} s={s} tone="ghost" className="h-7 text-xs"><Copy size={12} /> Copy proof link</Btn>}
            </span>
          </div>
        </Fade>
        <WalletSheet show={s.sheet} title="releaseDeveloper(…)" lines={[["To", "@andi-dev 0x3C44…"], ["Amount", "80.00 tUSD8"], ["Merge", "a41d07e"]]} k="ok" reg={reg} s={s} />
      </div>
    </SceneShell>
  );
}

/* ------------------------------------------------------------------ chapters */
const CHAPTERS = [
  {
    tab: "Sign in", icon: <LogIn size={14} />, who: "Maintainer", url: "/app",
    title: "Sign in, then prove your wallet", body: "GitHub sign-in identifies you. One signature ties your wallet to that account, on the right network.",
    doing: "Sign in with GitHub, connect MetaMask, switch to QDay Aevum and sign a one-time message.", chain: "Nothing yet. The signature proves control and moves no funds.",
    Scene: SceneSignIn,
  },
  {
    tab: "Create", icon: <FilePlus2 size={14} />, who: "Maintainer", url: "/app/bounties/new",
    title: "Turn an issue into a bounty", body: "Pick a public repo you maintain, the issue, the two people and the split. The default is 80/20.",
    doing: "Choose ledger-kit #42, name @andi-dev and @budi-review with their wallets, set 100 tUSD8.", chain: "Still nothing. A draft costs nothing and can be edited or cancelled.",
    Scene: SceneCreate,
  },
  {
    tab: "Accept", icon: <Users size={14} />, who: "Developer + reviewer", url: "/app/bounties/bwypampbww",
    title: "Both contributors agree first", body: "Each contributor signs in, proves the named wallet and accepts the exact terms version.",
    doing: "Andi accepts terms v1, then Budi does. Any edit to the draft would reset both.", chain: "The terms hash that both accepted is the one the escrow will store.",
    Scene: SceneAccept,
  },
  {
    tab: "Fund", icon: <Vault size={14} />, who: "Maintainer", url: "/app/bounties/bwypampbww",
    title: "Lock 100 tUSD8 in escrow", body: "Approve the allowance, then fund. Paid is never shown before the receipt confirms.",
    doing: "Two wallet confirmations: approve, then fund with the agreed terms hash.", chain: "fund() stores both recipients, both amounts and the expiry. Terms are now fixed.",
    Scene: SceneFund,
  },
  {
    tab: "Review", icon: <MessageSquareCheck size={14} />, who: "Reviewer, then maintainer", url: "/app/bounties/bwypampbww",
    title: "A useful review gets paid", body: "Budi asks for changes and records how he tested. That work is worth paying for even though the code is not done.",
    doing: "Budi attaches his GitHub review. Maya accepts it and signs the release.", chain: "releaseReview() pays 20 to Budi. The developer's 80 stays locked.",
    Scene: SceneReview,
  },
  {
    tab: "Settle", icon: <GitMerge size={14} />, who: "Maintainer", url: "/app/bounties/bwypampbww",
    title: "Merge, release, share the proof", body: "When GitHub confirms the merge, the maintainer releases the developer share. The page stays public.",
    doing: "PR #57 merges on GitHub. Maya releases 80 to Andi and copies the proof link.", chain: "releaseDeveloper() pays 80. Funded 100 = paid 100 + locked 0 + refunded 0.",
    Scene: SceneSettle,
  },
];

function Stage({ i, playing }: { i: number; playing: boolean }) {
  const stage = useRef<HTMLDivElement>(null);
  const C = CHAPTERS[i];
  // A laptop: aluminium lid and bezel, a glass screen with a wallpaper "desktop",
  // the app window floating on it, a diagonal reflection over everything, and the base.
  return (
    <div className="relative px-[2%]">
      <div
        className="relative rounded-[22px] p-[9px] sm:p-[11px]"
        style={{
          background: "linear-gradient(180deg, #2b2d32 0%, #17181b 55%, #101113 100%)",
          boxShadow: "0 0 0 1px rgb(255 255 255 / 0.07), inset 0 1px 0 rgb(255 255 255 / 0.22), inset 0 -1px 0 rgb(0 0 0 / 0.6), 0 50px 90px -30px rgb(0 0 0 / 0.9), 0 0 80px -10px rgb(131 233 188 / 0.08)",
        }}
      >
        <span aria-hidden className="absolute left-1/2 top-[3px] size-[5px] -translate-x-1/2 rounded-full bg-[#050506] ring-1 ring-white/10 sm:top-[4px]" />
        <div className="relative isolate overflow-hidden rounded-[12px] bg-black" style={{ boxShadow: "inset 0 0 0 1px rgb(0 0 0 / 0.9)" }}>
          {/* desktop wallpaper */}
          <Stripes className="opacity-70" intensity={0.75} parallax={false} />
          <div aria-hidden className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_10%,rgb(0_0_0/0.15),rgb(0_0_0/0.7))]" />

          {/* app window */}
          <div className="relative p-3 sm:p-6">
            <div className="overflow-hidden rounded-xl border-[0.8px] border-white/[0.12] bg-[rgb(12_13_15/0.86)] shadow-[0_30px_60px_-20px_rgb(0_0_0/0.85),inset_0_1px_0_rgb(255_255_255/0.08)] backdrop-blur-xl [-webkit-font-smoothing:antialiased]">
              <div className="flex h-10 items-center gap-1.5 border-b border-white/[0.07] bg-white/[0.02] px-3.5">
                <i className="size-2.5 rounded-full bg-[#ff5f57]/80" />
                <i className="size-2.5 rounded-full bg-[#febc2e]/80" />
                <i className="size-2.5 rounded-full bg-[#28c840]/80" />
                <span className="mx-auto truncate rounded-md bg-white/[0.06] px-3 py-1 font-mono text-[0.7rem] text-white/55">bountwin · {C.url}</span>
              </div>
              <div ref={stage} className="relative min-h-[440px]">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div key={i} initial={{ opacity: 0, filter: "blur(6px)" }} animate={{ opacity: 1, filter: "blur(0px)" }} exit={{ opacity: 0, filter: "blur(6px)" }} transition={{ duration: 0.35, ease: EASE }}>
                    <C.Scene playing={playing} stage={stage} />
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>

          {/* glass: diagonal reflection, edge light and vignette */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 z-40"
            style={{
              background:
                "linear-gradient(118deg, rgb(255 255 255 / 0.11) 0%, rgb(255 255 255 / 0.045) 18%, rgb(255 255 255 / 0) 34%, rgb(255 255 255 / 0) 62%, rgb(255 255 255 / 0.03) 78%, rgb(255 255 255 / 0) 100%)",
              boxShadow: "inset 0 0 0 1px rgb(255 255 255 / 0.05), inset 0 0 60px rgb(0 0 0 / 0.45)",
            }}
          />
        </div>
      </div>
      {/* base and hinge */}
      <div aria-hidden className="relative -mx-[2%] h-3.5 rounded-b-[16px] sm:h-[18px]" style={{ background: "linear-gradient(180deg, #4a4c52 0%, #2a2b2f 45%, #141517 100%)", boxShadow: "inset 0 1px 0 rgb(255 255 255 / 0.25), 0 24px 40px -12px rgb(0 0 0 / 0.9)" }}>
        <span className="absolute left-1/2 top-0 h-1.5 w-[18%] -translate-x-1/2 rounded-b-lg bg-[#1a1b1e] shadow-[inset_0_1px_2px_rgb(0_0_0/0.8)]" />
      </div>
    </div>
  );
}

export function Journey() {
  const [active, setActive] = useState(0);
  const blocks = useRef<(HTMLDivElement | null)[]>([]);
  const [visible, setVisible] = useState(false);
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    blocks.current.forEach((b) => b && io.observe(b));
    const vis = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    vis.observe(section.current!);
    return () => {
      io.disconnect();
      vis.disconnect();
    };
  }, []);

  const jump = (i: number) => {
    const el = blocks.current[i];
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - window.innerHeight / 2 + el.offsetHeight / 2, behavior: reducedMotion() ? "auto" : "smooth" });
  };

  return (
    <MotionConfig reducedMotion="user">
      <section id="demo" ref={section} className="relative scroll-mt-20 px-4 pt-28 sm:px-6 lg:pt-48">
        <div className="text-center">
          <h2 className="rc-section-title">From sign-in to settled, in six steps.</h2>
          <p className="rc-section-sub">Scroll to watch one bounty go through the whole app.</p>
        </div>

        {/* sticky chapter tabs */}
        <div className="sticky top-[84px] z-30 mt-10 flex justify-center">
          <div className="hide-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-full border border-white/[0.08] bg-[#0c0d10]/85 p-1 shadow-[inset_0_1px_0_rgb(255_255_255/0.05),0_10px_30px_rgb(0_0_0/0.5)] backdrop-blur-md" role="tablist" aria-label="Walkthrough steps">
            {CHAPTERS.map((c, i) => (
              <button key={c.tab} role="tab" aria-selected={active === i} onClick={() => jump(i)} className={cx("relative flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] transition-colors duration-200", active === i ? "text-white" : "text-white/50 hover:text-white/80")}>
                {active === i && <motion.span layoutId="journey-tab" className="absolute inset-0 rounded-full bg-white/[0.09] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)]" transition={{ duration: 0.35, ease: EASE }} />}
                <span className="relative" aria-hidden>{c.icon}</span>
                <span className="relative">{c.tab}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="mx-auto mt-8 grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)] lg:gap-14">
          <div>
            {CHAPTERS.map((c, i) => (
              <div key={c.tab} ref={(el) => void (blocks.current[i] = el)} data-i={i} className="flex min-h-[78vh] flex-col justify-center py-10 lg:min-h-[640px]">
                <div className={cx("transition-opacity duration-500", active === i ? "opacity-100" : "lg:opacity-30")}>
                  <p className="flex items-center gap-2 text-[0.8125rem] text-mint">
                    <span aria-hidden>{c.icon}</span>
                    Step {i + 1} · {c.who}
                  </p>
                  <h3 className="mt-3 text-[1.75rem] font-semibold leading-tight tracking-[-0.02em] text-white">{c.title}</h3>
                  <p className="mt-3 text-[0.9375rem] leading-relaxed text-white/55">{c.body}</p>
                  <dl className="mt-6 grid gap-4 text-[0.875rem]">
                    <div className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-2.5">
                      <Users size={15} className="mt-0.5 text-white/40" aria-hidden />
                      <div>
                        <dt className="text-white">What you do</dt>
                        <dd className="mt-0.5 text-white/50">{c.doing}</dd>
                      </div>
                    </div>
                    <div className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-2.5">
                      <Undo2 size={15} className="mt-0.5 rotate-180 text-white/40" aria-hidden />
                      <div>
                        <dt className="text-white">On-chain</dt>
                        <dd className="mt-0.5 text-white/50">{c.chain}</dd>
                      </div>
                    </div>
                  </dl>
                </div>
                {/* phones and tablets: the stage sits under its own chapter */}
                <div className="mt-8 lg:hidden">
                  <Stage i={i} playing={visible && active === i} />
                </div>
              </div>
            ))}
          </div>
          <div className="hidden lg:block">
            <div className="sticky top-[170px]">
              <Stage i={active} playing={visible} />
              <p className="mt-4 text-center text-xs text-white/35">Simulation with example values. The real app runs the same steps against GitHub and the escrow.</p>
            </div>
          </div>
        </div>
      </section>
    </MotionConfig>
  );
}
