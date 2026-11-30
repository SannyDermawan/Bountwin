import Link from "next/link";
import { ArrowRight, Wallet } from "lucide-react";
import { AnchorLink } from "./nav";
import { Stripes } from "./stripes";

export function Hero() {
  return (
    <section className="relative isolate -mt-[88px] flex flex-col items-center justify-center overflow-hidden px-4 pb-16 pt-28 text-center" style={{ minHeight: "max(640px, 100svh)" }}>
      <Stripes className="-z-10" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-56 bg-gradient-to-t from-transparent to-bg" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-56 bg-gradient-to-b from-transparent to-bg" />
      <div className="rc-fade-up max-w-3xl">
        <h1 className="text-[2.75rem] font-semibold leading-[1.1] tracking-[-0.02em] text-white [text-shadow:0_4px_4px_rgb(0_0_0/0.15)] sm:text-[4rem]">
          One issue.
          <br />
          Two payouts.
        </h1>
        <p className="rc-fade-up-late mx-auto mt-6 max-w-[34rem] text-lg font-medium leading-snug text-white [text-shadow:0_2px_12px_rgb(0_0_0/0.55)]">
          Fund a GitHub issue once and split it in two. An accepted review pays the reviewer; a merged, confirmed fix pays the developer.
        </p>
      </div>
      <div className="rc-fade-up-later mt-10 flex flex-col items-center gap-3">
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/app" className="btn btn-light h-9 px-3.5">
            <Wallet size={15} aria-hidden /> Explore bounties
          </Link>
          <AnchorLink href="#demo" className="btn h-9 px-3.5 text-text/90 hover:text-white">
            See how it works <ArrowRight size={14} aria-hidden />
          </AnchorLink>
        </div>
        <p className="font-mono text-xs text-white/60 mix-blend-plus-lighter">QDay Aevum testnet · tUSD8 · Chain 44005</p>
      </div>
      <div className="rc-fade-up-later rc-announce mt-8">
        <a href="https://dorahacks.io/hackathon/qday/detail" target="_blank" rel="noreferrer">
          <span className="size-1.5 rounded-full bg-mint" aria-hidden />
          Built for Aevum Builder Challenge #1
          <ArrowRight size={13} aria-hidden />
        </a>
      </div>
    </section>
  );
}
