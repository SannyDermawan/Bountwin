import { handle } from "@/lib/server/api";
import { assertSameOrigin, destroySession } from "@/lib/server/session";

export const POST = handle(async () => {
  await assertSameOrigin();
  await destroySession();
});
