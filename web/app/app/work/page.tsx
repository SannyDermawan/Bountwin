import type { Metadata } from "next";
import { BountyList } from "@/components/bounty-list";

export const metadata: Metadata = { title: "My work" };

export default function MyWork() {
  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">My work</h1>
        <p className="mt-1 text-sm text-muted">Bounties assigned to the signed-in account, by what they need from you.</p>
      </div>
      <BountyList mine />
    </>
  );
}
