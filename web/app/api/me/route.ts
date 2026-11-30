import { handle } from "@/lib/server/api";
import { githubMode } from "@/lib/server/github";
import { getUser } from "@/lib/server/session";

export const GET = handle(async () => {
  const u = await getUser();
  return {
    mode: githubMode(),
    user: u && { githubId: u.github_id, login: u.login, avatarUrl: u.avatar_url, wallet: u.wallet },
  };
});
