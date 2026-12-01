import { body, handle } from "@/lib/server/api";
import { cancelDraft, loadBounty, updateDraft, type DraftInput } from "@/lib/server/bounties";
import { getUser, HttpError, requireUser } from "@/lib/server/session";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const view = await loadBounty((await params).id, await getUser());
  if (!view) throw new HttpError(404, "Bounty not found");
  return view;
});

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const u = await requireUser();
  return updateDraft(u, (await params).id, await body<DraftInput & { version: number }>(req));
});

export const DELETE = handle(async (_req: Request, { params }: Ctx) => {
  const u = await requireUser();
  await cancelDraft(u, (await params).id);
});
