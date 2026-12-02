import { body, handle } from "@/lib/server/api";
import { getRow } from "@/lib/server/bounties";
import { fakeSha, fixture, FIXTURE_USERS, githubMode, saveFixture } from "@/lib/server/github";
import { assertSameOrigin, HttpError, requireUser } from "@/lib/server/session";
import { commit, filesAt, INVOICE_FIXED, mainSha, mergeInto, regressMain } from "@/lib/server/fixture-repo";

// Simulates what happens on GitHub (outside Bountwin) for the localhost demo.
// Only exists in fixture mode; with a real OAuth app these events come from github.com.
type Action =
  | { action: "openPull"; bountyId: string; wrongBranch?: boolean }
  | { action: "pushCommit"; bountyId: string }
  | { action: "review"; bountyId: string; outcome: "APPROVED" | "CHANGES_REQUESTED" }
  | { action: "dismissReview"; bountyId: string }
  | { action: "merge"; bountyId: string }
  | { action: "state" }
  | { action: "files"; bountyId: string }
  | { action: "openRepro"; bountyId: string; content: string; alsoChange?: Record<string, string> }
  | { action: "updateRepro"; bountyId: string; number: number; content: string }
  | { action: "newIssue"; title?: string; body?: string };

export const POST = handle(async (req: Request) => {
  await assertSameOrigin();
  if (githubMode() !== "fixture") throw new HttpError(404, "Not available");
  const a = await body<Action>(req);
  const s = await fixture();
  if (a.action === "state") return s;
  if (a.action === "newIssue") {
    // Fresh open issue on ledger-kit so demos and E2E runs never collide with an existing bounty.
    const number = 100 + ++s.seq;
    s.issues.push({
      repo_id: 7001, number, title: a.title ?? `Demo issue ${number}`, body: String(a.body ?? "").slice(0, 20_000), state: "open",
      html_url: `https://github.com/bountwin-labs/ledger-kit/issues/${number}`,
    });
    // Each demo issue starts from buggy code, even if an earlier demo merged the fix.
    await regressMain();
    await saveFixture(s);
    return { number };
  }

  const b = await getRow(a.bountyId);
  if (!b) throw new HttpError(404, "Bounty not found");
  const repo = s.repos.find((r) => r.id === b.repo_id)!;
  const pulls = s.pulls.filter((p) => p.repo_id === b.repo_id);
  const pull = pulls.at(-1);
  const sha = () => fakeSha(++s.seq);
  // PR numbers only go up, like on GitHub, so a number always identifies one pull request.
  const nextPrNumber = () => Math.max(56, ...s.pulls.filter((p) => p.repo_id === repo.id).map((p) => p.number)) + 1;
  const proofMode = b.payout_mode === "proof" && !!b.test_path;
  const ts = () => new Date().toISOString();

  switch (a.action) {
    case "files":
      // What an agent can read from the repository: the default branch at its current commit.
      {
      const main = await mainSha();
      const issue = s.issues.find((i) => i.repo_id === b.repo_id && i.number === b.issue_no);
      return { commit: main, files: await filesAt(main), issue: { title: issue?.title ?? b.issue_title, body: issue?.body ?? "" } };
    }
    case "openRepro":
    case "updateRepro": {
      // Pushed by the reviewer's own GitHub identity (a person or an agent account), never by Bountwin.
      const me = await requireUser();
      if (me.github_id !== b.reviewer_github_id) throw new HttpError(403, "Only the named reviewer can push a reproduction");
      if (!proofMode) throw new HttpError(409, "This bounty does not pay on CI proof");
      const content = String(a.content ?? "");
      if (!content.trim() || content.length > 20_000) throw new HttpError(400, "The test file is empty or too large");
      // alsoChange simulates a reproduction PR that touches more than the agreed test (for example after a
      // prompt injection); the server must refuse it.
      const extra = a.action === "openRepro" && a.alsoChange ? Object.fromEntries(Object.entries(a.alsoChange).map(([k, v]) => [String(k), String(v)])) : {};
      const head = await commit(await mainSha(), { ...extra, [b.test_path!]: content });
      if (a.action === "updateRepro") {
        const pr = s.pulls.find((p) => p.repo_id === repo.id && p.number === a.number);
        if (!pr || pr.user.id !== me.github_id) throw new HttpError(404, "Reproduction PR not found");
        Object.assign(pr, { head: { sha: head }, base: { ...pr.base, sha: await mainSha() } });
        await saveFixture(s);
        return { number: pr.number, sha: head };
      }
      const number = nextPrNumber();
      const author = s.users.find((u) => u.id === me.github_id)!;
      s.pulls.push({
        repo_id: repo.id,
        number,
        title: `Reproduce #${b.issue_no}: ${b.test_name}`,
        body: `Reproduces #${b.issue_no}. Adds ${b.test_path}, which fails on ${b.base_branch} with the agreed failure.`,
        html_url: `${repo.html_url}/pull/${number}`,
        state: "open",
        user: author,
        base: { ref: b.base_branch, sha: await mainSha(), repo: { id: repo.id, full_name: repo.full_name } },
        head: { sha: head },
        merged_at: null,
        merge_commit_sha: null,
      });
      await saveFixture(s);
      return { number, sha: head };
    }
    case "openPull": {
      const number = nextPrNumber();
      const dev = s.users.find((u) => u.id === b.developer_github_id) ?? FIXTURE_USERS.developer;
      // The fix keeps the reviewer's test file byte for byte; CI must run that exact test on the merge commit.
      const fixCommit = async () => {
        const reproPr = s.pulls.filter((p) => p.repo_id === repo.id && p.user.id === b.reviewer_github_id).at(-1);
        const test = reproPr ? (await filesAt(reproPr.head.sha))?.[b.test_path!] : undefined;
        return commit(await mainSha(), { "src/invoice.js": INVOICE_FIXED, ...(test ? { [b.test_path!]: test } : {}) });
      };
      s.pulls.push({
        repo_id: repo.id,
        number,
        title: `Fix: ${b.issue_title}`,
        body: `Fixes #${b.issue_no}\n\nRounds once at the end instead of per line item.`,
        html_url: `${repo.html_url}/pull/${number}`,
        state: "open",
        user: dev,
        base: { ref: a.wrongBranch ? "develop" : b.base_branch, sha: await mainSha(), repo: { id: repo.id, full_name: repo.full_name } },
        head: { sha: proofMode ? await fixCommit() : sha() },
        merged_at: null,
        merge_commit_sha: null,
      });
      await saveFixture(s);
      return { number };
    }
    case "pushCommit": {
      const devPull = pulls.filter((p) => p.user.id === b.developer_github_id).at(-1) ?? pull;
      if (!devPull) throw new HttpError(409, "Open a PR first");
      devPull.head.sha = (await filesAt(devPull.head.sha)) ? await commit(devPull.head.sha, {}) : sha();
      break;
    }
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
      await saveFixture(s);
      return { reviewId: id };
    }
    case "dismissReview": {
      const r = s.reviews.filter((x) => x.repo_id === repo.id).at(-1);
      if (!r) throw new HttpError(409, "No review to dismiss");
      r.state = "DISMISSED";
      break;
    }
    case "merge": {
      const devPull = pulls.filter((p) => p.user.id === b.developer_github_id).at(-1) ?? pull;
      if (!devPull) throw new HttpError(409, "Open a PR first");
      const merged = (await filesAt(devPull.head.sha)) ? await mergeInto(devPull.head.sha) : sha();
      Object.assign(devPull, { state: "closed", merged_at: ts(), merge_commit_sha: merged });
      break;
    }
  }
  await saveFixture(s);
  return { ok: true };
});
