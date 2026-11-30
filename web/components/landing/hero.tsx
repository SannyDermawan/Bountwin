"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { ArrowRight, Wallet } from "lucide-react";

// Diagonal glass bars. Widths follow the product split: thin bars are the 20, wide bars the 80.
const BARS = [28, 112, 22, 140, 30, 96, 18, 160, 26, 104, 34, 72];

const NOISE =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)' opacity='0.55'/></svg>\")";

export function Glass({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  // Subtle pointer parallax; skipped when the visitor prefers reduced motion.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const x = (e.clientX / window.innerWidth - 0.5) * 18;
        const y = (e.clientY / window.innerHeight - 0.5) * 12;
        ref.current?.style.setProperty("transform", `translate3d(${x}px, ${y}px, 0) rotate(-36deg)`);
      });
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 -z-10 overflow-hidden ${className}`}
      style={{ maskImage: "radial-gradient(38% 46% at 50% 44%, #000 25%, transparent 100%)", WebkitMaskImage: "radial-gradient(38% 46% at 50% 44%, #000 25%, transparent 100%)" }}
    >
      <div
        ref={ref}
        className="absolute left-[-25%] top-[-35%] flex h-[170%] w-[150%] items-stretch justify-center gap-[30px] transition-transform duration-700 ease-[var(--ease-out-soft)]"
        style={{ transform: "rotate(-36deg)" }}
      >
        {BARS.map((w, i) => (
          <span
            key={i}
            className="block shrink-0 motion-safe:animate-[drift_14s_ease-in-out_infinite_alternate]"
            style={{
              width: w,
              animationDelay: `${-i * 1.7}s`,
              borderRadius: 999,
              background:
                w < 40
                  ? "linear-gradient(180deg, transparent 8%, rgb(131 233 188 / 0.95) 38%, rgb(40 160 120 / 0.85) 58%, transparent 92%)"
                  : "linear-gradient(180deg, transparent 6%, rgb(30 120 96 / 0.85) 30%, rgb(131 233 188 / 0.9) 50%, rgb(18 70 58 / 0.9) 70%, transparent 94%)",
              boxShadow: "inset 10px 0 18px rgb(255 255 255 / 0.28), inset -14px 0 24px rgb(0 0 0 / 0.55)",
              filter: "saturate(1.1)",
              opacity: 0.92,
            }}
          />
        ))}
      </div>
      <div className="absolute inset-0 mix-blend-overlay opacity-60" style={{ backgroundImage: NOISE }} />
      <div className="absolute inset-0" style={{ background: "radial-gradient(42% 32% at 50% 46%, rgb(17 19 23 / 0.55), transparent 70%)" }} />
    </div>
  );
}

export function Hero() {
  return (
    <section className="relative isolate -mt-[76px] flex min-h-[880px] flex-col items-center justify-center px-4 pb-24 pt-40 text-center sm:min-h-[968px]">
      <Glass />
      <div className="rc-fade-up max-w-3xl">
        <h1 className="text-[2.75rem] font-semibold leading-[1.1] tracking-[-0.02em] text-white [text-shadow:0_4px_4px_rgb(0_0_0/0.15)] sm:text-[4rem]">
          One issue.
          <br />
          Two payouts.
        </h1>
        <p className="rc-fade-up-late mx-auto mt-6 max-w-xl text-lg leading-relaxed text-text/90 [text-shadow:0_2px_8px_rgb(0_0_0/0.5)]">
          Fund a GitHub issue once and split it in two. An accepted review pays the reviewer; a merged, confirmed fix pays the developer.
        </p>
      </div>
      <div className="rc-fade-up-later mt-14 flex flex-col items-center gap-3">
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/app" className="btn btn-light h-9 px-3.5">
            <Wallet size={15} aria-hidden /> Explore bounties
          </Link>
          <a href="#demo" className="btn btn-secondary h-9 px-3.5">
            Try the demo
          </a>
        </div>
        <p className="text-xs text-text/70 mix-blend-plus-lighter">QDay Aevum testnet · tUSD8 · Chain 44005</p>
      </div>
      <div className="rc-fade-up-later mt-10 rc-announce">
        <a href="https://dorahacks.io/hackathon/qday/detail" target="_blank" rel="noreferrer">
          <span className="size-1.5 rounded-full bg-mint" aria-hidden />
          Built for Aevum Builder Challenge #1
          <ArrowRight size={13} aria-hidden />
        </a>
      </div>
    </section>
  );
}
