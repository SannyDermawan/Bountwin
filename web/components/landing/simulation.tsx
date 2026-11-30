"use client";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { Check, GitMerge, Lock, Play, RotateCcw, ShieldCheck } from "lucide-react";
import { Avatar, Pill, cx } from "../ui";

const TOTAL = 100;
const SHARES = [
  { key: "reviewer", login: "budi-review", name: "Budi", role: "Reviewer", amount: 20, condition: "the review is accepted" },
  { key: "developer", login: "andi-dev", name: "Andi", role: "Developer", amount: 80, condition: "the PR is merged and released" },
] as const;

const EASE = [0.23, 1, 0.32, 1] as const;

/** Count a number toward its target on state change; jumps when motion is reduced. */
function useTween(target: number, ms = 650) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = from.current;
    if (reduce || start === target) {
      from.current = target;
      setV(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - p, 5);
      setV(start + (target - start) * e);
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

const fmt = (n: number) => n.toFixed(2);

function Money({ value, className }: { value: number; className?: string }) {
  const v = useTween(value);
  return <span className={cx("num", className)}>{fmt(v)}</span>;
}

const LOG = [
  { text: "Escrow funded", amount: "100.00", hash: "0x7a1c…e4b2" },
  { text: "Review accepted · paid to Budi", amount: "20.00", hash: "0x9f3a…10cd" },
  { text: "PR #57 merged · paid to Andi", amount: "80.00", hash: "0x2be8…77a9" },
];

/** Hero preview. Step 0: 100 locked. Step 1: reviewer paid 20, 80 stays locked. Step 2: developer paid 80. */
export function Simulation() {
  const [step, setStep] = useState(0);
  const paid = (i: number) => step > i;
  const locked = TOTAL - SHARES.filter((_, i) => paid(i)).reduce((a, s) => a + s.amount, 0);
  const next = ["Accept the review to pay the reviewer, even though the code still needs changes.", "Waiting for the developer to update the PR. Merge it to release the rest.", "Both shares settled. Nothing left in escrow."][step];

  return (
    <MotionConfig reducedMotion="user">
      <div className="card relative overflow-hidden p-0" aria-label="Payout simulation">
        {/* header */}
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2 text-[0.8125rem] text-muted">
            <span className="truncate">bountwin-labs/ledger-kit #42</span>
          </div>
          <Pill tone="blue" icon={<Play size={11} aria-hidden />}>
            Simulation
          </Pill>
        </div>

        <>
          {/* escrow */}
          <div className="px-4 pb-4 pt-5 sm:px-5">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-[0.8125rem] text-muted">In escrow</p>
                <p className="mt-1 text-[2.5rem] font-semibold leading-none tracking-[-0.03em]" aria-live="polite">
                  <Money value={locked} />
                  <span className="ml-2 text-base font-normal tracking-normal text-faint">tUSD8</span>
                </p>
              </div>
              <span className={cx("mb-1 inline-flex items-center gap-1.5 text-[0.8125rem] transition-colors duration-300", locked ? "text-text" : "text-mint")}>
                {locked ? <Lock size={13} aria-hidden /> : <ShieldCheck size={14} aria-hidden />}
                {locked ? "Locked" : "Settled"}
              </span>
            </div>
            {/* split bar: each segment leaves the escrow when its share is paid */}
            <div className="mt-4 flex h-2.5 gap-1" aria-hidden>
              {SHARES.map((s, i) => (
                <motion.span
                  key={s.key}
                  className={cx("block h-full rounded-full", i === 0 ? "bg-mint" : "bg-text/85")}
                  animate={{ flexGrow: paid(i) ? 0.0001 : s.amount, opacity: paid(i) ? 0 : 1 }}
                  transition={{ duration: 0.55, ease: EASE }}
                  style={{ flexBasis: 0 }}
                />
              ))}
              {locked === 0 && <span className="block h-full flex-1 rounded-full bg-[rgb(243_245_247/0.08)]" />}
            </div>
            <div className="mt-2 flex justify-between text-xs text-faint">
              <span>Reviewer 20%</span>
              <span>Developer 80%</span>
            </div>
          </div>

          {/* recipients */}
          <ul className="grid border-t border-line">
            {SHARES.map((s, i) => (
              <li key={s.key} className={cx("flex items-center gap-3 px-4 py-3.5 transition-colors duration-300 sm:px-5", i > 0 && "border-t border-line", paid(i) && "bg-[rgb(131_233_188/0.04)]")}>
                <Avatar login={s.login} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-text">
                    {s.name} <span className="text-faint">· {s.role}</span>
                  </p>
                  <p className="truncate text-xs text-faint">Unlocks when {s.condition}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="text-sm font-medium">
                    <Money value={paid(i) ? s.amount : 0} />
                    <span className="ml-1 text-xs font-normal text-faint">/ {s.amount}.00</span>
                  </span>
                  <AnimatePresence mode="wait" initial={false}>
                    {paid(i) ? (
                      <motion.span key="paid" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.3, ease: EASE }}>
                        <Pill tone="mint" icon={<Check size={12} aria-hidden className="animate-icon-success" />}>
                          Paid
                        </Pill>
                      </motion.span>
                    ) : (
                      <motion.span key="locked" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                        <Pill icon={<Lock size={11} aria-hidden />}>Locked</Pill>
                      </motion.span>
                    )}
                  </AnimatePresence>
                </div>
              </li>
            ))}
          </ul>
        </>

        {/* receipt lines */}
        <div className="border-t border-dashed border-line-strong px-4 py-3 sm:px-5">
          <ol className="grid gap-1.5">
            <AnimatePresence initial={false}>
              {LOG.slice(0, step + 1).map((l) => (
                <motion.li
                  key={l.text}
                  initial={{ opacity: 0, y: 4, filter: "blur(4px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, transition: { duration: 0.12 } }}
                  transition={{ duration: 0.35, ease: EASE }}
                  className="flex items-baseline gap-2 text-xs"
                >
                  <span className="text-muted">{l.text}</span>
                  <span className="leader" aria-hidden />
                  <span className="num text-text">{l.amount}</span>
                  <span className="hidden font-mono text-faint sm:inline">{l.hash}</span>
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>
        </div>

        {/* action */}
        <div className="flex flex-col gap-3 border-t border-line bg-[rgb(12_14_17/0.5)] px-4 py-4 sm:flex-row sm:items-center sm:px-5">
          <p className="min-h-[2.5rem] flex-1 text-[0.8125rem] text-muted" aria-live="polite">
            <span className="text-text">Next action: </span>
            {next}
          </p>
          {step === 0 && (
            <button className="btn btn-primary" onClick={() => setStep(1)}>
              <Check size={15} aria-hidden /> Accept review
            </button>
          )}
          {step === 1 && (
            <button className="btn btn-primary" onClick={() => setStep(2)}>
              <GitMerge size={15} aria-hidden /> Merge and release
            </button>
          )}
          {step === 2 && (
            <button className="btn btn-secondary" onClick={() => setStep(0)}>
              <RotateCcw size={15} aria-hidden /> Replay
            </button>
          )}
        </div>
      </div>
    </MotionConfig>
  );
}
