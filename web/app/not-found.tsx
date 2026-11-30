import Link from "next/link";
import { Logo } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="grid justify-items-center gap-4 text-center">
        <Logo />
        <p className="num text-6xl font-semibold tracking-[-0.04em] text-text">404</p>
        <h1 className="text-lg font-medium">No bounty or page with that ID</h1>
        <p className="max-w-sm text-sm text-muted">The link may be mistyped, or the bounty was created on a different network.</p>
        <Link href="/app" className="btn btn-secondary mt-2">Explore bounties</Link>
      </div>
    </main>
  );
}
