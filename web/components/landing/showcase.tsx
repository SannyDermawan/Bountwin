"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { ArrowLeft, Check, CornerDownLeft, GitMerge, Hourglass, Lock, MessageSquareCheck, Play, RotateCcw, Undo2, Vault } from "lucide-react";
import { Avatar, cx } from "../ui";
import { Glass } from "./hero";

type Share = "locked" | "paid" | "refunded";
type Scene = "funded" | "review" | "merge" | "expiry";
const STATE: Record<Scene, { reviewer: Share; developer: Share }> = {
  funded: { reviewer: "locked", developer: "locked" },
  review: { reviewer: "paid", developer: "locked" },
  merge: { reviewer: "paid", developer: "paid" },
  expiry: { reviewer: "paid", developer: "refunded" },
};
const SCENES: { id: Scene; label: string; icon: ReactNode; lead: string; rest: string }[] = [
  { id: "funded", label: "Funded", icon: <Vault size={18} />, lead: "Lock it once.", rest: "100 tUSD8 sits in escrow, split 20/80 before anyone starts work." },
  { id: "review", label: "Review paid", icon: <MessageSquareCheck size={18} />, lead: "Pay for the review.", rest: "Budi requested changes and still earns his 20. The developer's 80 stays locked." },
  { id: "merge", label: "Merge paid", icon: <GitMerge size={18} />, lead: "Pay for the merge.", rest: "The PR merged on GitHub and the maintainer released 80 to Andi from her wallet." },
  { id: "expiry", label: "Expiry refund", icon: <Hourglass size={18} />, lead: "Refund what is left.", rest: "After expiry anyone can return unpaid shares to the funder: 20 paid, 80 refunded, 0 locked." },
];
const EASE = [0.23, 1, 0.32, 1] as const;

function useTween(target: number, ms = 650) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current;
    if (start === target || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = target;
      setV(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      setV(start + (target - start) * (1 - Math.pow(1 - p, 5)));
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}
function Money({ value, className }: { value: number; className?: string }) {
  const v = useTween(value);
  return <span className={cx("num", className)}>{v.toFixed(2)}</span>;
}

function Status({ s }: { s: Share }) {
  const map = {
    locked: { icon: <Lock size={11} />, text: "Locked", cls: "text-muted bg-white/5" },
    paid: { icon: <Check size={11} className="animate-icon-success" />, text: "Paid", cls: "text-mint bg-mint/10" },
    refunded: { icon: <Undo2 size={11} />, text: "Refunded", cls: "text-amber bg-amber/10" },
  }[s];
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={s}
        initial={{ opacity: 0, y: 2 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -2 }}
        transition={{ duration: 0.2, ease: EASE }}
        className={cx("inline-flex h-[22px] w-[5.25rem] shrink-0 items-center justify-center gap-1 rounded-md text-[0.75rem] font-medium", map.cls)}
      >
        <span aria-hidden>{map.icon}</span>
        {map.text}
      </motion.span>
    </AnimatePresence>
  );
}

const F = { t: "Funded by @maya-maintainer", a: "100.00", h: "0x7a1c…e4b2" };
const R = { t: "Review accepted → @budi-review", a: "20.00", h: "0x9f3a…10cd" };
const LOG: Record<Scene, { t: string; a: string; h: string }[]> = {
  funded: [F],
  review: [F, R],
  merge: [F, R, { t: "PR #57 merged → @andi-dev", a: "80.00", h: "0x2be8…77a9" }],
  expiry: [F, R, { t: "Expired · refunded to funder", a: "80.00", h: "0xc410…3e07" }],
};

function Window({ scene, onPrimary }: { scene: Scene; onPrimary: () => void }) {
  const st = STATE[scene];
  const sum = (s: Share) => (st.reviewer === s ? 20 : 0) + (st.developer === s ? 80 : 0);
  const locked = sum("locked");
  const primary = { funded: "Accept review", review: "Merge and release", merge: "Replay", expiry: "Replay" }[scene];
  const next = {
    funded: "Budi submitted a review. Accept it to pay the reviewer.",
    review: "Waiting for the developer to update the PR.",
    merge: "Both payouts settled.",
    expiry: "Expired. The unpaid share went back to the funder.",
  }[scene];

  const row = (who: string, name: string, role: string, amount: number, s: Share) => (
    <li className={cx("flex items-center gap-3 rounded-lg px-2.5 py-2 transition-colors duration-300", s !== "locked" && "bg-white/[0.04]")}>
      <Avatar login={who} size={22} />
      <span className="min-w-0 flex-1 truncate text-[0.8125rem] text-text">
        {name} <span className="text-faint">{role}</span>
      </span>
      <span className="num text-[0.8125rem] text-muted">{amount.toFixed(2)}</span>
      <Status s={s} />
    </li>
  );

  return (
    <div className="rc-frame-inner text-left">
      <div className="flex h-14 items-center gap-3 border-b border-white/[0.07] px-4">
        <span className="grid size-7 place-items-center rounded-md bg-white/[0.06] text-muted" aria-hidden>
          <ArrowLeft size={14} />
        </span>
        <span className="min-w-0 flex-1 truncate text-[0.9375rem] text-text">
          ledger-kit #42 <span className="text-faint">· Invoice totals drift by one cent</span>
        </span>
        <span className="hidden items-center gap-1.5 rounded-md bg-blue/10 px-2 py-1 text-xs font-medium text-blue sm:inline-flex">
          <Play size={11} aria-hidden /> Simulation
        </span>
      </div>

      <div className="grid md:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <div className="border-b border-white/[0.07] p-2 md:border-b-0 md:border-r">
          <p className="px-2.5 pb-1.5 pt-2 text-xs font-medium text-faint">Shares</p>
          <ul className="grid gap-0.5">
            {row("budi-review", "Budi", "Reviewer", 20, st.reviewer)}
            {row("andi-dev", "Andi", "Developer", 80, st.developer)}
          </ul>
          <p className="px-2.5 pb-1.5 pt-4 text-xs font-medium text-faint">Evidence</p>
          <ul className="grid gap-0.5 text-[0.8125rem]">
            <li className="flex items-center gap-3 rounded-lg px-2.5 py-2">
              <MessageSquareCheck size={15} className="text-faint" aria-hidden />
              <span className="flex-1 text-text">Review on 3f9c2a1</span>
              <span className="text-xs text-amber">Changes requested</span>
            </li>
            <li className="flex items-center gap-3 rounded-lg px-2.5 py-2">
              <GitMerge size={15} className="text-faint" aria-hidden />
              <span className="flex-1 text-text">PR #57 → main</span>
              <span className={cx("text-xs", scene === "merge" ? "text-blue" : "text-faint")}>{scene === "merge" ? "Merged" : scene === "expiry" ? "Not merged" : "Open"}</span>
            </li>
          </ul>
        </div>

        <div className="p-5">
          <p className="text-xs text-faint">In escrow</p>
          <p className="mt-1 text-[2.25rem] font-semibold leading-none tracking-[-0.03em]" aria-live="polite">
            <Money value={locked} />
            <span className="ml-1.5 text-sm font-normal tracking-normal text-faint">tUSD8</span>
          </p>
          <div className="mt-4 flex h-2 gap-1" aria-hidden>
            {(["reviewer", "developer"] as const).map((k) => (
              <motion.span
                key={k}
                className={cx("block h-full rounded-full", k === "reviewer" ? "bg-mint" : "bg-text/85")}
                animate={{ flexGrow: st[k] === "locked" ? (k === "reviewer" ? 20 : 80) : 0.0001, opacity: st[k] === "locked" ? 1 : 0 }}
                transition={{ duration: 0.55, ease: EASE }}
                style={{ flexBasis: 0 }}
              />
            ))}
            {locked === 0 && <span className="block h-full flex-1 rounded-full bg-white/[0.07]" />}
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-2 text-xs">
            {(["paid", "locked", "refunded"] as const).map((k) => (
              <div key={k} className="rounded-md bg-white/[0.03] px-2.5 py-2">
                <dt className="capitalize text-faint">{k}</dt>
                <dd className="mt-0.5 text-sm text-text">
                  <Money value={sum(k)} />
                </dd>
              </div>
            ))}
          </dl>
          <ol className="mt-4 grid gap-1.5 border-t border-dashed border-white/10 pt-3">
            <AnimatePresence initial={false}>
              {LOG[scene].map((l) => (
                <motion.li
                  key={l.t}
                  initial={{ opacity: 0, y: 4, filter: "blur(4px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, transition: { duration: 0.1 } }}
                  transition={{ duration: 0.35, ease: EASE }}
                  className="flex items-baseline gap-2 text-xs"
                >
                  <span className="truncate text-muted">{l.t}</span>
                  <span className="leader" aria-hidden />
                  <span className="num text-text">{l.a}</span>
                  <span className="hidden font-mono text-faint lg:inline">{l.h}</span>
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>
        </div>
      </div>

      <div className="flex min-h-12 flex-wrap items-center gap-3 border-t border-white/[0.07] bg-white/[0.02] px-4 py-2">
        <p className="min-w-0 flex-1 text-xs text-muted" aria-live="polite">
          <span className="text-text">Next action:</span> {next}
        </p>
        <button onClick={onPrimary} className="inline-flex h-8 items-center gap-2 rounded-md px-2.5 text-[0.8125rem] font-medium text-text transition-colors hover:bg-white/[0.06]">
          {primary === "Replay" && <RotateCcw size={13} aria-hidden />}
          {primary}
          <span className="kbd" aria-hidden>
            <CornerDownLeft size={11} />
          </span>
        </button>
      </div>
    </div>
  );
}

// Fixed star field so server and client render identical positions.
const STARS = Array.from({ length: 46 }, (_, i) => ({ x: (i * 37.7) % 100, y: (i * 61.3) % 100, d: (i % 7) * 0.6, s: i % 5 === 0 ? 2 : 1 }));

export function Showcase() {
  const [scene, setScene] = useState<Scene>("funded");
  const meta = SCENES.find((s) => s.id === scene)!;
  const primary = () => setScene((s) => (s === "funded" ? "review" : s === "review" ? "merge" : "funded"));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (e.key === "Enter" && el?.closest?.("#demo") && el.tagName !== "BUTTON") primary();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <MotionConfig reducedMotion="user">
      <section id="demo" className="relative scroll-mt-20 px-4 py-28 sm:px-6 lg:py-56">
        <div className="text-center">
          <h2 className="rc-section-title">Watch one deposit pay twice.</h2>
          <p className="rc-section-sub">Each share unlocks on its own condition.</p>
        </div>
        <div className="relative mx-auto mt-14 max-w-[1100px]">
          <div aria-hidden className="pointer-events-none absolute -inset-x-6 -inset-y-16 -z-10 sm:-inset-x-24">
            {STARS.map((s, i) => (
              <span
                key={i}
                className="absolute rounded-full bg-white motion-safe:animate-[twinkle_4s_ease-in-out_infinite]"
                style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s, height: s.s, animationDelay: `${s.d}s`, opacity: 0.25 }}
              />
            ))}
            <Glass className="!z-0 opacity-45 blur-[2px]" />
          </div>
          <div className="rc-frame-outer">
            <Window scene={scene} onPrimary={primary} />
          </div>
        </div>

        <div className="mx-auto mt-10 flex w-fit items-center gap-1 rounded-2xl border border-white/[0.06] bg-[#0f1115] p-1.5 shadow-[inset_0_1px_0_rgb(255_255_255/0.05)]" role="tablist" aria-label="Simulation scenes">
          {SCENES.map((s) => (
            <div key={s.id} className="group relative">
              <button role="tab" aria-selected={scene === s.id} aria-label={s.label} className="rc-dock-btn" onClick={() => setScene(s.id)}>
                {s.icon}
              </button>
              <span className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-raised px-2 py-1 text-xs text-text opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
                {s.label}
              </span>
            </div>
          ))}
        </div>
        <p key={scene} className="animate-fade-blur-in mx-auto mt-6 max-w-md text-center text-[0.9375rem] leading-relaxed text-faint">
          <span className="font-medium text-text">{meta.lead}</span> {meta.rest}
        </p>
      </section>
    </MotionConfig>
  );
}
