import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BountyDetail } from "@/components/bounty-detail";
import { loadBounty } from "@/lib/server/bounties";
import { getUser } from "@/lib/server/session";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const v = await loadBounty((await params).id, null, { sync: false });
  return { title: v ? `${v.title} · ${v.repo.fullName}#${v.issue.number}` : "Bounty not found" };
}

export default async function BountyPage({ params }: Props) {
  const v = await loadBounty((await params).id, await getUser());
  if (!v) notFound();
  return <BountyDetail initial={v} />;
}
