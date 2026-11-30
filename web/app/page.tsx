import Link from "next/link";
import { Footer } from "@/components/footer";
import { SiteNav } from "@/components/landing/nav";
import { Faq, HowItWorks, Proof } from "@/components/landing/sections";
import { Simulation } from "@/components/landing/simulation";

export default function Landing() {
  return (
    <>
      <SiteNav />
      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-16 sm:px-6 sm:pt-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-16">
          <div>
            <h1 className="text-[2.75rem] font-semibold leading-[1.02] tracking-[-0.035em] sm:text-6xl lg:text-[4rem]">
              One issue.
              <br />
              Two payouts.
            </h1>
            <p className="mt-6 max-w-md text-lg leading-relaxed text-muted">
              Fund a GitHub issue once and split it in two. An accepted review pays the reviewer. A merged, confirmed fix pays the developer. Each share unlocks on its own.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/app" className="btn btn-primary h-11 px-5">
                Explore bounties
              </Link>
              <a href="#demo" className="btn btn-secondary h-11 px-5">
                Try the demo
              </a>
            </div>
            <p className="mt-6 text-[0.8125rem] text-faint">Stablecoin escrow on the QDay Aevum testnet · tUSD8</p>
          </div>
          <div id="demo" className="scroll-mt-28">
            <Simulation />
          </div>
        </section>
        <HowItWorks />
        <Proof />
        <Faq />
      </main>
      <Footer />
    </>
  );
}
