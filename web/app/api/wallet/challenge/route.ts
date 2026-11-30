import { body, handle } from "@/lib/server/api";
import { requireUser } from "@/lib/server/session";
import { createChallenge } from "@/lib/server/wallet";

export const POST = handle(async (req: Request) => {
  const u = await requireUser();
  const { address } = await body<{ address: string }>(req);
  return { message: await createChallenge(u, address) };
});
