"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { Check, Clock3, FilePlus2, GitMerge, LogIn, MessageSquareCheck, Users, Vault, Wallet } from "lucide-react";
import { Avatar, cx } from "../ui";

/* =====================================================================================
   Scroll-driven walkthrough. Left: chapter copy. Right: one sticky app window behind a
   glass front layer, where a scripted cursor completes each chapter's tasks in order.
   ===================================================================================== */

const EASE = [0.23, 1, 0.32, 1] as const;
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Task = {
  title: string;
  desc: string;
  action: string;
  result: string;
  tx?: string; // shows Pending with this hash before the confirmation
  sheet?: { title: string; lines: [string, string][] };
  detail?: [string, string][];
};
type Side = { who: string; wallet: string; total: number; paid: number; locked: number; refunded: number };
type Chapter = {
  tab: string;
  icon: ReactNode;
  who: string;
  url: string;
  title: string;
  body: string;
  doing: string;
  chain: string;
  tasks: Task[];
  check: string;
  side: (done: number) => Side;
};

const MAYA = { who: "maya-maintainer", wallet: "0x7099…79C8" };
const ZERO = { total: 0, paid: 0, locked: 0, refunded: 0 };
const DRAFT = { total: 100, paid: 0, locked: 0, refunded: 0 };

const CHAPTERS: Chapter[] = [
  {
    tab: "Sign in", icon: <LogIn size={14} />, who: "Maintainer", url: "/app",
    title: "Sign in, then prove your wallet",
    body: "GitHub identifies you. One signature ties your wallet to that account, on the right network.",
    doing: "Sign in with GitHub, connect MetaMask, switch to QDay Aevum and sign a one-time message.",
    chain: "Nothing yet. The signature proves control and moves no funds.",
    tasks: [
      { title: "Sign in with GitHub", desc: "Server-side OAuth with an HttpOnly session.", action: "Sign in with GitHub", result: "Signed in as @maya-maintainer" },
      { title: "Connect a wallet", desc: "MetaMask or any EVM wallet.", action: "Connect wallet", result: "0x7099…79C8 connected" },
      { title: "Switch network", desc: "Bountwin runs on QDay Aevum, chain 44005.", action: "Switch to QDay Aevum", result: "On QDay Aevum · 44005" },
      {
        title: "Prove the wallet is yours", desc: "Domain, chain, single-use nonce and expiry.", action: "Sign to verify", result: "Wallet linked to @maya-maintainer",
        sheet: { title: "Signature request", lines: [["Statement", "Link wallet to @maya…"], ["Chain ID", "44005"], ["Nonce", "k3Fq9aZ2"]] },
      },
    ],
    check: "Identity and wallet verified on the server.",
    side: (d) => ({ ...ZERO, who: d >= 1 ? MAYA.who : "visitor", wallet: d >= 2 ? MAYA.wallet : "—" }),
  },
  {
    tab: "Create", icon: <FilePlus2 size={14} />, who: "Maintainer", url: "/app/bounties/new",
    title: "Turn an issue into a bounty",
    body: "Pick a public repo you maintain, the issue, the two people and the split. The default is 80/20.",
    doing: "Choose ledger-kit #42, name @andi-dev and @budi-review with their wallets, set 100 tUSD8.",
    chain: "Still nothing. A draft costs nothing and can be edited or cancelled.",
    tasks: [
      { title: "Pick the issue", desc: "A public repository you administer, an open issue.", action: "Choose ledger-kit #42", result: "ledger-kit #42 · base branch main" },
      {
        title: "Name the two people", desc: "GitHub accounts and their payout wallets.", action: "Add contributors", result: "Developer and reviewer set",
        detail: [["developer", "@andi-dev · 0x3C44…93BC"], ["reviewer", "@budi-review · 0x90F7…b906"]],
      },
      { title: "Set the split", desc: "100 tUSD8 with the reviewer at 20%.", action: "Set 100 · 80/20", result: "Reviewer 20.00 · Developer 80.00" },
      { title: "Save the draft", desc: "Terms v1, hashed on the server.", action: "Save draft", result: "Draft saved · terms v1 · 0xfd86…6524" },
    ],
    check: "Draft created. Nothing is charged yet.",
    side: (d) => ({ ...MAYA, ...(d >= 3 ? DRAFT : ZERO) }),
  },
  {
    tab: "Accept", icon: <Users size={14} />, who: "Developer + reviewer", url: "/app/bounties/bwypampbww",
    title: "Both contributors agree first",
    body: "Each contributor signs in, proves the named wallet and accepts the exact terms version.",
    doing: "Andi accepts terms v1, then Budi does. Any edit to the draft would reset both.",
    chain: "The terms hash both accepted is the one the escrow will store.",
    tasks: [
      { title: "Andi accepts as developer", desc: "Signed in as @andi-dev with 0x3C44…93BC.", action: "Accept terms v1", result: "Accepted by @andi-dev" },
      { title: "Budi accepts as reviewer", desc: "Signed in as @budi-review with 0x90F7…b906.", action: "Accept terms v1", result: "Accepted by @budi-review" },
    ],
    check: "Both accepted the same terms hash. Ready to fund.",
    side: (d) => ({ ...DRAFT, who: d >= 1 ? "budi-review" : "andi-dev", wallet: d >= 1 ? "0x90F7…b906" : "0x3C44…93BC" }),
  },
  {
    tab: "Fund", icon: <Vault size={14} />, who: "Maintainer", url: "/app/bounties/bwypampbww",
    title: "Lock 100 tUSD8 in escrow",
    body: "Approve the allowance, then fund. Nothing shows as funded before the receipt confirms.",
    doing: "Two wallet confirmations: approve, then fund with the agreed terms hash.",
    chain: "fund() stores both recipients, both amounts and the expiry. Terms are now fixed.",
    tasks: [
      {
        title: "Approve the allowance", desc: "Let the escrow pull exactly 100 tUSD8.", action: "Approve 100.00 tUSD8", result: "Allowance confirmed", tx: "0x41c2…a9e0",
        sheet: { title: "Approve tUSD8", lines: [["Spender", "Escrow 0x5FC8…5707"], ["Amount", "100.00 tUSD8"]] },
      },
      {
        title: "Fund the escrow", desc: "fund() with the agreed terms hash and expiry.", action: "Fund escrow", result: "Funded · receipt confirmed", tx: "0xe172…d744",
        sheet: { title: "fund(…)", lines: [["Total", "100.00 tUSD8"], ["Split", "80 / 20"], ["Terms", "0xfd86…6524"]] },
        detail: [["tx", "0xe172…d744"], ["locked", "100.00 tUSD8"], ["expires", "2026-12-14 14:19 UTC"]],
      },
    ],
    check: "Escrow holds 100.00. Terms are fixed.",
    side: (d) => ({ ...MAYA, total: 100, paid: 0, locked: d >= 2 ? 100 : 0, refunded: 0 }),
  },
  {
    tab: "Review", icon: <MessageSquareCheck size={14} />, who: "Reviewer, then maintainer", url: "/app/bounties/bwypampbww",
    title: "A useful review gets paid",
    body: "Budi asks for changes and records how he tested. That work is paid even though the code is not done.",
    doing: "Budi attaches his GitHub review. Maya accepts it and signs the release.",
    chain: "releaseReview() pays 20 to Budi. The developer's 80 stays locked.",
    tasks: [
      {
        title: "Budi attaches his review", desc: "Request changes on commit 3f9c2a1.", action: "Attach review", result: "Changes requested · evidence 0xc93e…41af",
        detail: [["steps", "JPY · 3 × ¥333 · export CSV"], ["actual", "UI ¥999 · CSV ¥1,000"], ["expected", "Both ¥999"]],
      },
      {
        title: "Maya accepts the review", desc: "Fresh GitHub check, then her wallet signs.", action: "Accept and pay 20.00", result: "Paid 20.00 to @budi-review", tx: "0xd6f9…d818",
        sheet: { title: "releaseReview(…)", lines: [["To", "@budi-review"], ["Amount", "20.00 tUSD8"], ["Evidence", "0xc93e…41af"]] },
      },
    ],
    check: "Reviewer paid. The developer's 80 stays locked.",
    side: (d) => ({ who: d >= 1 ? MAYA.who : "budi-review", wallet: d >= 1 ? MAYA.wallet : "0x90F7…b906", total: 100, paid: d >= 2 ? 20 : 0, locked: d >= 2 ? 80 : 100, refunded: 0 }),
  },
  {
    tab: "Settle", icon: <GitMerge size={14} />, who: "Maintainer", url: "/app/bounties/bwypampbww",
    title: "Merge, release, share the proof",
    body: "When GitHub confirms the merge, the maintainer releases the developer share. The page stays public.",
    doing: "PR #57 merges on GitHub. Maya releases 80 to Andi and copies the proof link.",
    chain: "releaseDeveloper() pays 80. Funded 100 = paid 100 + locked 0 + refunded 0.",
    tasks: [
      { title: "GitHub reports the merge", desc: "PR #57 into main, author and issue link match.", action: "Refresh from GitHub", result: "PR #57 merged · a41d07e" },
      {
        title: "Release the developer payout", desc: "The merge alone never moves money.", action: "Release 80.00", result: "Paid 80.00 to @andi-dev", tx: "0x228c…fbbb",
        sheet: { title: "releaseDeveloper(…)", lines: [["To", "@andi-dev"], ["Amount", "80.00 tUSD8"], ["Merge", "a41d07e"]] },
      },
      { title: "Share the proof", desc: "A public, read-only bounty page.", action: "Copy proof link", result: "Copied /app/bounties/bwypampbww" },
    ],
    check: "Settled. Funded 100 = paid 100 + locked 0 + refunded 0.",
    side: (d) => ({ ...MAYA, total: 100, paid: d >= 2 ? 100 : 20, locked: d >= 2 ? 0 : 80, refunded: 0 }),
  },
];

/* ------------------------------------------------------------------ timeline */
type S = { cursor: string | null; press: boolean; done: number; pending: number; sheet: number; check: boolean };
const INIT: S = { cursor: null, press: false, done: 0, pending: -1, sheet: -1, check: false };

function beatsFor(tasks: Task[]): { beats: [number, Partial<S>][]; end: number } {
  const beats: [number, Partial<S>][] = [];
  let t = 600;
  tasks.forEach((task, k) => {
    beats.push([t, { cursor: `btn-${k}`, press: false }], [t + 800, { press: true }], [t + 1000, { press: false }]);
    t += 1000;
    if (task.sheet) {
      beats.push([t + 100, { sheet: k }], [t + 500, { cursor: "sheet-ok" }], [t + 1300, { press: true }], [t + 1500, { press: false, sheet: -1 }]);
      t += 1500;
    }
    if (task.tx) {
      beats.push([t + 100, { pending: k, cursor: null }], [t + 1400, { pending: -1, done: k + 1 }]);
      t += 1400;
    } else {
      beats.push([t + 250, { done: k + 1 }]);
      t += 250;
    }
    t += 650;
  });
  beats.push([t, { cursor: null, check: true }]);
  return { beats, end: t + 3200 };
}

function useScript(tasks: Task[], playing: boolean) {
  const [s, setS] = useState(INIT);
  useEffect(() => {
    if (!playing) return;
    if (reducedMotion()) return setS({ ...INIT, done: tasks.length, check: true });
    const { beats, end } = beatsFor(tasks);
    const timers: ReturnType<typeof setTimeout>[] = [];
    const run = () => {
      setS(INIT);
      for (const [at, p] of beats) timers.push(setTimeout(() => setS((x) => ({ ...x, ...p })), at));
      timers.push(setTimeout(run, end));
    };
    run();
    return () => timers.forEach(clearTimeout);
  }, [tasks, playing]);
  return s;
}

/* ------------------------------------------------------------------ cursor */
type Reg = (key: string) => (el: HTMLElement | null) => void;

function useCursor(stage: React.RefObject<HTMLDivElement | null>, target: string | null) {
  const els = useRef(new Map<string, HTMLElement>());
  const [pos, setPos] = useState({ x: 120, y: 120 });
  const reg: Reg = useCallback((key) => (el) => void (el ? els.current.set(key, el) : els.current.delete(key)), []);
  useLayoutEffect(() => {
    const el = target ? els.current.get(target) : null;
    if (!el || !stage.current) return;
    const a = el.getBoundingClientRect();
    const b = stage.current.getBoundingClientRect();
    setPos({ x: a.left - b.left + a.width * 0.6, y: a.top - b.top + a.height * 0.6 });
  }, [target, stage]);
  return { reg, pos };
}

function Cursor({ x, y, press, show }: { x: number; y: number; press: boolean; show: boolean }) {
  return (
    <motion.div aria-hidden className="pointer-events-none absolute left-0 top-0 z-30" initial={false} animate={{ x, y, opacity: show ? 1 : 0 }} transition={{ x: { duration: 0.75, ease: [0.65, 0, 0.35, 1] }, y: { duration: 0.75, ease: [0.65, 0, 0.35, 1] }, opacity: { duration: 0.2 } }}>
      <AnimatePresence>
        {press && <motion.span key="r" className="absolute -left-3 -top-3 size-6 rounded-full border-2 border-mint" initial={{ scale: 0.4, opacity: 0.9 }} animate={{ scale: 1.6, opacity: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: EASE }} />}
      </AnimatePresence>
      <motion.svg width="20" height="22" viewBox="0 0 20 22" animate={{ scale: press ? 0.82 : 1 }} transition={{ duration: 0.12 }} style={{ filter: "drop-shadow(0 3px 6px rgb(0 0 0 / 0.6))" }}>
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
  return <span className="num">{x.toFixed(2)}</span>;
}

/* ------------------------------------------------------------------ window */
function TaskRow({ task, k, s, reg, last }: { task: Task; k: number; s: S; reg: Reg; last: boolean }) {
  const done = s.done > k;
  const current = s.done === k;
  const pending = s.pending === k;
  const pressed = s.press && s.cursor === `btn-${k}`;
  return (
    <li className="relative grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2.5 pb-4 last:pb-0">
      {!last && <span aria-hidden className={cx("absolute left-[0.6875rem] top-7 bottom-1 w-px transition-colors duration-500", done ? "bg-mint/40" : "bg-white/[0.08]")} />}
      <span className={cx("relative grid size-6 place-items-center rounded-full text-[0.68rem] font-medium transition-colors duration-300", done ? "bg-mint text-mint-ink" : pending ? "bg-amber/15 text-amber ring-1 ring-amber/40" : current ? "bg-white/[0.08] text-white ring-1 ring-white/25" : "bg-white/[0.04] text-white/35 ring-1 ring-white/10")}>
        {done ? <Check size={14} className="animate-icon-success" /> : pending ? <Clock3 size={13} className="animate-spin [animation-duration:2.2s]" /> : <span className="num">{k + 1}</span>}
      </span>
      <div className="min-w-0">
        <p className={cx("text-[0.8125rem] font-medium transition-colors", done || current || pending ? "text-white" : "text-white/45")}>{task.title}</p>
        <p className="mt-0.5 text-[0.72rem] text-white/45">{task.desc}</p>
        <AnimatePresence mode="wait" initial={false}>
          {current && !pending && (
            <motion.span
              key="btn"
              ref={reg(`btn-${k}`)}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0, scale: pressed ? 0.95 : 1 }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
              transition={{ duration: 0.25, ease: EASE }}
              className="mt-2 inline-flex h-7 items-center rounded-full bg-white/[0.08] px-3 text-[0.72rem] font-medium text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12),inset_0_1px_0_rgb(255_255_255/0.1)]"
            >
              {task.action}
            </motion.span>
          )}
          {pending && (
            <motion.p key="pend" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-2 flex items-center gap-2 text-[0.72rem] text-amber">
              Pending <span className="font-mono text-white/45">{task.tx}</span>
            </motion.p>
          )}
          {done && (
            <motion.div key="done" initial={{ opacity: 0, y: 4, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.35, ease: EASE }}>
              <p className="mt-1.5 flex items-center gap-1.5 text-[0.72rem] text-mint">
                <Check size={13} /> {task.result}
              </p>
              {task.detail && (
                <dl className="mt-2 grid gap-1 rounded-lg bg-white/[0.035] px-3 py-2 text-[0.7rem] ring-1 ring-inset ring-white/[0.06]">
                  {task.detail.map(([a, b]) => (
                    <div key={a} className="flex justify-between gap-3">
                      <dt className="text-white/45">{a}</dt>
                      <dd className="truncate font-mono text-white/85">{b}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </li>
  );
}

function Sheet({ task, show, s, reg }: { task?: Task; show: boolean; s: S; reg: Reg }) {
  return (
    <AnimatePresence>
      {show && task?.sheet && (
        <motion.div
          className="absolute right-3 top-3 z-20 w-56 rounded-xl border border-white/10 bg-[#141518] p-3.5 shadow-[0_24px_60px_rgb(0_0_0/0.75)]"
          initial={{ opacity: 0, y: -8, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.97 }}
          transition={{ duration: 0.25, ease: EASE }}
        >
          <p className="flex items-center gap-1.5 text-[0.72rem] text-white/50">
            <Wallet size={12} aria-hidden /> Wallet · QDay Aevum
          </p>
          <p className="mt-1.5 text-[0.8125rem] font-medium text-white">{task.sheet.title}</p>
          <dl className="mt-2 grid gap-1 text-[0.72rem]">
            {task.sheet.lines.map(([a, b]) => (
              <div key={a} className="flex justify-between gap-2">
                <dt className="text-white/45">{a}</dt>
                <dd className="truncate font-mono text-white/85">{b}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 flex justify-end gap-2">
            <span className="inline-flex h-7 items-center rounded-md px-2.5 text-xs text-white/50">Reject</span>
            <span ref={reg("sheet-ok")} className={cx("inline-flex h-7 items-center rounded-md bg-[#e6e6e6] px-3 text-xs font-medium text-[#2f3031] transition-transform", s.press && s.cursor === "sheet-ok" && "scale-95")}>
              Confirm
            </span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Screen({ i, playing }: { i: number; playing: boolean }) {
  const C = CHAPTERS[i];
  const s = useScript(C.tasks, playing);
  const stage = useRef<HTMLDivElement>(null);
  const { reg, pos } = useCursor(stage, s.cursor);
  const side = C.side(s.done);

  return (
    <div ref={stage} className="relative grid min-h-[420px] grid-cols-[minmax(0,1fr)] sm:grid-cols-[2.75rem_minmax(0,1fr)] md:grid-cols-[2.75rem_minmax(0,1fr)_11.5rem]">
      {/* rail */}
      <nav aria-hidden className="hidden flex-col items-center gap-1.5 border-r border-white/[0.07] py-3.5 sm:flex">
        <svg width="18" height="18" viewBox="0 0 22 22" className="mb-1.5">
          <rect x="1" y="5" width="5" height="12" rx="2" fill="#83E9BC" />
          <rect x="8" y="5" width="13" height="12" rx="2" fill="#F3F5F7" />
        </svg>
        {CHAPTERS.map((c, n) => (
          <span key={c.tab} className={cx("num grid size-7 place-items-center rounded-md text-[0.7rem] font-medium transition-colors duration-300", n < i || (n === i && s.check) ? "bg-mint text-mint-ink" : n === i ? "bg-white/[0.08] text-white ring-1 ring-white/25" : "text-white/35 ring-1 ring-white/[0.08]")}>
            {n < i || (n === i && s.check) ? <Check size={14} /> : n + 1}
          </span>
        ))}
      </nav>

      {/* main */}
      <div className="relative min-w-0 px-4 py-4 sm:px-5">
        <p className="text-[0.78rem] text-white/45">
          Step {i + 1} · {C.tab}
        </p>
        <p className="mt-2.5 text-[0.8125rem] font-medium text-white">Do it</p>
        <ol className="mt-3">
          {C.tasks.map((t, k) => (
            <TaskRow key={t.title} task={t} k={k} s={s} reg={reg} last={k === C.tasks.length - 1} />
          ))}
        </ol>
        <div className="mt-4 border-t border-white/[0.07] pt-3">
          <p className="text-[0.8125rem] font-medium text-white">Check</p>
          <AnimatePresence mode="wait" initial={false}>
            {s.check ? (
              <motion.p key="ok" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="mt-2 flex items-center gap-2 rounded-lg bg-mint/[0.08] px-3 py-2.5 text-[0.75rem] text-mint ring-1 ring-inset ring-mint/20">
                <Check size={14} className="shrink-0" />
                <span><span className="font-medium">Passed.</span> {C.check}</span>
              </motion.p>
            ) : (
              <motion.p key="wait" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-2 rounded-lg bg-white/[0.03] px-3 py-2.5 text-[0.75rem] text-white/45 ring-1 ring-inset ring-white/[0.06]">
                Finish the steps above, then the bounty updates.
              </motion.p>
            )}
          </AnimatePresence>
        </div>
        <Sheet task={C.tasks[s.sheet]} show={s.sheet >= 0} s={s} reg={reg} />
      </div>

      {/* side */}
      <aside aria-hidden className="hidden border-l border-white/[0.07] px-3.5 py-4 md:block">
        <p className="text-[0.75rem] font-medium text-white">This bounty</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="truncate font-mono text-[0.7rem] text-white/50">{side.wallet}</span>
          <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[0.65rem] font-medium text-white/80">Aevum</span>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.p key={side.who} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-2.5 flex items-center gap-2 text-[0.75rem] text-white/75">
            {side.who !== "visitor" ? <Avatar login={side.who} size={18} /> : <span className="size-[18px] rounded-full bg-white/10" />}
            {side.who === "visitor" ? "Not signed in" : `@${side.who}`}
          </motion.p>
        </AnimatePresence>
        <dl className="mt-3 grid gap-2 text-[0.7rem]">
          {(["total", "paid", "locked", "refunded"] as const).map((k) => (
            <div key={k} className="flex justify-between">
              <dt className="capitalize text-white/45">{k}</dt>
              <dd className={cx("text-white", k === "paid" && side.paid > 0 && "text-mint")}>
                <Money v={side[k]} />
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-5 flex justify-between text-[0.72rem] text-white/45">
          Progress <span className="num text-white/80">{i + (s.check ? 1 : 0)} / 6</span>
        </p>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.08]">
          <motion.div className="h-full rounded-full bg-mint" animate={{ width: `${((i + (s.check ? 1 : 0)) / 6) * 100}%` }} transition={{ duration: 0.6, ease: EASE }} />
        </div>
        <div className="mt-2.5 flex gap-1.5">
          {CHAPTERS.map((c, n) => (
            <span key={c.tab} className={cx("size-2 rounded-[3px] transition-colors duration-300", n < i || (n === i && s.check) ? "bg-mint" : "bg-white/[0.12]")} />
          ))}
        </div>
      </aside>

      <Cursor x={pos.x} y={pos.y} press={s.press} show={!!s.cursor} />
    </div>
  );
}

/** App window with a glass front layer: reflection, top edge light and a soft inner vignette. */
function Stage({ i, playing }: { i: number; playing: boolean }) {
  return (
    <div className="relative">
      <div aria-hidden className="pointer-events-none absolute -inset-10 -z-10 rounded-[40px] bg-[radial-gradient(60%_50%_at_60%_40%,rgb(131_233_188/0.10),transparent_70%)] blur-2xl" />
      <div className="relative isolate overflow-hidden rounded-[18px] border border-white/[0.1] bg-[#0c0d10] shadow-[0_40px_80px_-30px_rgb(0_0_0/0.9),0_0_0_1px_rgb(0_0_0/0.6)]">
        <div className="flex h-9 items-center gap-1.5 border-b border-white/[0.07] bg-white/[0.02] px-3.5">
          <i className="size-2 rounded-full bg-white/20" />
          <i className="size-2 rounded-full bg-white/20" />
          <i className="size-2 rounded-full bg-white/20" />
          <span className="mx-auto truncate rounded-full bg-white/[0.05] px-3 py-0.5 font-mono text-[0.65rem] text-white/50 ring-1 ring-inset ring-white/[0.06]">bountwin · {CHAPTERS[i].url}</span>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={i} initial={{ opacity: 0, filter: "blur(6px)" }} animate={{ opacity: 1, filter: "blur(0px)" }} exit={{ opacity: 0, filter: "blur(6px)" }} transition={{ duration: 0.35, ease: EASE }}>
            <Screen i={i} playing={playing} />
          </motion.div>
        </AnimatePresence>
        {/* glass front layer */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-40 rounded-[18px]"
          style={{
            background:
              "linear-gradient(115deg, rgb(255 255 255 / 0.075) 0%, rgb(255 255 255 / 0.03) 16%, rgb(255 255 255 / 0) 30%, rgb(255 255 255 / 0) 64%, rgb(255 255 255 / 0.025) 80%, rgb(255 255 255 / 0) 100%), radial-gradient(120% 60% at 50% 0%, rgb(255 255 255 / 0.05), transparent 55%)",
            boxShadow: "inset 0 1px 0 rgb(255 255 255 / 0.16), inset 0 0 0 1px rgb(255 255 255 / 0.04), inset 0 -30px 60px -40px rgb(0 0 0 / 0.6)",
          }}
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ section */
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

        <div className="sticky top-[86px] z-30 mt-10 flex justify-center">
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

        <div className="mx-auto mt-6 grid max-w-[1080px] grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-12">
          <div>
            {CHAPTERS.map((c, i) => (
              <div key={c.tab} ref={(el) => void (blocks.current[i] = el)} data-i={i} className="flex min-h-[70vh] flex-col justify-center py-10 lg:min-h-[78vh]">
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
            <div className="sticky" style={{ top: "max(140px, calc(50vh - 220px))" }}>
              <Stage i={active} playing={visible} />
              <p className="mt-4 text-center text-xs text-white/35">Step {active + 1}: the same steps you take in the real app. Example values.</p>
            </div>
          </div>
        </div>
      </section>
    </MotionConfig>
  );
}
