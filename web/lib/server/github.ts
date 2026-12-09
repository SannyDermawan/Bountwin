import "server-only";
import { one, run } from "./db";
import { fetchRetry } from "../net";

// GitHub is the source of truth for work evidence. Two backends share one interface:
// - "live": GitHub REST (OAuth app configured)
// - "fixture": a local, deterministic GitHub used for the localhost demo and tests.

export type GhUser = { id: number; login: string; avatar_url: string };
export type GhRepo = {
  id: number;
  full_name: string;
  default_branch: string;
  private: boolean;
  html_url: string;
  permissions?: { admin?: boolean; maintain?: boolean; push?: boolean };
};
export type GhIssue = { number: number; title: string; body?: string | null; html_url: string; state: string; pull_request?: unknown };
export type GhPull = {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  state: "open" | "closed";
  user: GhUser;
  base: { ref: string; sha?: string; repo: { id: number; full_name: string } };
  head: { sha: string };
  merged_at: string | null;
  merge_commit_sha: string | null;
};
export type GhReview = {
  id: number;
  user: GhUser;
  state: "APPROVED" | "CHANGES_REQUESTED" | "COMMENTED" | "DISMISSED" | "PENDING";
  commit_id: string;
  body: string;
  html_url: string;
  submitted_at: string;
};

export class GitHubError extends Error {
  constructor(message: string, public status: number, public rateLimitedUntil: number | null = null) {
    super(message);
  }
}

/** Org of the built-in GitHub. In live mode its bounties are rehearsal records: on-chain payouts are real, the repo is not. */
export const FIXTURE_ORG = "bountwin-labs";
export const isRehearsal = (repo: string) => githubMode() === "live" && repo.toLowerCase().startsWith(`${FIXTURE_ORG}/`);

export const githubMode = (): "live" | "fixture" =>
  process.env.GITHUB_MODE === "live" || (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_MODE !== "fixture")
    ? "live"
    : "fixture";

// ---------------- live ----------------
async function gh<T>(path: string, token?: string | null): Promise<T> {
  const auth = token ?? process.env.GITHUB_TOKEN;
  const res = await fetchRetry(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "bountwin",
      ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
    },
    cache: "no-store",
  });
  if ((res.status === 403 || res.status === 429) && res.headers.get("x-ratelimit-remaining") === "0") {
    const reset = Number(res.headers.get("x-ratelimit-reset") ?? 0);
    throw new GitHubError("GitHub rate limit reached", res.status, reset || null);
  }
  if (res.status === 404) throw new GitHubError(`Not found on GitHub: ${path}`, 404);
  if (!res.ok) throw new GitHubError(`GitHub responded ${res.status}`, res.status);
  return res.json() as Promise<T>;
}

// ---------------- fixture ----------------
export type FixtureState = {
  users: GhUser[];
  repos: (GhRepo & { admins: number[] })[];
  issues: (GhIssue & { repo_id: number })[];
  pulls: (GhPull & { repo_id: number })[];
  reviews: (GhReview & { repo_id: number; pull: number })[];
  seq: number;
};

export const FIXTURE_USERS = {
  maintainer: { id: 9001, login: "maya-maintainer", avatar_url: "/avatars/maya.svg" },
  developer: { id: 9002, login: "andi-dev", avatar_url: "/avatars/andi.svg" },
  reviewer: { id: 9003, login: "budi-review", avatar_url: "/avatars/budi.svg" },
  // An AI reviewer agent with its own GitHub identity and wallet (see /agent).
  agent: { id: 9004, login: "repro-agent", avatar_url: "/avatars/agent.svg" },
} as const;

/** Logins that belong to automated agents, shown with an "AI agent" label. Extend with AGENT_LOGINS=a,b. */
export const agentLogins = () =>
  new Set([FIXTURE_USERS.agent.login, ...(process.env.AGENT_LOGINS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean)]);

function seedFixture(): FixtureState {
  const { maintainer, developer, reviewer, agent } = FIXTURE_USERS;
  const repo = (id: number, name: string): FixtureState["repos"][number] => ({
    id,
    full_name: `bountwin-labs/${name}`,
    default_branch: "main",
    private: false,
    html_url: `https://github.com/bountwin-labs/${name}`,
    admins: [maintainer.id],
  });
  const issue = (repo_id: number, repoName: string, number: number, title: string) => ({
    repo_id,
    number,
    title,
    state: "open",
    html_url: `https://github.com/bountwin-labs/${repoName}/issues/${number}`,
  });
  return {
    users: [maintainer, developer, reviewer, agent],
    repos: [repo(7001, "ledger-kit"), repo(7002, "invoice-cli")],
    issues: [
      issue(7001, "ledger-kit", 42, "Invoice totals drift by one cent with zero-decimal currencies"),
      issue(7001, "ledger-kit", 43, "CSV export drops the memo column"),
      issue(7002, "invoice-cli", 12, "`--due` flag ignores the UTC offset"),
    ],
    pulls: [],
    reviews: [],
    seq: 100,
  };
}

export async function fixture(): Promise<FixtureState> {
  const row = await one<{ value: string }>("SELECT value FROM kv WHERE key = 'github_fixture'");
  if (row) {
    const s = JSON.parse(row.value) as FixtureState;
    // Older local databases predate the agent persona.
    if (!s.users.some((u) => u.id === FIXTURE_USERS.agent.id)) s.users.push(FIXTURE_USERS.agent);
    return s;
  }
  const s = seedFixture();
  await saveFixture(s);
  return s;
}
export async function saveFixture(s: FixtureState) {
  await run("INSERT INTO kv (key, value) VALUES ('github_fixture', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(s));
}
export const fakeSha = (n: number) => (n.toString(16).padStart(8, "0") + "c0ffee5eed".repeat(4)).slice(0, 40);

function fx<T>(v: T | undefined, what: string): T {
  if (v === undefined) throw new GitHubError(`Not found on GitHub: ${what}`, 404);
  return structuredClone(v);
}

// ---------------- public API ----------------
export async function getUserByLogin(login: string, token?: string | null): Promise<GhUser> {
  if (githubMode() === "fixture") return fx((await fixture()).users.find((u) => u.login.toLowerCase() === login.toLowerCase()), login);
  return gh<GhUser>(`/users/${encodeURIComponent(login)}`, token);
}

export async function getRepo(fullName: string, token?: string | null, viewerId?: number): Promise<GhRepo> {
  if (githubMode() === "fixture") {
    const r = fx((await fixture()).repos.find((x) => x.full_name.toLowerCase() === fullName.toLowerCase()), fullName);
    const admin = viewerId !== undefined && r.admins.includes(viewerId);
    return { ...r, permissions: { admin, maintain: admin, push: admin } };
  }
  return gh<GhRepo>(`/repos/${fullName}`, token);
}

export async function listManagedRepos(token: string | null, viewerId: number): Promise<GhRepo[]> {
  if (githubMode() === "fixture")
    return (await fixture()).repos.filter((r) => r.admins.includes(viewerId)).map((r) => ({ ...r, permissions: { admin: true, maintain: true, push: true } }));
  const repos = await gh<GhRepo[]>(`/user/repos?per_page=100&sort=updated&affiliation=owner,organization_member,collaborator`, token);
  return repos.filter((r) => !r.private && (r.permissions?.admin || r.permissions?.maintain));
}

export async function getIssue(fullName: string, number: number, token?: string | null): Promise<GhIssue> {
  if (githubMode() === "fixture") {
    const repo = (await fixture()).repos.find((r) => r.full_name === fullName);
    return fx((await fixture()).issues.find((i) => i.repo_id === repo?.id && i.number === number), `${fullName}#${number}`);
  }
  const issue = await gh<GhIssue>(`/repos/${fullName}/issues/${number}`, token);
  if (issue.pull_request) throw new GitHubError(`#${number} is a pull request, not an issue`, 422);
  return issue;
}

export async function getPull(fullName: string, number: number, token?: string | null): Promise<GhPull> {
  if (githubMode() === "fixture") {
    const repo = (await fixture()).repos.find((r) => r.full_name === fullName);
    return fx((await fixture()).pulls.find((p) => p.repo_id === repo?.id && p.number === number), `${fullName}#${number}`);
  }
  return gh<GhPull>(`/repos/${fullName}/pulls/${number}`, token);
}

export async function listReviews(fullName: string, number: number, token?: string | null): Promise<GhReview[]> {
  if (githubMode() === "fixture") {
    const repo = (await fixture()).repos.find((r) => r.full_name === fullName);
    return (await fixture()).reviews.filter((r) => r.repo_id === repo?.id && r.pull === number).map((r) => structuredClone(r));
  }
  return gh<GhReview[]>(`/repos/${fullName}/pulls/${number}/reviews?per_page=100`, token);
}

/** Files a PR changes, relative to its base. */
export async function listPullFiles(fullName: string, number: number, token?: string | null): Promise<string[]> {
  if (githubMode() === "fixture") {
    const { changedFiles } = await import("./fixture-repo");
    const p = await getPull(fullName, number, token);
    return p.base.sha ? changedFiles(p.base.sha, p.head.sha) : [];
  }
  const files = await gh<{ filename: string }[]>(`/repos/${fullName}/pulls/${number}/files?per_page=100`, token);
  return files.map((f) => f.filename).sort();
}

export type GhCheckRun = { id: number; name: string; head_sha: string; status: string; conclusion: string | null; html_url: string; app: { slug: string } | null; output: { title: string | null; summary: string | null; text: string | null } };

/** Check runs named `name` on a commit (live GitHub only). */
export async function listCheckRuns(fullName: string, sha: string, name: string, token?: string | null): Promise<GhCheckRun[]> {
  const r = await gh<{ check_runs: GhCheckRun[] }>(`/repos/${fullName}/commits/${sha}/check-runs?check_name=${encodeURIComponent(name)}&per_page=20`, token);
  return r.check_runs;
}

/** Does the PR text reference the issue (#42, closes #42, or the full issue URL)? */
export function referencesIssue(pull: Pick<GhPull, "title" | "body">, fullName: string, issueNo: number) {
  const text = `${pull.title}\n${pull.body ?? ""}`;
  const re = new RegExp(`(^|[^\\w/])#${issueNo}\\b|${fullName.replace("/", "\\/")}(#|\\/issues\\/)${issueNo}\\b`, "i");
  return re.test(text);
}
