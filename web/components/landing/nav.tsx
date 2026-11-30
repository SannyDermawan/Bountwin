import Link from "next/link";
import { Logo } from "../ui";

const LINKS = [
  ["#demo", "How it works"],
  ["#checks", "Checks"],
  ["#faq", "FAQ"],
] as const;

/** Floating glass bar (Raycast pattern): it sits over scrolling content, so the blur has a job. */
export function SiteNav() {
  return (
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-4 sm:pt-4">
      <nav
        aria-label="Main"
        className="relative mx-auto flex h-[60px] max-w-[976px] items-center justify-between rounded-2xl border-[0.8px] border-white/[0.06] px-3 backdrop-blur-[5px] sm:px-5"
        style={{
          backgroundImage: "linear-gradient(137deg, rgb(17 18 20 / 0.75) 4.87%, rgb(12 13 15 / 0.9) 75.88%)",
          boxShadow: "inset 0 1px 1px rgb(255 255 255 / 0.15)",
        }}
      >
        <Link href="/" className="rounded-md px-1 py-1" aria-label="Bountwin home">
          <Logo className="text-[0.9375rem]" />
        </Link>
        <div className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-1 md:flex">
          {LINKS.map(([href, label]) => (
            <a key={href} href={href} className="rounded-md px-2 py-3 text-sm font-medium text-[#9c9c9d] transition-colors duration-200 hover:text-white">
              {label}
            </a>
          ))}
        </div>
        <div className="flex items-center gap-1 sm:gap-2">
          <a href="#faq" className="rounded-md px-2 py-3 text-sm font-medium text-[#9c9c9d] transition-colors duration-200 hover:text-white md:hidden">
            FAQ
          </a>
          <Link href="/app" className="hidden rounded-md px-2 py-3 text-sm font-medium text-[#9c9c9d] transition-colors duration-200 hover:text-white sm:inline">
            Explore
          </Link>
          <Link href="/app" className="btn btn-light h-9 px-3">
            Open app
          </Link>
        </div>
      </nav>
    </header>
  );
}
