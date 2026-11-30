"use client";
import Link from "next/link";
import { useEffect, useState, type MouseEvent } from "react";
import { ArrowRight, CircleHelp, Receipt, ShieldCheck, Workflow } from "lucide-react";
import { Logo, cx } from "../ui";

const LINKS = [
  { href: "#demo", label: "How it works", icon: Workflow },
  { href: "#checks", label: "Checks", icon: ShieldCheck },
  { href: "#proof", label: "Proof", icon: Receipt },
  { href: "#faq", label: "FAQ", icon: CircleHelp },
] as const;

const NAV_CLEARANCE = 116; // capsule (16 top + 58 tall) plus breathing room

/** Scrolls so the section's content (not its padding) starts just below the capsule. */
export function goTo(e: MouseEvent<HTMLAnchorElement>, href: string) {
  const el = document.querySelector<HTMLElement>(href);
  if (!el) return;
  e.preventDefault();
  const pad = parseFloat(getComputedStyle(el).paddingTop) || 0;
  const top = el.getBoundingClientRect().top + window.scrollY + pad - NAV_CLEARANCE;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
  history.replaceState(null, "", href);
}

/** Transparent over the hero; after scrolling it condenses into a floating glass capsule. */
export function SiteNav() {
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const on = () => {
      setScrolled(window.scrollY > 24);
      // the last section whose top has passed the middle of the viewport
      let cur: string | null = null;
      for (const { href } of LINKS) {
        const el = document.querySelector(href);
        if (el && el.getBoundingClientRect().top < window.innerHeight * 0.45) cur = href;
      }
      setActive(cur);
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <header className="sticky top-0 z-40 h-[80px] px-3 pt-3 sm:h-[84px] sm:px-4 sm:pt-4">
      <nav
        aria-label="Main"
        className={cx(
          "relative mx-auto flex items-center justify-between rounded-full border transition-[max-width,height,background-color,border-color,box-shadow,padding,backdrop-filter] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[max-width]",
          scrolled
            ? "h-[58px] max-w-[1040px] border-white/[0.14] bg-[rgb(14_15_19/0.38)] pl-5 pr-1.5 shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_18px_40px_-18px_rgb(0_0_0/0.7)] backdrop-blur-[14px] backdrop-saturate-150"
            : "h-[68px] max-w-[1200px] border-transparent bg-transparent pl-2 pr-1 backdrop-blur-0",
        )}
      >
        <Link href="/" className="flex h-10 items-center rounded-md" aria-label="Bountwin home">
          <Logo className="text-[1.0625rem]" />
        </Link>
        <div className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-0.5 lg:flex">
          {LINKS.map(({ href, label, icon: Icon }) => (
            <a
              key={href}
              href={href}
              onClick={(e) => goTo(e, href)}
              aria-current={active === href ? "location" : undefined}
              className={cx(
                "group inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[0.9375rem] transition-colors duration-200 hover:bg-white/[0.05] hover:text-white",
                active === href ? "bg-white/[0.07] text-white" : "text-white/75",
              )}
            >
              <Icon size={15} aria-hidden className={cx("transition-colors group-hover:text-mint", active === href ? "text-mint" : "text-white/45")} />
              {label}
            </a>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <a href="#faq" onClick={(e) => goTo(e, "#faq")} className="rounded-full px-3 py-2 text-sm text-white/70 hover:text-white lg:hidden">
            FAQ
          </a>
          <Link
            href="/app"
            className="group inline-flex h-11 items-center gap-3 rounded-full bg-white pl-5 pr-1.5 text-[0.9375rem] font-medium text-[#0b0c0e] shadow-[0_0_0_1px_rgb(255_255_255/0.2),0_8px_24px_-8px_rgb(255_255_255/0.25)] transition-transform duration-200 active:scale-[0.97]"
          >
            Open app
            <span className="grid size-8 place-items-center rounded-full bg-[#0b0c0e] text-white transition-transform duration-300 ease-[var(--ease-out-quint)] group-hover:translate-x-0.5">
              <ArrowRight size={15} aria-hidden />
            </span>
          </Link>
        </div>
      </nav>
    </header>
  );
}

/** In-page link that lands exactly like the navbar links (content just below the capsule). */
export function AnchorLink({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  return (
    <a href={href} onClick={(e) => goTo(e, href)} className={className}>
      {children}
    </a>
  );
}
