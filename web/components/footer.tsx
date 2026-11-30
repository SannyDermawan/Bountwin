import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { chain, explorerAddress, shortHex } from "@/lib/chain";
import { CopyButton, Github, Logo } from "./ui";

const repoUrl = process.env.NEXT_PUBLIC_REPO_URL;
type L = { label: string; href: string | null; ext?: boolean };

const COLUMNS: { title: string; links: L[] }[] = [
  {
    title: "Product",
    links: [
      { label: "How it works", href: "/#demo" },
      { label: "GitHub checks", href: "/#checks" },
      { label: "Public proof", href: "/#proof" },
      { label: "FAQ", href: "/#faq" },
    ],
  },
  {
    title: "App",
    links: [
      { label: "Explore bounties", href: "/app" },
      { label: "My work", href: "/app/work" },
      { label: "Create bounty", href: "/app/bounties/new" },
    ],
  },
  {
    title: "Network",
    links: [
      { label: "QDay", href: "https://qday.io/", ext: true },
      { label: "Get test tokens", href: chain.faucet ?? "https://faucet.qday.info", ext: true },
      { label: "Explorer", href: chain.explorer ?? "https://explorer-test.qday.info", ext: true },
      { label: "Chain parameters", href: "https://wiki.qday.info/Knowledge/reference/chains", ext: true },
    ],
  },
  {
    title: "Developers",
    links: [
      { label: "Source code", href: repoUrl ?? null, ext: true },
      { label: "Escrow contract", href: chain.escrow ? explorerAddress(chain.escrow) : null, ext: true },
      { label: "tUSD8 token", href: explorerAddress(chain.token.address), ext: true },
      { label: "Builder Challenge", href: "https://dorahacks.io/hackathon/qday/detail", ext: true },
    ],
  },
];

function FooterLink({ l }: { l: L }) {
  if (!l.href) return <span className="text-[0.9375rem] text-white/30">{l.label}</span>;
  const cls = "group inline-flex items-center gap-1 text-[0.9375rem] text-white/80 transition-colors duration-200 hover:text-white";
  return l.ext ? (
    <a href={l.href} target="_blank" rel="noreferrer" className={cls}>
      {l.label}
      <ArrowUpRight size={13} aria-hidden className="text-white/30 transition-transform duration-200 group-hover:-translate-y-px group-hover:translate-x-px group-hover:text-white/60" />
    </a>
  ) : (
    <Link href={l.href} className={cls}>
      {l.label}
    </Link>
  );
}

/** Professional footer. The settlement receipt keeps the PRD's required network identity and escrow link. */
export function Footer() {
  const contract = chain.escrow ? explorerAddress(chain.escrow) : null;
  return (
    <footer className="mx-auto mt-16 w-full max-w-[1200px] px-4 pb-14 sm:px-6">
      <div className="border-t border-white/[0.08] pt-14">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,2fr)] lg:gap-0">
          {/* identity + receipt */}
          <div className="flex flex-col gap-8 lg:border-r lg:border-white/[0.08] lg:pr-12">
            <div>
              <Logo className="text-lg" />
              <p className="mt-3 text-[0.8125rem] text-white/50">© 2026 Bountwin · MIT licensed</p>
            </div>
            <div className="receipt grid gap-2 px-4 py-6 text-[0.78rem]">
              <p className="text-white/85">
                {chain.key === "aevum" ? (
                  <>
                    Built on{" "}
                    <a href="https://qday.io/" target="_blank" rel="noreferrer" className="underline decoration-white/25 underline-offset-2 hover:text-mint">
                      QDay
                    </a>{" "}
                    Aevum Testnet · Chain {chain.id}
                  </>
                ) : (
                  <>Local demo chain · Chain {chain.id} · deploys to QDay Aevum (44005)</>
                )}
              </p>
              <div className="my-1 border-t border-dashed border-white/15" />
              <div className="flex items-center justify-between gap-2">
                <span className="text-white/45">Escrow</span>
                {chain.escrow ? (
                  <span className="flex items-center gap-1">
                    <span className="font-mono text-white/85">{shortHex(chain.escrow)}</span>
                    <CopyButton value={chain.escrow} />
                  </span>
                ) : (
                  <span className="text-amber">Deployment pending</span>
                )}
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-white/45">Payout token</span>
                <span className="font-mono text-white/85">tUSD8 · {shortHex(chain.token.address)}</span>
              </div>
              {contract && (
                <a href={contract} target="_blank" rel="noreferrer" className="mt-1 inline-flex w-fit items-center gap-1 text-white/70 hover:text-mint">
                  View contract <ArrowUpRight size={12} aria-hidden />
                </a>
              )}
            </div>
            <p className="mt-auto inline-flex w-fit items-center gap-2 rounded-full border border-white/[0.08] px-3 py-1.5 text-xs text-white/45">
              <span className="relative inline-flex size-1.5 rounded-full bg-mint">
                <span className="absolute inset-0 rounded-full bg-mint motion-safe:animate-pulse-glow" />
              </span>
              Testnet only · no real funds
            </p>
          </div>

          {/* link columns */}
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-8 gap-y-10 sm:grid-cols-4 lg:pl-16">
            {COLUMNS.map((c) => (
              <div key={c.title}>
                <h2 className="text-[0.9375rem] font-medium text-white">{c.title}</h2>
                <ul className="mt-4 grid gap-3">
                  {c.links.map((l) => (
                    <li key={l.label}>
                      <FooterLink l={l} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        {/* bottom bar: source on the left, network on the right */}
        <div className="mt-14 flex flex-wrap items-center justify-between gap-6 border-t border-white/[0.08] pt-6">
          {repoUrl ? (
            <a
              href={repoUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="Bountwin on GitHub"
              className="group inline-flex items-center gap-2.5 rounded-full border border-white/[0.1] py-1.5 pl-1.5 pr-3.5 text-[0.8125rem] text-white/70 transition-colors duration-200 hover:border-white/20 hover:text-white"
            >
              <span className="grid size-7 place-items-center rounded-full bg-white text-[#0b0c0e]">
                <Github size={15} aria-hidden />
              </span>
              SannyDermawan/Bountwin
            </a>
          ) : (
            <span />
          )}
          <a href="https://qday.io/" target="_blank" rel="noreferrer" aria-label="Built on QDay" className="group inline-flex items-center gap-3 text-xs text-white/45 transition-colors hover:text-white/70">
            Built on
            {/* eslint-disable-next-line @next/next/no-img-element -- static brand SVG */}
            <img src="/brand/qday.svg" alt="QDay" width={78} height={23} className="h-[22px] w-auto opacity-80 transition-opacity group-hover:opacity-100" />
          </a>
        </div>
      </div>
    </footer>
  );
}
