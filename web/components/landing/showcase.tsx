"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { ArrowLeft, Check, ChevronDown, CornerDownLeft, GitMerge, Hourglass, Lock, MessageSquareCheck, RotateCcw, Undo2, Vault } from "lucide-react";
import { Avatar, cx } from "../ui";
import { Stripes } from "./stripes";

type Share = "locked" | "paid" | "refunded";
type Scene = "funded" | "review" | "merge" | "expiry";
const ORDER: Scene[] = ["funded", "review", "merge", "expiry"];
const SCENE_MS = 5600;
const EASE = [0.23, 1, 0.32, 1] as const;

const SCENES: Record<Scene, { label: string; icon: ReactNode; query: string; lead: string; rest: string; reviewer: Share; developer: Share; primary: string; next: string }> = {
  funded: {
    label: "Escrow funded", icon: <Vault size={18} />, query: "ledger-kit #42",
    lead: "Lock it once.", rest: "100 tUSD8 sits in escrow, split 20/80 before anyone starts work.",
    reviewer: "locked", developer: "locked", primary: "Accept review", next: "Budi submitted a review. Accept it to pay him.",
  },
  review: {
    label: "Review paid", icon: <MessageSquareCheck size={18} />, query: "accept review @budi-review",
    lead: "Pay for the review.", rest: "Budi requested changes and still earns his 20. The developer's 80 stays locked.",
    reviewer: "paid", developer: "locked", primary: "Merge and release", next: "Waiting for the developer to update the PR.",
  },
  merge: {
    label: "Merge paid", icon: <GitMerge size={18} />, query: "release payout PR #57",
    lead: "Pay for the merge.", rest: "The PR merged on GitHub and the maintainer released 80 to Andi from her wallet.",
    reviewer: "paid", developer: "paid", primary: "Replay", next: "Both payouts settled. Nothing left in escrow.",
  },
  expiry: {
    label: "Expiry refund", icon: <Hourglass size={18} />, query: "refund expired #42",
    lead: "Refund what is left.", rest: "After expiry anyone can return unpaid shares to the funder: 20 paid, 80 refunded, 0 locked.",
    reviewer: "paid", developer: "refunded", primary: "Replay", next: "Expired. The unpaid share went back to the funder.",
  },
};

const LOG: Record<Scene, [string, string, string][]> = {
  funded: [["Funded by @maya-maintainer", "100.00", "0x7a1c…e4b2"]],
  review: [["Funded by @maya-maintainer", "100.00", "0x7a1c…e4b2"], ["Review accepted → @budi-review", "20.00", "0x9f3a…10cd"]],
  merge: [["Funded by @maya-maintainer", "100.00", "0x7a1c…e4b2"], ["Review accepted → @budi-review", "20.00", "0x9f3a…10cd"], ["PR #57 merged → @andi-dev", "80.00", "0x2be8…77a9"]],
  expiry: [["Funded by @maya-maintainer", "100.00", "0x7a1c…e4b2"], ["Review accepted → @budi-review", "20.00", "0x9f3a…10cd"], ["Expired · refunded to funder", "80.00", "0xc410…3e07"]],
};

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function useTween(target: number, ms = 700) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current;
    if (start === target || reduced()) {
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

/** Types the query like someone at the keyboard, with a blinking caret. */
function Typed({ text }: { text: string }) {
  const [n, setN] = useState(text.length);
  useEffect(() => {
    if (reduced()) return setN(text.length);
    setN(0);
    let i = 0;
    const id = setInterval(() => {
      i++;
      setN(i);
      if (i >= text.length) clearInterval(id);
    }, 42);
    return () => clearInterval(id);
  }, [text]);
  return (
    <span className="text-[0.9375rem] text-white">
      {text.slice(0, n)}
      <span aria-hidden className="ml-px inline-block h-[1.05em] w-px translate-y-[2px] bg-white motion-safe:animate-[caret_1s_steps(1)_infinite]" />
    </span>
  );
}

function Status({ s }: { s: Share }) {
  const map = {
    locked: { icon: <Lock size={11} />, text: "Locked", cls: "text-white/60 bg-white/[0.06]" },
    paid: { icon: <Check size={11} className="animate-icon-success" />, text: "Paid", cls: "text-mint bg-mint/10" },
    refunded: { icon: <Undo2 size={11} />, text: "Refunded", cls: "text-amber bg-amber/10" },
  }[s];
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={s}
        initial={{ opacity: 0, y: 3, filter: "blur(3px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        exit={{ opacity: 0, y: -3, filter: "blur(3px)" }}
        transition={{ duration: 0.22, ease: EASE }}
        className={cx("inline-flex h-[22px] w-[5.25rem] shrink-0 items-center justify-center gap-1 rounded-md text-[0.75rem] font-medium", map.cls)}
      >
        <span aria-hidden>{map.icon}</span>
        {map.text}
      </motion.span>
    </AnimatePresence>
  );
}

function Window({ scene, pressed, onPrimary }: { scene: Scene; pressed: boolean; onPrimary: () => void }) {
  const sc = SCENES[scene];
  const sum = (s: Share) => (sc.reviewer === s ? 20 : 0) + (sc.developer === s ? 80 : 0);
  const locked = sum("locked");
  const selected = scene === "review" ? 0 : scene === "funded" ? -1 : 1;
  const row = (i: number, who: string, name: string, role: string, amount: number, s: Share) => (
    <li className={cx("relative flex items-center gap-3 rounded-lg px-2.5 py-2", s !== "locked" && "text-white")}>
      {selected === i && <motion.span layoutId="row-sel" className="absolute inset-0 rounded-lg bg-white/[0.08]" transition={{ duration: 0.35, ease: EASE }} />}
      <Avatar login={who} size={22} />
      <span className="relative min-w-0 flex-1 truncate text-[0.8125rem] text-white">
        {name} <span className="text-white/45">{role}</span>
      </span>
      <span className="num relative text-[0.8125rem] text-white/60">{amount.toFixed(2)}</span>
      <span className="relative"><Status s={s} /></span>
    </li>
  );

  return (
    <div
      className="overflow-hidden rounded-xl text-left shadow-[0_0_0_1px_rgb(0_0_0/0.6),0_30px_80px_rgb(0_0_0/0.65),inset_0_1px_0_rgb(255_255_255/0.1)] backdrop-blur-xl"
      style={{ background: "linear-gradient(140deg, rgb(44 44 48 / 0.88) 0%, rgb(26 26 29 / 0.94) 45%, rgb(18 18 20 / 0.96) 100%)", border: "0.8px solid rgb(255 255 255 / 0.1)" }}
    >
      {/* search row */}
      <div className="flex h-[60px] items-center gap-3 border-b border-white/[0.08] px-4">
        <span className="grid size-7 place-items-center rounded-md bg-white/[0.08] text-white/70" aria-hidden>
          <ArrowLeft size={14} />
        </span>
        <span className="min-w-0 flex-1 truncate">
          <Typed text={sc.query} />
        </span>
        <span className="hidden h-9 items-center gap-2 rounded-lg border border-white/[0.12] bg-white/[0.03] px-3 text-[0.8125rem] text-white sm:inline-flex">
          <Vault size={14} aria-hidden className="text-white/60" /> ledger-kit #42 <ChevronDown size={14} aria-hidden className="text-white/50" />
        </span>
      </div>

      <div className="grid md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="border-b border-white/[0.08] p-2 md:border-b-0 md:border-r">
          <p className="px-2.5 pb-1.5 pt-2 text-xs font-medium text-white/45">Shares</p>
          <ul className="grid gap-0.5">
            {row(0, "budi-review", "Budi", "Reviewer", 20, sc.reviewer)}
            {row(1, "andi-dev", "Andi", "Developer", 80, sc.developer)}
          </ul>
          <p className="px-2.5 pb-1.5 pt-4 text-xs font-medium text-white/45">Evidence</p>
          <ul className="grid gap-0.5 text-[0.8125rem]">
            <li className="flex items-center gap-3 px-2.5 py-2">
              <MessageSquareCheck size={15} className="text-white/45" aria-hidden />
              <span className="flex-1 text-white">Review on 3f9c2a1</span>
              <span className="text-xs text-amber">Changes requested</span>
            </li>
            <li className="flex items-center gap-3 px-2.5 py-2">
              <GitMerge size={15} className="text-white/45" aria-hidden />
              <span className="flex-1 text-white">PR #57 → main</span>
              <span className={cx("text-xs", scene === "merge" ? "text-blue" : "text-white/45")}>{scene === "merge" ? "Merged" : scene === "expiry" ? "Not merged" : "Open"}</span>
            </li>
          </ul>
        </div>

        <div className="p-5">
          <p className="text-xs text-white/45">In escrow</p>
          <p className="mt-1 text-[2.25rem] font-semibold leading-none tracking-[-0.03em] text-white" aria-live="polite">
            <Money value={locked} />
            <span className="ml-1.5 text-sm font-normal tracking-normal text-white/45">tUSD8</span>
          </p>
          <div className="mt-4 flex h-2 gap-1" aria-hidden>
            {(["reviewer", "developer"] as const).map((k) => (
              <motion.span
                key={k}
                className={cx("block h-full rounded-full", k === "reviewer" ? "bg-mint" : "bg-white/85")}
                animate={{ flexGrow: sc[k] === "locked" ? (k === "reviewer" ? 20 : 80) : 0.0001, opacity: sc[k] === "locked" ? 1 : 0 }}
                transition={{ duration: 0.6, ease: EASE }}
                style={{ flexBasis: 0 }}
              />
            ))}
            {locked === 0 && <span className="block h-full flex-1 rounded-full bg-white/[0.07]" />}
          </div>
          <p className="mt-5 text-xs font-medium text-white/45">Information</p>
          <dl className="mt-1 text-[0.8125rem]">
            {(["paid", "locked", "refunded"] as const).map((k) => (
              <div key={k} className="flex items-center justify-between border-b border-white/[0.07] py-2">
                <dt className="capitalize text-white/55">{k}</dt>
                <dd className="text-white"><Money value={sum(k)} /></dd>
              </div>
            ))}
          </dl>
          <ol className="mt-3 grid gap-1.5">
            <AnimatePresence initial={false}>
              {LOG[scene].map(([t, a, h]) => (
                <motion.li
                  key={t}
                  initial={{ opacity: 0, y: 6, filter: "blur(4px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, transition: { duration: 0.1 } }}
                  transition={{ duration: 0.4, ease: EASE }}
                  className="flex items-baseline gap-2 text-xs"
                >
                  <span className="truncate text-white/60">{t}</span>
                  <span className="leader" aria-hidden />
                  <span className="num text-white">{a}</span>
                  <span className="hidden font-mono text-white/40 lg:inline">{h}</span>
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>
        </div>
      </div>

      {/* action bar */}
      <div className="flex min-h-12 items-center gap-3 border-t border-white/[0.08] bg-black/20 px-4 py-2">
        <span className="hidden items-center gap-2 text-[0.8125rem] text-white/70 sm:flex">
          <span className="grid size-5 place-items-center rounded-[5px] bg-mint text-mint-ink" aria-hidden>
            <Vault size={12} />
          </span>
          Bountwin Escrow
        </span>
        <p className="min-w-0 flex-1 truncate text-xs text-white/50 sm:text-right" aria-live="polite">{sc.next}</p>
        <button onClick={onPrimary} className="inline-flex h-8 shrink-0 items-center gap-2 rounded-md px-2 text-[0.8125rem] font-medium text-white transition-colors hover:bg-white/[0.06]">
          {sc.primary === "Replay" && <RotateCcw size={13} aria-hidden />}
          {sc.primary}
          <span className={cx("kbd transition-all duration-150", pressed && "scale-90 bg-white/20 text-white")} aria-hidden>
            <CornerDownLeft size={11} />
          </span>
        </button>
        <span className="hidden h-4 w-px bg-white/10 md:block" aria-hidden />
        <span className="hidden items-center gap-1 text-[0.8125rem] text-white/60 md:flex">
          Actions <span className="kbd">Ctrl</span>
          <span className="kbd">K</span>
        </span>
      </div>
    </div>
  );
}

export function Showcase() {
  const [scene, setScene] = useState<Scene>("funded");
  const [pressed, setPressed] = useState(false);
  const [paused, setPaused] = useState(false);
  const [cycle, setCycle] = useState(0); // restarts the progress bar
  const manualUntil = useRef(0);
  const sc = SCENES[scene];

  const go = useCallback((s: Scene, manual = false) => {
    if (manual) manualUntil.current = Date.now() + 12000;
    setScene(s);
    setCycle((c) => c + 1);
  }, []);
  const primary = () => go(scene === "funded" ? "review" : scene === "review" ? "merge" : "funded", true);

  // Autoplay reel: press the key, then move on. Off for reduced motion, on hover, and after manual input.
  useEffect(() => {
    if (reduced() || paused) return;
    const press = setTimeout(() => setPressed(true), SCENE_MS - 550);
    const next = setTimeout(() => {
      setPressed(false);
      if (Date.now() < manualUntil.current) return setCycle((c) => c + 1);
      go(ORDER[(ORDER.indexOf(scene) + 1) % ORDER.length]);
    }, SCENE_MS);
    return () => {
      clearTimeout(press);
      clearTimeout(next);
      setPressed(false);
    };
  }, [scene, cycle, paused, go]);

  return (
    <MotionConfig reducedMotion="user">
      <section id="demo" className="relative scroll-mt-20 px-4 py-28 sm:px-6 lg:py-56">
        <div className="text-center">
          <h2 className="rc-section-title">Watch one deposit pay twice.</h2>
          <p className="rc-section-sub">Each share unlocks on its own condition.</p>
        </div>

        <div className="relative mx-auto mt-14 max-w-[1204px]" onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)} onFocusCapture={() => setPaused(true)} onBlurCapture={() => setPaused(false)}>
          <div className="rc-frame-outer">
            <div className="rc-frame-inner relative overflow-hidden px-3 pb-28 pt-12 sm:px-10 sm:pt-20 lg:px-[12%]">
              <Stripes className="opacity-80" intensity={0.9} parallax={false} />
              <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/70 to-transparent" aria-hidden />
              <div className="relative">
                <Window scene={scene} pressed={pressed} onPrimary={primary} />
              </div>

              {/* dock */}
              <div className="absolute inset-x-0 bottom-6 flex justify-center">
                <div className="flex items-center gap-1.5 rounded-2xl border border-white/[0.08] bg-black/60 p-1.5 shadow-[inset_0_1px_0_rgb(255_255_255/0.06),0_10px_30px_rgb(0_0_0/0.5)] backdrop-blur-md" role="tablist" aria-label="Simulation scenes">
                  {ORDER.map((id) => {
                    const on = scene === id;
                    return (
                      <div key={id} className="relative">
                        <AnimatePresence>
                          {on && (
                            <motion.span
                              initial={{ opacity: 0, y: 4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: 4 }}
                              transition={{ duration: 0.2, ease: EASE }}
                              className="pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md border border-white/10 bg-[#111214] px-2.5 py-1 text-[0.8125rem] font-medium text-white shadow-lg"
                            >
                              {SCENES[id].label}
                            </motion.span>
                          )}
                        </AnimatePresence>
                        <button role="tab" aria-selected={on} aria-label={SCENES[id].label} className={cx("rc-dock-btn", on && "size-12")} onClick={() => go(id, true)}>
                          {SCENES[id].icon}
                        </button>
                        {on && !paused && (
                          <span key={cycle} aria-hidden className="absolute inset-x-2 -bottom-1 h-0.5 origin-left rounded-full bg-mint/80 motion-safe:animate-[progress_5.6s_linear_forwards]" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        <p key={scene} className="animate-fade-blur-in mx-auto mt-8 max-w-md text-center text-[0.9375rem] leading-relaxed text-white/45">
          <span className="font-medium text-white">{sc.lead}</span> {sc.rest}
        </p>
      </section>
    </MotionConfig>
  );
}
