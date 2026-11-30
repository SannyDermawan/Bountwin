import { handle } from "@/lib/server/api";
import { getIssue, getRepo, listManagedRepos } from "@/lib/server/github";
import { getUser, HttpError } from "@/lib/server/session";

// GET /api/github?repos=1               -> public repos the viewer manages
// GET /api/github?repo=owner/name&issue=42 -> issue title + default branch for the draft form
export const GET = handle(async (req: Request) => {
  const u = await getUser();
  if (!u) throw new HttpError(401, "Sign in with GitHub first");
  const q = new URL(req.url).searchParams;
  if (q.get("repos")) return { repos: (await listManagedRepos(u.access_token, u.github_id)).map((r) => ({ id: r.id, fullName: r.full_name, defaultBranch: r.default_branch })) };
  const repo = await getRepo(q.get("repo") ?? "", u.access_token, u.github_id);
  const issueNo = Number(q.get("issue"));
  const issue = issueNo ? await getIssue(repo.full_name, issueNo, u.access_token) : null;
  return { repo: { id: repo.id, fullName: repo.full_name, defaultBranch: repo.default_branch }, issue: issue && { number: issue.number, title: issue.title, state: issue.state } };
});
