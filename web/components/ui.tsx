"use client";
import { useState, type ReactNode } from "react";
import { Check, Copy, ExternalLink, Lock, CircleDot, Clock3, Undo2, CircleAlert, CircleCheck } from "lucide-react";
import { explorerAddress, explorerTx, shortHex, type ShareStatus } from "@/lib/chain";
import { formatAmount } from "@/lib/money";
import type { Tone } from "@/lib/types";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export { cx };

/** The mark is the product: one bar split 20 / 80, the small share drawn open until it is paid. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2 font-semibold leading-none tracking-[-0.01em]", className)}>
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden>
        <rect x="1.75" y="5.75" width="3.5" height="10.5" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <rect x="8" y="5" width="13" height="12" rx="2" fill="currentColor" />
      </svg>
      Bountwin
    </span>
  );
}

const toneClass: Record<Tone, string> = {
  neutral: "text-muted bg-[rgb(243_245_247/0.06)] ring-[rgb(243_245_247/0.1)]",
  mint: "text-mint bg-[rgb(131_233_188/0.1)] ring-[rgb(131_233_188/0.22)]",
  amber: "text-amber bg-[rgb(242_196_109/0.1)] ring-[rgb(242_196_109/0.22)]",
  red: "text-red bg-[rgb(245_155_143/0.1)] ring-[rgb(245_155_143/0.22)]",
  blue: "text-blue bg-[rgb(147_184_248/0.1)] ring-[rgb(147_184_248/0.22)]",
};
const toneIcon: Record<Tone, ReactNode> = {
  neutral: <CircleDot size={12} aria-hidden />,
  mint: <CircleCheck size={12} aria-hidden />,
  amber: <CircleAlert size={12} aria-hidden />,
  red: <CircleAlert size={12} aria-hidden />,
  blue: <CircleDot size={12} aria-hidden />,
};

/** Status is always color + icon + words, never color alone. */
export function Pill({ tone = "neutral", icon, children, className }: { tone?: Tone; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-xs font-medium ring-1 ring-inset", toneClass[tone], className)}>
      {icon ?? toneIcon[tone]}
      {children}
    </span>
  );
}

export function SharePill({ share, pending }: { share: ShareStatus; pending?: boolean }) {
  if (pending) return <Pill tone="amber" icon={<Clock3 size={12} aria-hidden />}>Pending</Pill>;
  if (share === "paid") return <Pill tone="mint" icon={<Check size={12} aria-hidden className="animate-icon-success" />}>Paid</Pill>;
  if (share === "locked") return <Pill tone="neutral" icon={<Lock size={12} aria-hidden />}>Locked</Pill>;
  if (share === "refunded") return <Pill tone="neutral" icon={<Undo2 size={12} aria-hidden />}>Refunded</Pill>;
  return <Pill tone="neutral">Not funded</Pill>;
}

export function Amount({ units, className, symbol = true }: { units: string | bigint; className?: string; symbol?: boolean }) {
  return (
    <span className={cx("num", className)}>
      {formatAmount(BigInt(units))}
      {symbol && <span className="ml-1 text-[0.8em] font-normal text-faint">tUSD8</span>}
    </span>
  );
}

export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-xs text-muted transition-colors hover:bg-[rgb(243_245_247/0.06)] hover:text-text"
      onClick={async () => {
        await navigator.clipboard?.writeText(value.startsWith("/") ? location.origin + value : value).catch(() => {});
        setDone(true);
        setTimeout(() => setDone(false), 1400);
      }}
      aria-label={label ? (value.startsWith("/") ? label : `${label} ${value}`) : `Copy ${value}`}
    >
      {done ? <Check size={13} className="animate-icon-success text-mint" aria-hidden /> : <Copy size={13} aria-hidden />}
      <span>{done ? "Copied" : label}</span>
    </button>
  );
}

/** Hash or address in mono (it is data), with copy and an explorer link when the chain has one. */
export function Hash({ value, kind = "tx", copy = true, className }: { value: string; kind?: "tx" | "address" | "raw"; copy?: boolean; className?: string }) {
  const href = kind === "tx" ? explorerTx(value) : kind === "address" ? explorerAddress(value) : null;
  return (
    <span className={cx("inline-flex items-center gap-1", className)}>
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[0.8125rem] text-text hover:text-mint">
          {shortHex(value)}
          <ExternalLink size={12} aria-hidden className="text-faint" />
          <span className="sr-only">(opens explorer)</span>
        </a>
      ) : (
        <span className="font-mono text-[0.8125rem] text-text" title={value}>
          {shortHex(value)}
        </span>
      )}
      {copy && <CopyButton value={value} label="" />}
    </span>
  );
}

const avatarHue = (s: string) => [...s].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
/** GitHub photo when there is one (`src`, or `github` to load it by login); the colored initial otherwise or if it fails. */
export function Avatar({ login, size = 28, src, github }: { login: string; size?: number; src?: string | null; github?: boolean }) {
  const [failed, setFailed] = useState(false);
  const url = src || (github ? `https://github.com/${encodeURIComponent(login)}.png?size=${size * 2}` : null);
  if (url && !failed)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- remote GitHub avatar, no optimisation needed
      <img
        src={url}
        alt=""
        aria-hidden
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailed(true)}
        className="shrink-0 rounded-full bg-raised object-cover"
        style={{ width: size, height: size }}
      />
    );
  return (
    <span
      aria-hidden
      className="inline-grid shrink-0 place-items-center rounded-full text-[0.7rem] font-semibold text-[#111317]"
      style={{ width: size, height: size, background: `oklch(0.82 0.08 ${avatarHue(login)})` }}
    >
      {login.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function Field({ label, hint, error, children, id }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; id: string }) {
  return (
    <div className="grid content-start gap-1.5">
      <label htmlFor={id} className="text-[0.8125rem] font-medium text-text">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="animate-slide-up-fade text-[0.8125rem] text-red" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[0.8125rem] text-faint">{hint}</p>
      ) : null}
    </div>
  );
}

export function Callout({ tone = "neutral", title, children, action }: { tone?: Tone; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={cx("animate-fade-blur-in flex flex-col gap-3 rounded-xl p-4 ring-1 ring-inset sm:flex-row sm:items-center", toneClass[tone])}>
      <div className="grid flex-1 gap-0.5">
        <p className="text-sm font-medium">{title}</p>
        {children && <div className="text-[0.8125rem] text-muted">{children}</div>}
      </div>
      {action}
    </div>
  );
}

export const utc = (ts: number) => new Date(ts * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
export function ago(ts: number) {
  const s = Math.floor(Date.now() / 1000) - ts;
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
export function until(ts: number) {
  const s = ts - Math.floor(Date.now() / 1000);
  if (s <= 0) return "expired";
  if (s < 3600) return `in ${Math.ceil(s / 60)} min`;
  if (s < 86400 * 2) return `in ${Math.round(s / 3600)} h`;
  return `in ${Math.round(s / 86400)} days`;
}

export function Github({ size = 16, className }: { size?: number; className?: string; "aria-hidden"?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden className={className}>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}
