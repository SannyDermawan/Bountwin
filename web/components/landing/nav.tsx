import Link from "next/link";
import { Logo } from "../ui";

/** Floating glass bar: it sits over scrolling content, so the blur has a job. */
export function SiteNav() {
  return (
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-4 sm:pt-4">
      <nav
        aria-label="Main"
        className="mx-auto flex h-14 max-w-6xl items-center justify-between rounded-2xl border border-[rgb(255_255_255/0.06)] px-3 backdrop-blur-[6px] sm:px-4"
        style={{
          backgroundImage: "linear-gradient(137deg, rgb(27 30 36 / 0.78) 5%, rgb(17 19 23 / 0.92) 76%)",
          boxShadow: "inset 0 1px 1px rgb(255 255 255 / 0.12), 0 12px 32px -16px rgb(0 0 0 / 0.7)",
        }}
      >
        <Link href="/" className="rounded-md px-1 py-1" aria-label="Bountwin home">
          <Logo />
        </Link>
        <div className="flex items-center gap-1">
          <a href="#how-it-works" className="btn btn-ghost btn-sm hidden sm:inline-flex">
            How it works
          </a>
          <a href="#faq" className="btn btn-ghost btn-sm">
            FAQ
          </a>
          <Link href="/app" className="btn btn-primary btn-sm ml-1">
            Open app
          </Link>
        </div>
      </nav>
    </header>
  );
}
