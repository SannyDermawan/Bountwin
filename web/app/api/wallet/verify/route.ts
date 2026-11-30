import { body, handle } from "@/lib/server/api";
import { requireUser } from "@/lib/server/session";
import { verifyChallenge } from "@/lib/server/wallet";

export const POST = handle(async (req: Request) => {
  const u = await requireUser();
  const { message, signature } = await body<{ message: string; signature: `0x${string}` }>(req);
  return verifyChallenge(u, message, signature);
});
