import { body, handle } from "@/lib/server/api";
import { createDraft, listBounties, type DraftInput } from "@/lib/server/bounties";
import { indexEscrow } from "@/lib/server/indexer";
import { getUser, requireUser } from "@/lib/server/session";

export const GET = handle(async () => {
  await indexEscrow();
  return { bounties: listBounties(await getUser()) };
});

export const POST = handle(async (req: Request) => {
  const u = await requireUser();
  return createDraft(u, await body<DraftInput>(req));
});
