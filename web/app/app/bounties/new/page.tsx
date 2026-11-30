import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CreateBounty } from "@/components/create-bounty";
import { loadBounty } from "@/lib/server/bounties";
import { getUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Create bounty" };

export default async function NewBounty({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { edit } = await searchParams;
  const view = edit ? await loadBounty(edit, await getUser(), { sync: false }) : null;
  if (edit && !view) notFound();
  return (
    <>
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">{view ? `Edit draft · v${view.version}` : "Create bounty"}</h1>
        <p className="mt-1 text-sm text-muted">One issue, three people, two independent payouts. Nothing is charged until you fund.</p>
      </div>
      <CreateBounty edit={view ?? undefined} />
    </>
  );
}
