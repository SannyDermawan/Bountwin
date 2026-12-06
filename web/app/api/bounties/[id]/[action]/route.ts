import { body, handle } from "@/lib/server/api";
import { acceptTerms, attachReview, fundNowFromBudget, linkPull, loadBounty, prepareFund, prepareRelease, recordTx } from "@/lib/server/bounties";
import { HttpError, requireUser } from "@/lib/server/session";
import { submitRepro } from "@/lib/server/proofs";
import type { TxKind } from "@/lib/chain";

type Ctx = { params: Promise<{ id: string; action: string }> };

// Protected bounty actions. Every one re-checks session, role, wallet and fresh state on the server.
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const { id, action } = await params;
  const u = await requireUser();
  const b = await body<Record<string, unknown>>(req);
  switch (action) {
    case "accept":
      await acceptTerms(u, id, Number(b.version));
      return { ok: true };
    case "fund":
      return prepareFund(u, id, Number(b.version));
    case "pr":
      await linkPull(u, id, Number(b.number));
      return { ok: true };
    case "review":
      await attachReview(u, id, {
        reviewId: Number(b.reviewId),
        testSteps: String(b.testSteps ?? ""),
        actualResult: String(b.actualResult ?? ""),
        expectedResult: String(b.expectedResult ?? ""),
      });
      return { ok: true };
    case "repro":
      return submitRepro(u, id, Number(b.number));
    case "release":
      if (b.kind !== "review" && b.kind !== "developer") throw new HttpError(400, "Unknown payout");
      return prepareRelease(u, id, b.kind);
    case "tx":
      await recordTx(u, id, b.kind as TxKind, String(b.hash));
      return { ok: true };
    case "sync":
      return loadBounty(id, u);
    case "fundBudget":
      return fundNowFromBudget(u, id);
  }
  throw new HttpError(404, "Unknown action");
});
