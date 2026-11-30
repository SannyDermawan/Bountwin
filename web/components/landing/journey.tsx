"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  Check, ChevronDown, Clock3, Copy, FilePlus2, GitMerge, GitPullRequest, Lock, LogIn, MessageSquareCheck, MessageSquareWarning,
  Plus, RefreshCw, ShieldCheck, TriangleAlert, Users, Vault, Wallet,
} from "lucide-react";
import { Avatar, Github, Logo, Pill, cx } from "../ui";

/* =====================================================================================
   Scroll-driven walkthrough. Right: a replica of the real Bountwin app, rendered at desktop
   size and scaled down like a screen recording, behind a glass front layer. A scripted cursor
   clicks through the same screens a maintainer, developer and reviewer use.
   ===================================================================================== */

const EASE = [0.23, 1, 0.32, 1] as const;
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ------------------------------------------------------------------ app model */
const PEOPLE = {
  maya: { login: "maya-maintainer", wallet: "0x7099…79C8" },
  andi: { login: "andi-dev", wallet: "0x3C44…93BC" },
  budi: { login: "repro-agent", wallet: "0x5732…1716" },
};
type Who = keyof typeof PEOPLE;

type App = {
  page: "explore" | "new" | "detail";
  user: Who | null;
  wallet: boolean;
  wrongNet: boolean;
  linked: boolean;
  step: 0 | 1 | 2;
  filled: boolean;
  acc: [boolean, boolean]; // developer, reviewer
  allowance: boolean;
  funded: boolean;
  review: boolean;
  revPaid: boolean;
  merged: boolean;
  devPaid: boolean;
  toast: boolean;
};
const BASE: App = { page: "explore", user: null, wallet: false, wrongNet: false, linked: false, step: 0, filled: false, acc: [false, false], allowance: false, funded: false, review: false, revPaid: false, merged: false, devPaid: false, toast: false };
const SIGNED: App = { ...BASE, user: "maya", wallet: true, linked: true };
const DRAFT: App = { ...SIGNED, page: "detail" };

type SheetSpec = { title: string; lines: [string, string][]; cta?: string };
type Act = { pre?: Partial<App>; target: string; sheet?: SheetSpec; tx?: string; post: Partial<App> };
type Chapter = { tab: string; icon: ReactNode; who: string; title: string; body: string; doing: string; chain: string; start: App; acts: Act[] };

const CHAPTERS: Chapter[] = [
  {
    tab: "Sign in", icon: <LogIn size={14} />, who: "Maintainer",
    title: "Sign in, then prove your wallet",
    body: "GitHub identifies you. One signature ties your wallet to that account, on the right network.",
    doing: "Sign in with GitHub, connect MetaMask, switch to QDay Aevum and sign a one-time message.",
    chain: "Nothing yet. The signature proves control and moves no funds.",
    start: BASE,
    acts: [
      { target: "account", post: { user: "maya" } },
      { target: "wallet", sheet: { title: "Connect to Bountwin", lines: [["Account", PEOPLE.maya.wallet], ["Site", "bountwin.app"]], cta: "Connect" }, post: { wallet: true, wrongNet: true } },
      { target: "wallet", sheet: { title: "Switch network", lines: [["From", "Ethereum"], ["To", "QDay Aevum · 44005"]], cta: "Switch" }, post: { wrongNet: false } },
      { target: "verify", sheet: { title: "Signature request", lines: [["Message", "Link wallet to @maya…"], ["Chain ID", "44005"], ["Nonce", "k3Fq9aZ2"]], cta: "Sign" }, post: { linked: true } },
    ],
  },
  {
    tab: "Create", icon: <FilePlus2 size={14} />, who: "Maintainer",
    title: "Turn an issue into a bounty",
    body: "Pick the issue, the developer and the reviewer, and the test that proves the bug. The reviewer can be an AI agent.",
    doing: "ledger-kit #42, @andi-dev and the agent @repro-agent, 100 tUSD8 paid on CI proof: tests/invoice-jpy.test.js must fail with 999 !== 1000.",
    chain: "Still nothing. A draft costs nothing and can be edited or cancelled.",
    start: { ...SIGNED, page: "new" },
    acts: [
      { target: "repo", post: { filled: true } },
      { target: "next", post: { step: 1 } },
      { target: "next", post: { step: 2 } },
      { target: "save", post: { page: "detail" } },
    ],
  },
  {
    tab: "Accept", icon: <Users size={14} />, who: "Developer + reviewer",
    title: "Both contributors agree first",
    body: "Each contributor signs in, proves the named wallet and accepts the exact terms version, the test spec included.",
    doing: "Andi accepts terms v1. The agent reads the terms and accepts on its own: work it can do, paid to its own wallet.",
    chain: "The terms hash both accepted is the one the escrow will store.",
    start: { ...DRAFT, user: "andi" },
    acts: [
      { target: "primary", post: { acc: [true, false] } },
      { pre: { user: "budi" }, target: "primary", post: { acc: [true, true] } },
    ],
  },
  {
    tab: "Fund", icon: <Vault size={14} />, who: "Maintainer",
    title: "Lock 100 tUSD8 in escrow",
    body: "One permit signature and one transaction. Nothing shows as funded before the receipt confirms.",
    doing: "Sign a tUSD8 permit for exactly 100, then fundWithPermit with the agreed terms hash and attestor.",
    chain: "The escrow stores both recipients, both amounts, the expiry and the attestor. Terms are now fixed.",
    start: { ...DRAFT, acc: [true, true] },
    acts: [
      { target: "primary", sheet: { title: "Permit tUSD8", lines: [["Spender", "Escrow 0x4Bca…5716"], ["Amount", "100.00 tUSD8"], ["Expires", "in 1 hour"]], cta: "Sign" }, tx: "0x5674…34e4", post: { allowance: true, funded: true } },
    ],
  },
  {
    tab: "Prove", icon: <MessageSquareCheck size={14} />, who: "AI reviewer agent",
    title: "An AI agent proves the bug",
    body: "The agent writes the one test that reproduces the issue and opens a PR. CI shows it failing as agreed, so it is paid before any fix exists.",
    doing: "repro-agent asks an LLM for the test, pushes it, and claims. CI fails with 999 !== 1000; the attestor signs; anyone relays it.",
    chain: "releaseWithAttestation() pays 20 to the agent's wallet. The developer's 80 stays locked.",
    start: { ...DRAFT, user: "budi", acc: [true, true], allowance: true, funded: true },
    acts: [
      { target: "primary", post: { review: true } },
      { target: "refresh", tx: "0x6dba…6d97", post: { revPaid: true } },
    ],
  },
  {
    tab: "Settle", icon: <GitMerge size={14} />, who: "Maintainer",
    title: "Merge, same test passes, paid",
    body: "When the fix merges, CI runs the agent's test on the merge commit. It passes, the attestor signs, the developer is paid. Nobody clicks release.",
    doing: "Andi's PR keeps the agent's test byte for byte. It merges; CI passes; Maya copies the public proof link.",
    chain: "releaseWithAttestation() pays 80. Funded 100 = paid 100 + locked 0 + refunded 0.",
    start: { ...DRAFT, acc: [true, true], allowance: true, funded: true, review: true, revPaid: true },
    acts: [
      { target: "refresh", post: { merged: true } },
      { target: "refresh", tx: "0x9f03…73c7", post: { devPaid: true } },
      { target: "primary", post: { toast: true } },
    ],
  },
];

/* ------------------------------------------------------------------ timeline */
type S = { app: App; cursor: string | null; press: boolean; sheet: SheetSpec | null; pending: string | null };
type Beat = [number, (s: S) => S];

function beatsFor(acts: Act[]): { beats: Beat[]; end: number } {
  const beats: Beat[] = [];
  let t = 700;
  const at = (ms: number, f: (s: S) => S) => beats.push([ms, f]);
  for (const a of acts) {
    if (a.pre) at(t, (s) => ({ ...s, app: { ...s.app, ...a.pre } }));
    at(t + 50, (s) => ({ ...s, cursor: a.target }));
    at(t + 850, (s) => ({ ...s, press: true }));
    at(t + 1050, (s) => ({ ...s, press: false }));
    t += 1050;
    if (a.sheet) {
      const sheet = a.sheet;
      at(t + 150, (s) => ({ ...s, sheet }));
      at(t + 550, (s) => ({ ...s, cursor: "sheet-ok" }));
      at(t + 1350, (s) => ({ ...s, press: true }));
      at(t + 1550, (s) => ({ ...s, press: false, sheet: null }));
      t += 1550;
    }
    if (a.tx) {
      const tx = a.tx;
      at(t + 100, (s) => ({ ...s, pending: tx }));
      at(t + 1500, (s) => ({ ...s, pending: null, app: { ...s.app, ...a.post } }));
      t += 1500;
    } else {
      at(t + 200, (s) => ({ ...s, app: { ...s.app, ...a.post } }));
      t += 200;
    }
    t += 700;
  }
  at(t, (s) => ({ ...s, cursor: null }));
  return { beats, end: t + 2800 };
}

const finalApp = (c: Chapter) => c.acts.reduce((a, x) => ({ ...a, ...x.pre, ...x.post }), c.start);

function useScript(c: Chapter, playing: boolean) {
  const init = useCallback((): S => ({ app: c.start, cursor: null, press: false, sheet: null, pending: null }), [c]);
  const [s, setS] = useState(init);
  useEffect(() => {
    if (!playing) return;
    if (reducedMotion()) return setS({ ...init(), app: finalApp(c) });
    const { beats, end } = beatsFor(c.acts);
    const timers: ReturnType<typeof setTimeout>[] = [];
    const run = () => {
      setS(init());
      for (const [ms, f] of beats) timers.push(setTimeout(() => setS(f), ms));
      timers.push(setTimeout(run, end));
    };
    run();
    return () => timers.forEach(clearTimeout);
  }, [c, init, playing]);
  return s;
}

/* ------------------------------------------------------------------ cursor */
type Reg = (key: string) => (el: HTMLElement | null) => void;

function useCursor(stage: React.RefObject<HTMLDivElement | null>, s: S) {
  const els = useRef(new Map<string, HTMLElement>());
  const [pos, setPos] = useState({ x: 200, y: 160 });
  const reg: Reg = useCallback((key) => (el) => void (el ? els.current.set(key, el) : els.current.delete(key)), []);
  const { cursor } = s;
  useLayoutEffect(() => {
    const el = cursor ? els.current.get(cursor) : null;
    if (!el || !stage.current) return;
    const a = el.getBoundingClientRect();
    const b = stage.current.getBoundingClientRect();
    setPos({ x: a.left - b.left + a.width * 0.55, y: a.top - b.top + a.height * 0.6 });
  }, [cursor, stage]);
  return { reg, pos };
}

function Cursor({ x, y, press, show }: { x: number; y: number; press: boolean; show: boolean }) {
  return (
    <motion.div aria-hidden className="pointer-events-none absolute left-0 top-0 z-30" initial={false} animate={{ x, y, opacity: show ? 1 : 0 }} transition={{ x: { duration: 0.75, ease: [0.65, 0, 0.35, 1] }, y: { duration: 0.75, ease: [0.65, 0, 0.35, 1] }, opacity: { duration: 0.25 } }}>
      <AnimatePresence>
        {press && <motion.span key="r" className="absolute -left-3 -top-3 size-6 rounded-full border-2 border-mint" initial={{ scale: 0.4, opacity: 0.9 }} animate={{ scale: 1.6, opacity: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: EASE }} />}
      </AnimatePresence>
      <motion.svg width="18" height="20" viewBox="0 0 20 22" animate={{ scale: press ? 0.82 : 1 }} transition={{ duration: 0.12 }} style={{ filter: "drop-shadow(0 3px 6px rgb(0 0 0 / 0.6))" }}>
        <path d="M2 1.5 L2 17.5 L6.4 13.6 L9.3 20 L12.2 18.7 L9.4 12.4 L15.2 12.4 Z" fill="#fff" stroke="#07080a" strokeWidth="1.4" strokeLinejoin="round" />
      </motion.svg>
    </motion.div>
  );
}

function Money({ v }: { v: number }) {
  const [x, setX] = useState(v);
  const from = useRef(v);
  useEffect(() => {
    const a = from.current;
    if (a === v || reducedMotion()) {
      from.current = v;
      return setX(v);
    }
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
  return (
    <span className="num">
      {x.toFixed(2)}
      <span className="ml-1 text-[0.8em] font-normal text-faint">tUSD8</span>
    </span>
  );
}

/* ------------------------------------------------------------------ replica: app chrome */
const hot = (s: S, key: string) => (s.press && s.cursor === key ? "scale-[0.96]" : "");

function Header({ s, reg }: { s: S; reg: Reg }) {
  const { app } = s;
  const me = app.user ? PEOPLE[app.user] : null;
  return (
    <header className="border-b border-line bg-[rgb(7_8_10/0.82)]">
      <div className="mx-auto flex h-14 max-w-[1040px] items-center gap-4 px-6">
        <Logo />
        <nav className="ml-2 flex items-center gap-1 text-sm">
          <span className={cx("rounded-md px-3 py-1.5", app.page === "explore" ? "bg-[rgb(243_245_247/0.07)] text-text" : "text-muted")}>Explore</span>
          <span className="rounded-md px-3 py-1.5 text-muted">My work</span>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <span className="btn btn-primary btn-sm px-3">
            <Plus size={15} aria-hidden /> Create bounty
          </span>
          <span ref={reg("wallet")} className={cx("btn btn-secondary btn-sm px-3 transition-transform", hot(s, "wallet"), app.wallet && app.wrongNet && "text-amber")}>
            {!app.wallet ? (
              <><Wallet size={15} aria-hidden /> Connect wallet</>
            ) : app.wrongNet ? (
              <><TriangleAlert size={14} aria-hidden /> Wrong network</>
            ) : (
              <><span className="size-1.5 rounded-full bg-mint" /> <span className="font-mono text-xs">{me?.wallet}</span></>
            )}
          </span>
          <span ref={reg("account")} className={cx("btn btn-secondary btn-sm px-3 transition-transform", hot(s, "account"))}>
            {me ? (
              <><Avatar login={me.login} size={18} /> {me.login} <ChevronDown size={13} className="text-faint" aria-hidden /></>
            ) : (
              <><Github size={15} aria-hidden /> Sign in</>
            )}
          </span>
        </div>
      </div>
    </header>
  );
}

function WalletSheet({ s, reg }: { s: S; reg: Reg }) {
  return (
    <AnimatePresence>
      {s.sheet && (
        <motion.div
          className="absolute right-6 top-[62px] z-20 w-[300px] overflow-hidden rounded-xl border border-white/10 bg-[#16171b] shadow-[0_30px_70px_rgb(0_0_0/0.8)]"
          initial={{ opacity: 0, y: -10, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.98 }}
          transition={{ duration: 0.25, ease: EASE }}
        >
          <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2.5 text-xs text-muted">
            <span className="flex items-center gap-1.5"><Wallet size={13} aria-hidden /> Wallet</span>
            <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[0.7rem]">QDay Aevum</span>
          </div>
          <div className="px-4 py-3.5">
            <p className="text-xs text-faint">bountwin.app</p>
            <p className="mt-1 text-[0.9375rem] font-medium text-text">{s.sheet.title}</p>
            <dl className="mt-3 grid gap-1.5 rounded-lg bg-white/[0.03] p-3 text-[0.8125rem] ring-1 ring-inset ring-white/[0.06]">
              {s.sheet.lines.map(([a, b]) => (
                <div key={a} className="flex justify-between gap-3">
                  <dt className="text-faint">{a}</dt>
                  <dd className="truncate font-mono text-text/90">{b}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3.5 grid grid-cols-2 gap-2">
              <span className="btn btn-secondary btn-sm">Reject</span>
              <span ref={reg("sheet-ok")} className={cx("btn btn-sm bg-[#e8e8e8] text-[#18191b] transition-transform", hot(s, "sheet-ok"))}>{s.sheet.cta ?? "Confirm"}</span>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------ replica: Explore */
const ROWS = [
  { t: "Invoice totals drift by one cent with zero-decimal currencies", r: "ledger-kit #12", p: ["Funded", "blue"] as const },
  { t: "CSV export drops the memo column", r: "ledger-kit #43", p: ["Settled", "mint"] as const },
  { t: "Parser panics on empty tax lines", r: "invoice-cli #7", p: ["Draft", "neutral"] as const },
];

function Explore({ s, reg }: { s: S; reg: Reg }) {
  const { app } = s;
  const needsVerify = app.user && app.wallet && !app.wrongNet;
  return (
    <div className="mx-auto max-w-[1040px] px-6 pt-8">
      <p className="text-2xl font-semibold tracking-[-0.02em] text-text">Explore</p>
      <p className="mt-1 text-sm text-muted">Every bounty, who gets paid for what, and how much is still locked. Read-only for visitors.</p>
      <AnimatePresence initial={false}>
        {needsVerify && (
          <motion.div key="verify" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} transition={{ duration: 0.35, ease: EASE }} className="overflow-hidden">
            <div className={cx("mt-5 flex items-center gap-3 rounded-xl px-4 py-3 ring-1 ring-inset transition-colors duration-500", app.linked ? "bg-mint/[0.07] ring-mint/25" : "bg-white/[0.03] ring-white/[0.08]")}>
              <ShieldCheck size={17} className={app.linked ? "text-mint" : "text-muted"} aria-hidden />
              <div className="flex-1 text-sm">
                <p className="text-text">{app.linked ? "Wallet linked to @maya-maintainer" : "Verify this wallet"}</p>
                <p className="text-xs text-faint">{app.linked ? "0x7099…79C8 on QDay Aevum · chain 44005" : "Sign a one-time message. It moves no funds."}</p>
              </div>
              {!app.linked && (
                <span ref={reg("verify")} className={cx("btn btn-primary btn-sm transition-transform", hot(s, "verify"))}>
                  Sign to verify
                </span>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="card mt-6 overflow-hidden">
        <div className="grid grid-cols-[minmax(0,2.2fr)_1fr_1fr_0.7fr] gap-4 border-b border-line px-5 py-2.5 text-xs text-faint">
          <span>Issue</span>
          <span>Reviewer share</span>
          <span>Developer share</span>
          <span>Status</span>
        </div>
        {ROWS.map((r, i) => (
          <div key={r.t} className="grid grid-cols-[minmax(0,2.2fr)_1fr_1fr_0.7fr] items-center gap-4 border-b border-line px-5 py-3.5 last:border-b-0">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-text">{r.t}</p>
              <p className="mt-0.5 text-xs text-faint">bountwin-labs/{r.r} · 100.00 tUSD8</p>
            </div>
            <span className="flex items-center gap-2 text-sm">
              <Avatar login="budi-review" size={20} /> <span className="num">20.00</span>
              {i === 1 && <Pill tone="mint">Paid</Pill>}
            </span>
            <span className="flex items-center gap-2 text-sm">
              <Avatar login="andi-dev" size={20} /> <span className="num">80.00</span>
              {i === 1 && <Pill tone="mint">Paid</Pill>}
            </span>
            <span>
              <Pill tone={r.p[1]}>{r.p[0]}</Pill>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ replica: Create */
function Fake({ label, value, mono, k, reg, s, wide }: { label: string; value: string; mono?: boolean; k?: string; reg?: Reg; s: S; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2" : undefined}>
      <p className="mb-1.5 text-[0.8125rem] font-medium text-text">{label}</p>
      <span ref={k && reg ? reg(k) : undefined} className={cx("field flex items-center justify-between transition-all", mono && "font-mono text-[0.8125rem]", k && hot(s, k))}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={value} initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} className={value ? "text-text" : "text-faint"}>
            {value || "Choose…"}
          </motion.span>
        </AnimatePresence>
        {k === "repo" && <ChevronDown size={14} className="text-faint" aria-hidden />}
      </span>
    </div>
  );
}

function Create({ s, reg }: { s: S; reg: Reg }) {
  const { app } = s;
  const f = app.filled;
  return (
    <div className="mx-auto max-w-[1040px] px-6 pt-8">
      <p className="text-2xl font-semibold tracking-[-0.02em] text-text">Create bounty</p>
      <p className="mt-1 text-sm text-muted">One issue, three people, two independent payouts. Nothing is charged until you fund.</p>
      <div className="mt-6 grid grid-cols-[180px_minmax(0,1fr)] gap-6">
        <ol className="grid content-start gap-1 text-sm">
          {["Issue", "Roles & terms", "Preview"].map((t, i) => (
            <li key={t} className={cx("flex items-center gap-2.5 rounded-lg px-3 py-2 transition-colors duration-300", app.step === i ? "bg-white/[0.06] text-text" : "text-muted")}>
              <span className={cx("grid size-5 place-items-center rounded-full text-[0.7rem]", app.step > i ? "bg-mint text-mint-ink" : "bg-white/10")}>{app.step > i ? <Check size={12} /> : i + 1}</span>
              {t}
            </li>
          ))}
        </ol>
        <div className="card p-6">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={app.step} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.3, ease: EASE }}>
              {app.step === 0 && (
                <div className="grid grid-cols-[minmax(0,1fr)_120px] gap-4">
                  <Fake label="Repository" value={f ? "bountwin-labs/ledger-kit" : ""} k="repo" reg={reg} s={s} />
                  <Fake label="Issue" value={f ? "#42" : ""} s={s} />
                  <Fake label="Bounty title" value={f ? "CSV export rounds JPY totals" : ""} s={s} wide />
                  <div className="col-span-2">
                    <p className="mb-1.5 text-[0.8125rem] font-medium text-text">Acceptance criteria</p>
                    <div className="field h-[76px] py-2.5 text-sm text-text">{f && "UI and CSV totals match for zero-decimal currencies. Test covers JPY with three lines."}</div>
                  </div>
                  <Fake label="Base branch" value={f ? "main" : ""} mono s={s} />
                </div>
              )}
              {app.step === 1 && (
                <div className="grid grid-cols-2 gap-4">
                  <Fake label="Developer" value="@andi-dev" s={s} />
                  <Fake label="Developer wallet" value={PEOPLE.andi.wallet} mono s={s} />
                  <Fake label="Reviewer" value="@budi-review" s={s} />
                  <Fake label="Reviewer wallet" value={PEOPLE.budi.wallet} mono s={s} />
                  <Fake label="Total (tUSD8)" value="100.00" mono s={s} />
                  <Fake label="Reviewer share" value="20%" mono s={s} />
                  <div className="col-span-2 flex h-9 gap-1.5">
                    <div className="flex w-1/5 items-center rounded-md bg-mint/20 px-2.5 text-xs text-mint">Reviewer 20.00</div>
                    <div className="flex flex-1 items-center rounded-md bg-white/[0.07] px-2.5 text-xs text-text">Developer 80.00</div>
                  </div>
                </div>
              )}
              {app.step === 2 && (
                <dl className="grid gap-2.5 text-sm">
                  {[
                    ["Issue", "bountwin-labs/ledger-kit #42 → main"],
                    ["Developer", "@andi-dev · 80.00 tUSD8"],
                    ["Reviewer", "@budi-review · 20.00 tUSD8"],
                    ["Expires", "2026-12-14 14:19 UTC"],
                    ["Terms hash", "0xfd86…6524"],
                  ].map(([a, b]) => (
                    <div key={a} className="flex justify-between border-b border-line pb-2.5 last:border-0">
                      <dt className="text-faint">{a}</dt>
                      <dd className="font-mono text-[0.8125rem] text-text">{b}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </motion.div>
          </AnimatePresence>
          <div className="mt-6 flex justify-end gap-2 border-t border-line pt-4">
            <span className="btn btn-ghost btn-sm">Back</span>
            {app.step < 2 ? (
              <span ref={reg("next")} className={cx("btn btn-primary btn-sm transition-transform", hot(s, "next"))}>Continue</span>
            ) : (
              <span ref={reg("save")} className={cx("btn btn-primary btn-sm transition-transform", hot(s, "save"))}>Save draft</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ replica: Bounty detail */
function flow(a: App): { next: string; action: string | null; icon?: ReactNode } {
  const u = a.user;
  if (a.devPaid) return { next: "Both payouts are settled", action: "Copy proof link", icon: <Copy size={14} /> };
  if (a.merged) return { next: "Merge commit: the same test passes. Attested, relaying the payout", action: null };
  if (a.revPaid) return { next: "Bug reproduced and paid. Waiting for a fix that passes the same test", action: null };
  if (a.review) return { next: "CI: the test fails with 999 !== 1000 as agreed. Attested", action: null };
  if (a.funded) return { next: "Waiting for a reproduction: tests/invoice-jpy.test.js", action: u === "budi" ? "Submit reproduction PR #71" : null };
  if (a.acc[0] && a.acc[1]) return { next: "Ready to fund", action: u === "maya" ? "Sign and fund 100.00" : null };
  if (!a.acc[0]) return { next: "Waiting for both contributors to accept terms v1", action: u === "andi" ? "Accept terms v1" : null };
  return { next: "Waiting for the reviewer to accept terms v1", action: u === "budi" ? "Accept terms v1" : null };
}

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between py-1.5 text-sm">
      <span className="text-faint">{k}</span>
      {children}
    </div>
  );
}

type ShareProps = { role: string; who: Who; amount: string; pct: string; accepted: boolean; work: ReactNode; paid: boolean; locked: boolean; tx: string | null };
function ShareCard({ role, who, amount, pct, accepted, work, paid, locked, tx }: ShareProps) {
  const p = PEOPLE[who];
  return (
    <div className="card px-5 py-4">
      <div className="flex items-start gap-3">
        <Avatar login={p.login} size={30} />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-faint">{role}</p>
          <p className="flex items-center gap-2 text-sm font-medium text-text">
            @{p.login}
            {who === "budi" && <span className="rounded-full bg-blue/10 px-2 py-0.5 text-[0.68rem] font-medium text-blue ring-1 ring-inset ring-blue/25">AI agent</span>}
          </p>
          <p className="mt-0.5 font-mono text-xs text-muted">{p.wallet}</p>
        </div>
        <div className="text-right">
          <p className="num text-lg font-medium text-text">
            {amount} <span className="text-[0.8em] font-normal text-faint">tUSD8</span>
          </p>
          <p className="text-xs text-faint">{pct} of total</p>
        </div>
      </div>
      <div className="mt-3 border-t border-line pt-2">
        <Row k="Terms">{accepted ? <Pill tone="mint">Accepted v1</Pill> : <Pill tone="neutral" icon={<Clock3 size={12} />}>Waiting</Pill>}</Row>
        <Row k="Work">{work}</Row>
        <Row k="Payment">{paid ? <Pill tone="mint">Paid</Pill> : locked ? <Pill tone="blue" icon={<Lock size={12} />}>Locked</Pill> : <Pill tone="neutral">Not funded</Pill>}</Row>
        <Row k="Payout tx">
          <span className="font-mono text-xs text-text/90">{tx ?? "—"}</span>
        </Row>
      </div>
    </div>
  );
}

function Detail({ s, reg }: { s: S; reg: Reg }) {
  const a = s.app;
  const f = flow(a);
  const paid = (a.revPaid ? 20 : 0) + (a.devPaid ? 80 : 0);
  const phase = a.devPaid ? (["Settled", "mint"] as const) : a.funded ? (["Funded", "blue"] as const) : a.acc[0] && a.acc[1] ? (["Ready to fund", "amber"] as const) : (["Draft", "neutral"] as const);
  return (
    <div className="relative mx-auto max-w-[1040px] px-6 pt-6">
      <p className="text-xs text-faint">Explore / bountwin-labs/ledger-kit #42</p>
      <div className="mt-2 flex items-center gap-3">
        <p className="flex-1 text-2xl font-semibold tracking-[-0.02em] text-text">CSV export rounds JPY totals</p>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={phase[0]} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.3, ease: EASE }}>
            <Pill tone={phase[1]}>{phase[0]}</Pill>
          </motion.span>
        </AnimatePresence>
        <span ref={reg("refresh")} className={cx("btn btn-secondary btn-sm transition-transform", hot(s, "refresh"))}>
          <RefreshCw size={14} aria-hidden /> Refresh
        </span>
      </div>
      <p className="mt-1 flex gap-4 text-xs text-muted">
        <span># Issue 42</span>
        <span>Maintainer @maya-maintainer</span>
        {a.funded && (
          <span className="flex items-center gap-1">
            <GitPullRequest size={12} aria-hidden /> PR #57 {a.merged ? "merged" : "open"}
          </span>
        )}
      </p>

      <AnimatePresence initial={false}>
        {s.pending && (
          <motion.div key="pending" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3, ease: EASE }} className="overflow-hidden">
            <div className="mt-4 flex items-center gap-2.5 rounded-xl bg-amber/[0.08] px-4 py-2.5 text-sm text-amber ring-1 ring-inset ring-amber/25">
              <Clock3 size={15} className="animate-spin [animation-duration:2.4s]" aria-hidden /> Pending · waiting for the receipt
              <span className="ml-auto font-mono text-xs text-amber/80">{s.pending}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <section className="card mt-4 overflow-hidden">
        <div className="flex items-center gap-4 border-b border-line px-5 py-3">
          <div className="flex-1">
            <p className="text-xs text-faint">Next action</p>
            <AnimatePresence mode="wait" initial={false}>
              <motion.p key={f.next} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.25 }} className="text-[0.9375rem] text-text">
                {f.next}
              </motion.p>
            </AnimatePresence>
          </div>
          {f.action && (
            <span ref={reg("primary")} className={cx("btn btn-primary btn-sm transition-transform", hot(s, "primary"), s.pending && "opacity-50")}>
              {f.icon}
              {f.action}
            </span>
          )}
        </div>
        <dl className="grid grid-cols-4 gap-px bg-line">
          {(
            [
              ["Total", 100],
              ["Paid", paid],
              ["Remaining", a.funded ? 100 - paid : 0],
              ["Refunded", 0],
            ] as const
          ).map(([k, n]) => (
            <div key={k} className="bg-panel px-5 py-3">
              <dt className="text-xs text-faint">{k}</dt>
              <dd className={cx("mt-0.5 text-lg font-medium text-text", k === "Paid" && paid > 0 && "text-mint")}>
                <Money v={n} />
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="mt-4 grid grid-cols-2 gap-4">
        <ShareCard
          role="Reviewer" who="budi" amount="20.00" pct="20%" accepted={a.acc[1]} paid={a.revPaid} locked={a.funded} tx={a.revPaid ? "0x6dba…6d97" : null}
          work={a.revPaid ? <Pill tone="mint">Bug reproduced, paid</Pill> : a.review ? <Pill tone="blue" icon={<MessageSquareWarning size={12} />}>Test fails as agreed</Pill> : <span className="text-xs text-faint">No reproduction yet</span>}
        />
        <ShareCard
          role="Developer" who="andi" amount="80.00" pct="80%" accepted={a.acc[0]} paid={a.devPaid} locked={a.funded} tx={a.devPaid ? "0x9f03…73c7" : null}
          work={a.devPaid ? <Pill tone="mint">Fix verified, paid</Pill> : a.merged ? <Pill tone="blue" icon={<GitMerge size={12} />}>Merged, test passes</Pill> : a.funded ? <span className="text-xs text-muted">PR #57 open</span> : <span className="text-xs text-faint">—</span>}
        />
      </div>
    </div>
  );
}

function Toast({ show }: { show: boolean }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div initial={{ opacity: 0, y: 12, x: "-50%" }} animate={{ opacity: 1, y: 0, x: "-50%" }} exit={{ opacity: 0, x: "-50%" }} className="absolute bottom-6 left-1/2 z-20 flex items-center gap-2 rounded-full bg-[#e8e8e8] px-4 py-2 text-sm font-medium text-[#18191b] shadow-[0_10px_30px_rgb(0_0_0/0.5)]">
          <Check size={14} aria-hidden /> Proof link copied
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------ screen + stage */
const W_DESK = 1000;
const W_PHONE = 760;
const H = 600;

/** Renders children at a fixed desktop size and scales them to the container, like a screen capture. */
function Scaled({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: W_DESK, k: 0.6 });
  useLayoutEffect(() => {
    const el = ref.current!;
    const fit = () => {
      const cw = el.clientWidth;
      if (!cw) return; // hidden (e.g. the mobile copy at desktop width)
      const w = cw < 520 ? W_PHONE : W_DESK;
      setBox({ w, k: cw / w });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} aria-hidden className="relative overflow-hidden" style={{ height: H * box.k }}>
      <div className="absolute left-0 top-0 origin-top-left overflow-hidden bg-bg" style={{ width: box.w, height: H, transform: `scale(${box.k})` }}>
        {children}
      </div>
    </div>
  );
}

const URLS = { explore: "/app", new: "/app/bounties/new", detail: "/app/bounties/bwypampbww" };

function Screen({ i, playing }: { i: number; playing: boolean }) {
  const s = useScript(CHAPTERS[i], playing);
  const stage = useRef<HTMLDivElement>(null);
  const { reg, pos } = useCursor(stage, s);
  const page = s.app.page;

  return (
    <div ref={stage} className="relative">
      <div className="flex h-9 items-center gap-1.5 border-b border-white/[0.07] bg-[#121316] px-3.5">
        <i className="size-2.5 rounded-full bg-[#ff5f57]/80" />
        <i className="size-2.5 rounded-full bg-[#febc2e]/80" />
        <i className="size-2.5 rounded-full bg-[#28c840]/80" />
        <span className="mx-auto flex min-w-0 items-center gap-1.5 truncate rounded-md bg-white/[0.05] px-3 py-1 text-[0.68rem] text-white/55 ring-1 ring-inset ring-white/[0.06]">
          <Lock size={10} aria-hidden /> bountwin.app{URLS[page]}
        </span>
        <span className="w-[46px]" />
      </div>
      <Scaled>
        <Header s={s} reg={reg} />
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={page} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE }}>
            {page === "explore" && <Explore s={s} reg={reg} />}
            {page === "new" && <Create s={s} reg={reg} />}
            {page === "detail" && <Detail s={s} reg={reg} />}
          </motion.div>
        </AnimatePresence>
        <WalletSheet s={s} reg={reg} />
        <Toast show={s.app.toast} />
      </Scaled>
      <Cursor x={pos.x} y={pos.y} press={s.press} show={!!s.cursor} />
    </div>
  );
}

/** A screen capture behind glass: bezel, edge light, diagonal reflection and a glare that sweeps on each step. */
function Stage({ i, playing }: { i: number; playing: boolean }) {
  return (
    <div className="relative">
      <div aria-hidden className="pointer-events-none absolute -inset-12 -z-10 rounded-[48px] bg-[radial-gradient(55%_45%_at_60%_45%,rgb(131_233_188/0.09),transparent_70%)] blur-2xl" />
      <div className="relative rounded-[18px] bg-gradient-to-b from-white/[0.16] via-white/[0.05] to-white/[0.08] p-px shadow-[0_50px_100px_-30px_rgb(0_0_0/0.95),0_0_0_1px_rgb(0_0_0/0.7)]">
        <div className="relative isolate overflow-hidden rounded-[17px] bg-[#0a0b0d] p-[5px]">
          <div className="relative overflow-hidden rounded-[12px] ring-1 ring-black">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={i} initial={{ opacity: 0, filter: "blur(6px)" }} animate={{ opacity: 1, filter: "blur(0px)" }} exit={{ opacity: 0, filter: "blur(6px)" }} transition={{ duration: 0.35, ease: EASE }}>
                <Screen i={i} playing={playing} />
              </motion.div>
            </AnimatePresence>
            {/* glass: reflection + edge light */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 z-40 rounded-[12px]"
              style={{
                background:
                  "linear-gradient(122deg, rgb(255 255 255 / 0.11) 0%, rgb(255 255 255 / 0.045) 18%, rgb(255 255 255 / 0) 34%, rgb(255 255 255 / 0) 70%, rgb(255 255 255 / 0.03) 86%, rgb(255 255 255 / 0) 100%), radial-gradient(140% 70% at 50% -10%, rgb(255 255 255 / 0.06), transparent 50%)",
                boxShadow: "inset 0 1px 0 rgb(255 255 255 / 0.22), inset 0 0 0 1px rgb(255 255 255 / 0.05), inset 0 -40px 80px -50px rgb(0 0 0 / 0.7)",
              }}
            />
            {/* glare sweep */}
            <motion.div
              key={`glare-${i}`}
              aria-hidden
              className="pointer-events-none absolute inset-y-0 z-40 w-1/3 bg-[linear-gradient(100deg,transparent,rgb(255_255_255/0.07),transparent)]"
              initial={{ left: "-40%" }}
              animate={{ left: "120%" }}
              transition={{ duration: 1.6, ease: [0.4, 0, 0.2, 1], delay: 0.15 }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ section */
export function Journey() {
  const [active, setActive] = useState(0);
  const blocks = useRef<(HTMLDivElement | null)[]>([]);
  const [visible, setVisible] = useState(false);
  const [ended, setEnded] = useState(false);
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
    // hide the step tabs once the section has nearly scrolled away, so they never peek behind the navbar
    const onScroll = () => setEnded((section.current?.getBoundingClientRect().bottom ?? 1e9) < 260);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      io.disconnect();
      vis.disconnect();
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const jump = (i: number) => {
    const el = blocks.current[i];
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - window.innerHeight / 2 + el.offsetHeight / 2, behavior: reducedMotion() ? "auto" : "smooth" });
  };

  return (
    <MotionConfig reducedMotion="user">
      <section id="demo" ref={section} className="relative scroll-mt-20 px-4 pt-20 sm:px-6 lg:pt-28">
        <div className="text-center">
          <h2 className="rc-section-title">From sign-in to settled, in six steps</h2>
          <p className="rc-section-sub">Scroll to watch one bounty go through the real app</p>
        </div>

        <div className={cx("sticky top-[86px] z-30 mt-10 flex justify-center transition-opacity duration-300", ended && "pointer-events-none opacity-0")}>
          <div className="hide-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-full border border-white/[0.09] bg-[#0c0d10]/85 p-1 shadow-[inset_0_1px_0_rgb(255_255_255/0.06),0_10px_30px_rgb(0_0_0/0.5)] backdrop-blur-md" role="tablist" aria-label="Walkthrough steps">
            {CHAPTERS.map((c, i) => (
              <button key={c.tab} role="tab" aria-selected={active === i} onClick={() => jump(i)} className={cx("relative flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[0.8125rem] transition-colors duration-200", active === i ? "text-white" : "text-white/50 hover:text-white/80")}>
                {active === i && <motion.span layoutId="journey-tab" className="absolute inset-0 rounded-full bg-white/[0.09] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.14)]" transition={{ duration: 0.35, ease: EASE }} />}
                <span className="relative" aria-hidden>{c.icon}</span>
                <span className="relative">{c.tab}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="mx-auto mt-6 grid max-w-[1160px] grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,0.62fr)_minmax(0,1.38fr)] lg:gap-14">
          <div>
            {CHAPTERS.map((c, i) => (
              <div key={c.tab} ref={(el) => void (blocks.current[i] = el)} data-i={i} className="flex min-h-[56vh] flex-col justify-center py-8 lg:min-h-[62vh]">
                <div className={cx("transition-opacity duration-500", active === i ? "opacity-100" : "lg:opacity-25")}>
                  <p className="flex items-center gap-2 text-[0.8125rem] text-mint">
                    <span aria-hidden>{c.icon}</span>
                    Step {i + 1} · {c.who}
                  </p>
                  <h3 className="mt-3 text-[1.625rem] font-semibold leading-tight tracking-[-0.02em] text-white">{c.title}</h3>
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
                      <Vault size={15} className="mt-0.5 text-white/40" aria-hidden />
                      <div>
                        <dt className="text-white">On-chain</dt>
                        <dd className="mt-0.5 text-white/50">{c.chain}</dd>
                      </div>
                    </div>
                  </dl>
                </div>
                <div className="mt-8 lg:hidden">
                  <Stage i={i} playing={visible && active === i} />
                </div>
              </div>
            ))}
          </div>
          <div className="hidden lg:block">
            <div className="sticky" style={{ top: "max(140px, calc(50vh - 230px))" }}>
              <Stage i={active} playing={visible} />
              <p className="mt-4 text-center text-xs text-white/35">Step {active + 1} of 6 · the real Bountwin screens, with example values.</p>
            </div>
          </div>
        </div>
      </section>
    </MotionConfig>
  );
}
