import { body, handle } from "@/lib/server/api";
import { getRow } from "@/lib/server/bounties";
import { fakeSha, fixture, FIXTURE_USERS, githubMode, saveFixture } from "@/lib/server/github";
import { assertSameOrigin, HttpError } from "@/lib/server/session";

// Simulates what happens on GitHub (outside Bountwin) for the localhost demo.
// Only exists in fixture mode; with a real OAuth app these events come from github.com.
type Action =
  | { action: "openPull"; bountyId: string; wrongBranch?: boolean }
  | { action: "pushCommit"; bountyId: string }
  | { action: "review"; bountyId: string; outcome: "APPROVED" | "CHANGES_REQUESTED" }
  | { action: "dismissReview"; bountyId: string }
  | { action: "merge"; bountyId: string }
  | { action: "state" }
  | { action: "newIssue"; title?: string };

export const POST = handle(async (req: Request) => {
  await assertSameOrigin();
  if (githubMode() !== "fixture") throw new HttpError(404, "Not available");
  const a = await body<Action>(req);
  const s = fixture();
  if (a.action === "state") return s;
  if (a.action === "newIssue") {
    // Fresh open issue on ledger-kit so demos and E2E runs never collide with an existing bounty.
    const number = 100 + ++s.seq;
    s.issues.push({ repo_id: 7001, number, title: a.title ?? `Demo issue ${number}`, state: "open", html_url: `https://github.com/bountwin-labs/ledger-kit/issues/${number}` });
    saveFixture(s);
    return { number };
  }

  const b = getRow(a.bountyId);
  if (!b) throw new HttpError(404, "Bounty not found");
  const repo = s.repos.find((r) => r.id === b.repo_id)!;
  const pulls = s.pulls.filter((p) => p.repo_id === b.repo_id);
  const pull = pulls.at(-1);
  const sha = () => fakeSha(++s.seq);
  const ts = () => new Date().toISOString();

  switch (a.action) {
    case "openPull": {
      const number = 50 + s.seq++ % 40 + pulls.length;
      const dev = s.users.find((u) => u.id === b.developer_github_id) ?? FIXTURE_USERS.developer;
      s.pulls.push({
        repo_id: repo.id,
        number,
        title: `Fix: ${b.issue_title}`,
        body: `Fixes #${b.issue_no}\n\nRounds once at the end instead of per line item.`,
        html_url: `${repo.html_url}/pull/${number}`,
        state: "open",
        user: dev,
        base: { ref: a.wrongBranch ? "develop" : b.base_branch, repo: { id: repo.id, full_name: repo.full_name } },
        head: { sha: sha() },
        merged_at: null,
        merge_commit_sha: null,
      });
      saveFixture(s);
      return { number };
    }
    case "pushCommit":
      if (!pull) throw new HttpError(409, "Open a PR first");
      pull.head.sha = sha();
      break;
    case "review": {
      if (!pull) throw new HttpError(409, "Open a PR first");
      const rev = s.users.find((u) => u.id === b.reviewer_github_id) ?? FIXTURE_USERS.reviewer;
      const id = 3_000_000 + ++s.seq;
      s.reviews.push({
        repo_id: repo.id,
        pull: pull.number,
        id,
        user: rev,
        state: a.outcome,
        commit_id: pull.head.sha,
        body: a.outcome === "APPROVED" ? "Totals match the ledger for JPY and KRW. LGTM." : "Rounding is fixed, but the CSV export still shows the old total.",
        html_url: `${pull.html_url}#pullrequestreview-${id}`,
        submitted_at: ts(),
      });
      saveFixture(s);
      return { reviewId: id };
    }
    case "dismissReview": {
      const r = s.reviews.filter((x) => x.repo_id === repo.id).at(-1);
      if (!r) throw new HttpError(409, "No review to dismiss");
      r.state = "DISMISSED";
      break;
    }
    case "merge":
      if (!pull) throw new HttpError(409, "Open a PR first");
      Object.assign(pull, { state: "closed", merged_at: ts(), merge_commit_sha: sha() });
      break;
  }
  saveFixture(s);
  return { ok: true };
});
