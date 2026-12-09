import { body, handle } from "@/lib/server/api";
import { githubMode, type GhUser } from "@/lib/server/github";
import { assertSameOrigin, createSession, HttpError, upsertUser } from "@/lib/server/session";
import { fetchRetry } from "@/lib/net";

// Sign-in for automated agents: the agent proves its GitHub identity with its own token (for example a
// fine-grained token of its machine account) instead of the browser OAuth flow. Live GitHub mode only.
export const POST = handle(async (req: Request) => {
  await assertSameOrigin();
  if (githubMode() !== "live") throw new HttpError(404, "Token sign-in is only available with live GitHub");
  const { token } = await body<{ token: string }>(req);
  if (!token || typeof token !== "string") throw new HttpError(400, "Missing GitHub token");
  const res = await fetchRetry("https://api.github.com/user", {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "bountwin" },
    cache: "no-store",
  });
  if (!res.ok) throw new HttpError(401, "GitHub rejected that token");
  const gh = (await res.json()) as GhUser;
  await createSession(await upsertUser(gh, token));
  return { login: gh.login };
});
