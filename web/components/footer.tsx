import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { chain, explorerAddress, shortHex } from "@/lib/chain";
import { CopyButton, Logo } from "./ui";

const repoUrl = process.env.NEXT_PUBLIC_REPO_URL;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline gap-3 text-[0.8125rem]">
      <span className="shrink-0 text-faint">{label}</span>
      <span className="leader" aria-hidden />
      <span className="flex min-w-0 flex-wrap items-center justify-end gap-x-1 text-right text-text">{children}</span>
    </div>
  );
}

const ext = "inline-flex items-center gap-1 text-[0.8125rem] text-muted transition-colors hover:text-mint";

/** Required footer: a settlement receipt built from the same chain manifest as the detail page. */
export function Footer() {
  const contract = chain.escrow ? explorerAddress(chain.escrow) : null;
  return (
    <footer className="mx-auto w-full max-w-6xl px-4 pb-10 pt-20 sm:px-6">
      <div className="receipt px-5 py-9 sm:px-8">
        <div className="grid gap-8 md:grid-cols-[1fr_1.3fr] md:gap-12">
          <div className="grid content-start gap-3">
            <Logo className="text-base" />
            <p className="max-w-xs text-sm text-muted">One GitHub issue, two payouts. A review unlocks the reviewer share; a merged fix unlocks the developer share.</p>
            <p className="text-sm text-text">
              {chain.key === "aevum" ? (
                <>
                  Built on{" "}
                  <a href="https://qday.io/" target="_blank" rel="noreferrer" className="underline decoration-line-strong hover:text-mint">
                    QDay
                  </a>{" "}
                  Aevum Testnet · Chain {chain.id}
                </>
              ) : (
                <>Local demo chain · Chain {chain.id}. Deploys to QDay Aevum Testnet · Chain 44005.</>
              )}
            </p>
          </div>

          <div className="grid gap-2.5">
            <Row label="Network">
              {chain.name} · {chain.id} (0x{chain.id.toString(16).toUpperCase()})
            </Row>
            <Row label="Escrow">
              {chain.escrow ? (
                <>
                  <span className="font-mono">{shortHex(chain.escrow)}</span>
                  <CopyButton value={chain.escrow} />
                  {contract ? (
                    <a href={contract} target="_blank" rel="noreferrer" className={ext}>
                      View contract <ArrowUpRight size={13} aria-hidden />
                    </a>
                  ) : (
                    <span className="text-faint">local chain</span>
                  )}
                </>
              ) : (
                <span className="text-amber">Deployment pending</span>
              )}
            </Row>
            <Row label="Payout token">
              {chain.token.symbol} · <span className="font-mono">{shortHex(chain.token.address)}</span>
            </Row>
            <Row label="Gas">{chain.native.symbol}</Row>
            <div className="mt-3 border-t border-dashed border-line-strong pt-4">
              <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
                {chain.faucet && (
                  <a href={chain.faucet} target="_blank" rel="noreferrer" className={ext}>
                    Get test tokens <ArrowUpRight size={13} aria-hidden />
                  </a>
                )}
                {repoUrl ? (
                  <a href={repoUrl} target="_blank" rel="noreferrer" className={ext}>
                    Source code <ArrowUpRight size={13} aria-hidden />
                  </a>
                ) : (
                  <span className="text-[0.8125rem] text-faint">Source code (publishing soon)</span>
                )}
                <a href="https://qday.io/" target="_blank" rel="noreferrer" className={ext}>
                  QDay <ArrowUpRight size={13} aria-hidden />
                </a>
                <Link href="/app" className={ext}>
                  Open app
                </Link>
                <Link href="/#faq" className={ext}>
                  FAQ
                </Link>
              </nav>
            </div>
          </div>
        </div>
        <p className="mt-8 text-xs text-faint">Testnet software. Test tokens only, no real funds. The contract cannot read GitHub; the maintainer approves each payout from their wallet.</p>
      </div>
    </footer>
  );
}
