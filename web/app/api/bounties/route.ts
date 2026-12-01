import { body, handle } from "@/lib/server/api";
import { createDraft, listBounties, type DraftInput } from "@/lib/server/bounties";
import { chainNow, indexEscrow } from "@/lib/server/indexer";
import { getUser, requireUser } from "@/lib/server/session";

export const GET = handle(async () => {
  await indexEscrow();
  return { bounties: await listBounties(await getUser(), await chainNow()) };
});

export const POST = handle(async (req: Request) => {
  const u = await requireUser();
  return createDraft(u, await body<DraftInput>(req));
});
