import type { Metadata } from "next";
import { BountyList } from "@/components/bounty-list";

export const metadata: Metadata = { title: "Explore bounties" };

export default function Explore() {
  return (
    <>
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">Explore</h1>
        <p className="mt-1 text-sm text-muted">Every bounty, who gets paid for what, and how much is still locked. Read-only for visitors.</p>
      </div>
      <BountyList />
    </>
  );
}
