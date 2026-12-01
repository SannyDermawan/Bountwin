import { handle, body } from "@/lib/server/api";
import { FIXTURE_USERS, githubMode } from "@/lib/server/github";
import { assertSameOrigin, createSession, HttpError, upsertUser } from "@/lib/server/session";

// Local fixture sign-in: lets one browser act as each of the three roles.
export const POST = handle(async (req: Request) => {
  await assertSameOrigin();
  if (githubMode() !== "fixture") throw new HttpError(404, "Demo sign-in is only available in fixture mode");
  const { as } = await body<{ as: keyof typeof FIXTURE_USERS }>(req);
  const gh = FIXTURE_USERS[as];
  if (!gh) throw new HttpError(400, "Unknown demo persona");
  await createSession(await upsertUser(gh, null));
  return { login: gh.login };
});
