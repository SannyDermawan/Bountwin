import "server-only";
import { getAddress, isAddress, type Hex } from "viem";
import { chain, type ShareStatus, type TxKind } from "../chain";
import { formatAmount, parseAmount, parsePercent, splitAmount } from "../money";
import { fundingIdFor, hashJson, termsHash, type TermsInput } from "../terms";
import type { ActivityView, BountySummary, BountyView, FundArgs, Phase, Role, ShareView } from "../types";
import { all, logActivity, now, one, run, tx } from "./db";
import { GitHubError, getIssue, getPull, getRepo, getUserByLogin, listReviews, referencesIssue, type GhPull } from "./github";
import { chainNow, eventsFor, indexEscrow, readOnchain, reconcileTxs, type ChainEventRow, type OnchainBounty } from "./indexer";
import { HttpError, randomId, requireWallet, type SessionUser } from "./session";
import { attestorAddress } from "./attestor";
import { agentLogins, isRehearsal } from "./github";
import { checkFix, proofsOf, retryRepro } from "./proofs";
import { fundFromBudget, keeperAddress } from "./budget";
import { agentIdentity, agentOwner, agentReputation, ratedForBounty } from "./agents";
import { indexExtras } from "./contract-index";
import { erc8004, FEEDBACK_TAG } from "../erc8004";

const ZERO = "0x0000000000000000000000000000000000000000";

export type BountyRow = {
  id: string;
  funding_id: string;
  chain_id: number;
  repo_id: number;
  repo_full_name: string;
  issue_no: number;
  issue_title: string;
  title: string;
  acceptance_criteria: string;
  base_branch: string;
  maintainer_github_id: number;
  maintainer_login: string;
  developer_github_id: number;
  developer_login: string;
  developer_address: string;
  reviewer_github_id: number;
  reviewer_login: string;
  reviewer_address: string;
  total_units: string;
  reviewer_bps: number;
  expires_at: number;
  version: number;
  terms_hash: string;
  status: "draft" | "cancelled" | "funded";
  funder_address: string | null;
  last_github_sync_at: number | null;
  last_github_error: string | null;
  created_at: number;
  payout_mode: "manual" | "proof";
  test_path: string | null;
  test_name: string | null;
  expected_failure: string | null;
  attestor_address: string | null;
  funding_source: "wallet" | "budget";
  funded_via: "wallet" | "budget" | null;
  budget_error: string | null;
  reviewer_agent_id: string | null;
  min_reviewer_feedback: number;
};

type PrRow = { number: number; author_id: number; head_sha: string; base_ref: string; state: string; merged_at: string | null; merge_commit_sha: string | null; html_url: string; title: string; repo_id: number };
type ReviewRow = {
  github_review_id: number; reviewer_id: number; commit_sha: string; outcome: "APPROVED" | "CHANGES_REQUESTED"; github_state: string;
  summary: string; test_steps: string; actual_result: string; expected_result: string; evidence_hash: string; html_url: string; submitted_at: string;
};

export const getRow = (id: string) => one<BountyRow>("SELECT * FROM bounties WHERE id = ? AND chain_id = ?", id, chain.id);
const mustRow = async (id: string) => {
  const r = await getRow(id);
  if (!r) throw new HttpError(404, "Bounty not found");
  return r;
};

export function rolesOf(b: BountyRow, u: SessionUser | null): Role[] {
  if (!u) return [];
  const r: Role[] = [];
  if (u.github_id === b.maintainer_github_id) r.push("maintainer");
  if (u.github_id === b.developer_github_id) r.push("developer");
  if (u.github_id === b.reviewer_github_id) r.push("reviewer");
  return r;
}

// ------------------------------------------------------------------ drafts
export type DraftInput = {
  repo: string;
  issueNo: number;
  title: string;
  acceptanceCriteria: string;
  baseBranch: string;
  developerLogin: string;
  developerAddress: string;
  reviewerLogin: string;
  reviewerAddress: string;
  total: string;
  reviewerPercent: string;
  expiresAt: number; // unix seconds, UTC
  /** "proof": pay on CI proof (reproduction, then the same test passing after merge). Default "manual". */
  payoutMode?: "manual" | "proof";
  testPath?: string;
  testName?: string;
  expectedFailure?: string;
  /** Optional custom attestor; defaults to this server's attestor. */
  attestor?: string;
  /** "budget": the Bountwin keeper funds it from the maintainer's BountwinBudget once both contributors accept. */
  fundingSource?: "wallet" | "budget";
  /** Optional ERC-8004 agent id the reviewer must own, and the minimum number of Bountwin ratings it needs. */
  reviewerAgentId?: string | number | null;
  minReviewerFeedback?: number;
};

async function validateDraft(u: SessionUser, d: DraftInput) {
  requireWallet(u);
  const need = (v: unknown, field: string, msg: string) => {
    if (typeof v !== "string" || !v.trim()) throw new HttpError(400, msg, field);
  };
  need(d.repo, "repo", "Choose a repository");
  need(d.title, "title", "Give the bounty a title");
  need(d.acceptanceCriteria, "acceptanceCriteria", "Write the acceptance criteria the developer must meet");
  need(d.baseBranch, "baseBranch", "Name the base branch the PR must target");
  if (!Number.isInteger(d.issueNo) || d.issueNo <= 0) throw new HttpError(400, "Enter the issue number", "issueNo");

  const repo = await getRepo(d.repo.trim(), u.access_token, u.github_id);
  if (repo.private) throw new HttpError(400, "Bountwin works with public repositories only", "repo");
  if (!repo.permissions?.admin && !repo.permissions?.maintain)
    throw new HttpError(403, `You need admin or maintain access to ${repo.full_name}`, "repo");
  const issue = await getIssue(repo.full_name, d.issueNo, u.access_token);
  if (issue.state !== "open") throw new HttpError(400, `Issue #${d.issueNo} is closed`, "issueNo");

  const [dev, rev] = await Promise.all([
    getUserByLogin(d.developerLogin.trim().replace(/^@/, ""), u.access_token).catch(() => {
      throw new HttpError(400, `GitHub user "${d.developerLogin}" not found`, "developerLogin");
    }),
    getUserByLogin(d.reviewerLogin.trim().replace(/^@/, ""), u.access_token).catch(() => {
      throw new HttpError(400, `GitHub user "${d.reviewerLogin}" not found`, "reviewerLogin");
    }),
  ]);
  if (dev.id === u.github_id) throw new HttpError(400, "The developer must be someone other than you", "developerLogin");
  if (rev.id === u.github_id) throw new HttpError(400, "The reviewer must be someone other than you", "reviewerLogin");
  if (dev.id === rev.id) throw new HttpError(400, "Developer and reviewer must be different people", "reviewerLogin");

  const addr = (v: string, field: string) => {
    if (!isAddress(v?.trim() ?? "", { strict: false }) || v.trim().toLowerCase() === ZERO)
      throw new HttpError(400, "Enter a valid wallet address (0x…)", field);
    return getAddress(v.trim());
  };
  const developerAddress = addr(d.developerAddress, "developerAddress");
  const reviewerAddress = addr(d.reviewerAddress, "reviewerAddress");
  if (developerAddress === reviewerAddress) throw new HttpError(400, "Developer and reviewer need different wallets", "reviewerAddress");
  if ([developerAddress, reviewerAddress].some((a) => a.toLowerCase() === u.wallet!.toLowerCase()))
    throw new HttpError(400, "Your own wallet funds the bounty; it cannot also receive a share", "developerAddress");

  let total: bigint;
  let bps: number;
  try {
    total = parseAmount(String(d.total));
  } catch (e) {
    throw new HttpError(400, (e as Error).message, "total");
  }
  try {
    bps = parsePercent(String(d.reviewerPercent));
    splitAmount(total, bps);
  } catch (e) {
    throw new HttpError(400, (e as Error).message, "reviewerPercent");
  }
  if (!Number.isInteger(d.expiresAt) || d.expiresAt <= now() + 600)
    throw new HttpError(400, "Pick an expiry at least 10 minutes in the future (UTC)", "expiresAt");

  let proof: { testPath: string; testName: string; expectedFailure: string; attestor: string } | null = null;
  if (d.payoutMode === "proof") {
    const testPath = String(d.testPath ?? "").trim().replace(/^\.?\//, "");
    if (!testPath || testPath.includes("..") || testPath.startsWith("/") || !/\.(test|spec)\.[cm]?[jt]s$/.test(testPath))
      throw new HttpError(400, "Name the test file, for example tests/invoice-jpy.test.js", "testPath");
    const testName = String(d.testName ?? "").trim();
    if (!testName || testName.length > 200) throw new HttpError(400, "Name the test that must fail before the fix and pass after it", "testName");
    const expectedFailure = String(d.expectedFailure ?? "").trim();
    if (!expectedFailure || expectedFailure.length > 200)
      throw new HttpError(400, "Describe the failure that proves the bug, for example 999 !== 1000", "expectedFailure");
    const att = String(d.attestor ?? "").trim() || attestorAddress();
    if (!att) throw new HttpError(409, "Pay on CI proof needs an attestor. Set ATTESTOR_KEY on the server or enter an attestor address.", "attestor");
    const attestor = addr(att, "attestor");
    if ([developerAddress, reviewerAddress].some((a) => a === attestor))
      throw new HttpError(400, "The attestor cannot be the developer or the reviewer: nobody signs their own payout", "attestor");
    proof = { testPath, testName, expectedFailure, attestor };
  }

  const fundingSource: BountyRow["funding_source"] = d.fundingSource === "budget" ? "budget" : "wallet";
  if (fundingSource === "budget") {
    const keeper = keeperAddress();
    if (!chain.budget || !keeper) throw new HttpError(409, "Funding from a budget is not available on this server", "fundingSource");
    if (!proof) throw new HttpError(400, "Funding from a budget needs Pay on CI proof: a budget session only funds bounties released by Bountwin's attestor", "fundingSource");
    if (proof.attestor.toLowerCase() !== (attestorAddress() ?? "").toLowerCase())
      throw new HttpError(400, "Funding from a budget uses Bountwin's attestor, the one your budget session pins", "fundingSource");
    if ([developerAddress, reviewerAddress].some((a) => a.toLowerCase() === keeper.toLowerCase()))
      throw new HttpError(400, "The keeper cannot be paid by the bounty it funds", "developerAddress");
  }

  let reviewerAgent: { agentId: string; minFeedback: number } | null = null;
  const rawAgent = String(d.reviewerAgentId ?? "").trim().replace(/^#/, "");
  const minFeedback = Number(d.minReviewerFeedback ?? 0);
  if (!Number.isInteger(minFeedback) || minFeedback < 0 || minFeedback > 1000) throw new HttpError(400, "Enter a whole number of ratings from 0 to 1000", "minReviewerFeedback");
  if (rawAgent) {
    if (!/^\d{1,30}$/.test(rawAgent)) throw new HttpError(400, "Enter the agent's ERC-8004 id, a whole number", "reviewerAgentId");
    if (!erc8004.identity) throw new HttpError(409, "There is no ERC-8004 identity registry on this network", "reviewerAgentId");
    const owner = await agentOwner(rawAgent);
    if (!owner) throw new HttpError(400, `ERC-8004 agent #${rawAgent} does not exist`, "reviewerAgentId");
    if (owner.toLowerCase() !== reviewerAddress.toLowerCase())
      throw new HttpError(400, `ERC-8004 agent #${rawAgent} belongs to ${owner.slice(0, 6)}…${owner.slice(-4)}, not the reviewer wallet`, "reviewerAgentId");
    reviewerAgent = { agentId: rawAgent, minFeedback };
  } else if (minFeedback > 0) {
    throw new HttpError(400, "A minimum number of ratings needs an ERC-8004 agent id", "reviewerAgentId");
  }

  return {
    repo,
    issue,
    dev,
    rev,
    developerAddress,
    reviewerAddress,
    total,
    bps,
    title: d.title.trim().slice(0, 140),
    acceptanceCriteria: d.acceptanceCriteria.trim().slice(0, 4000),
    baseBranch: d.baseBranch.trim(),
    proof,
    fundingSource,
    reviewerAgent,
  };
}

type TermsFields = Omit<BountyRow, "terms_hash" | "status" | "funder_address" | "last_github_sync_at" | "last_github_error" | "created_at" | "funded_via" | "budget_error">;

function termsOf(b: TermsFields): TermsInput {
  return {
    chainId: chain.id,
    escrow: chain.escrow ?? ZERO,
    fundingId: b.funding_id,
    repoId: b.repo_id,
    repo: b.repo_full_name,
    issueNo: b.issue_no,
    baseBranch: b.base_branch,
    title: b.title,
    acceptanceCriteria: b.acceptance_criteria,
    maintainerGithubId: b.maintainer_github_id,
    developerGithubId: b.developer_github_id,
    developerAddress: b.developer_address,
    reviewerGithubId: b.reviewer_github_id,
    reviewerAddress: b.reviewer_address,
    totalUnits: b.total_units,
    reviewerBps: b.reviewer_bps,
    expiresAt: b.expires_at,
    version: b.version,
    proof:
      b.payout_mode === "proof"
        ? { testPath: b.test_path!, testName: b.test_name!, expectedFailure: b.expected_failure!, attestor: b.attestor_address! }
        : null,
    reviewerAgent: b.reviewer_agent_id !== null ? { agentId: b.reviewer_agent_id, minFeedback: b.min_reviewer_feedback } : null,
  };
}

export async function createDraft(u: SessionUser, d: DraftInput) {
  const v = await validateDraft(u, d);
  const id = `bw${randomId(6).replace(/[-_]/g, "x").toLowerCase()}`;
  const row = {
    id,
    funding_id: fundingIdFor(chain.id, id),
    chain_id: chain.id,
    repo_id: v.repo.id,
    repo_full_name: v.repo.full_name,
    issue_no: d.issueNo,
    issue_title: v.issue.title,
    title: v.title,
    acceptance_criteria: v.acceptanceCriteria,
    base_branch: v.baseBranch,
    maintainer_github_id: u.github_id,
    maintainer_login: u.login,
    developer_github_id: v.dev.id,
    developer_login: v.dev.login,
    developer_address: v.developerAddress,
    reviewer_github_id: v.rev.id,
    reviewer_login: v.rev.login,
    reviewer_address: v.reviewerAddress,
    total_units: v.total.toString(),
    reviewer_bps: v.bps,
    expires_at: d.expiresAt,
    version: 1,
    payout_mode: (v.proof ? "proof" : "manual") as BountyRow["payout_mode"],
    test_path: v.proof?.testPath ?? null,
    test_name: v.proof?.testName ?? null,
    expected_failure: v.proof?.expectedFailure ?? null,
    attestor_address: v.proof?.attestor ?? null,
    funding_source: v.fundingSource,
    reviewer_agent_id: v.reviewerAgent?.agentId ?? null,
    min_reviewer_feedback: v.reviewerAgent?.minFeedback ?? 0,
  };
  const hash = termsHash(termsOf(row));
  try {
    await run(
      `INSERT INTO bounties (id, funding_id, chain_id, repo_id, repo_full_name, issue_no, issue_title, title, acceptance_criteria, base_branch,
        maintainer_github_id, maintainer_login, developer_github_id, developer_login, developer_address, reviewer_github_id, reviewer_login,
        reviewer_address, total_units, reviewer_bps, expires_at, version, terms_hash, status, funder_address, created_at, updated_at,
        payout_mode, test_path, test_name, expected_failure, attestor_address, funding_source, reviewer_agent_id, min_reviewer_feedback)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'draft',?,?,?,?,?,?,?,?,?,?,?)`,
      ...[row.id, row.funding_id, row.chain_id, row.repo_id, row.repo_full_name, row.issue_no, row.issue_title, row.title, row.acceptance_criteria,
        row.base_branch, row.maintainer_github_id, row.maintainer_login, row.developer_github_id, row.developer_login, row.developer_address,
        row.reviewer_github_id, row.reviewer_login, row.reviewer_address, row.total_units, row.reviewer_bps, row.expires_at, row.version, hash,
        u.wallet, now(), now(), row.payout_mode, row.test_path, row.test_name, row.expected_failure, row.attestor_address,
        row.funding_source, row.reviewer_agent_id, row.min_reviewer_feedback],
    );
  } catch (e) {
    if (String(e).includes("UNIQUE")) throw new HttpError(409, `${v.repo.full_name}#${d.issueNo} already has an open bounty`, "issueNo");
    throw e;
  }
  await logActivity(id, `Draft created (terms v1)`, u.login);
  return { id };
}

const hasPendingFund = async (id: string) =>
  !!(await one("SELECT 1 FROM txs WHERE chain_id = ? AND bounty_id = ? AND kind = 'fund' AND status = 'pending'", chain.id, id));

export async function updateDraft(u: SessionUser, id: string, d: DraftInput & { version: number }) {
  const b = await mustRow(id);
  if (b.maintainer_github_id !== u.github_id) throw new HttpError(403, "Only the maintainer can edit this draft");
  if (b.status !== "draft") throw new HttpError(409, "Terms are locked once the bounty is funded");
  if (await hasPendingFund(id)) throw new HttpError(409, "A funding transaction is pending. Wait for it before editing.");
  if (d.repo !== b.repo_full_name || d.issueNo !== b.issue_no) throw new HttpError(400, "Repository and issue cannot change; cancel and create a new draft", "repo");
  const v = await validateDraft(u, d);
  const next = {
    ...b,
    title: v.title,
    acceptance_criteria: v.acceptanceCriteria,
    base_branch: v.baseBranch,
    developer_github_id: v.dev.id,
    developer_login: v.dev.login,
    developer_address: v.developerAddress,
    reviewer_github_id: v.rev.id,
    reviewer_login: v.rev.login,
    reviewer_address: v.reviewerAddress,
    total_units: v.total.toString(),
    reviewer_bps: v.bps,
    expires_at: d.expiresAt,
    version: b.version + 1,
    payout_mode: (v.proof ? "proof" : "manual") as BountyRow["payout_mode"],
    test_path: v.proof?.testPath ?? null,
    test_name: v.proof?.testName ?? null,
    expected_failure: v.proof?.expectedFailure ?? null,
    attestor_address: v.proof?.attestor ?? null,
    funding_source: v.fundingSource,
    reviewer_agent_id: v.reviewerAgent?.agentId ?? null,
    min_reviewer_feedback: v.reviewerAgent?.minFeedback ?? 0,
  };
  const hash = termsHash(termsOf(next));
  // Optimistic lock: only succeeds if nobody changed the draft since the editor loaded it.
  const res = await run(
    `UPDATE bounties SET title=?, acceptance_criteria=?, base_branch=?, developer_github_id=?, developer_login=?, developer_address=?,
      reviewer_github_id=?, reviewer_login=?, reviewer_address=?, total_units=?, reviewer_bps=?, expires_at=?, version=?, terms_hash=?,
      funder_address=?, updated_at=?, payout_mode=?, test_path=?, test_name=?, expected_failure=?, attestor_address=?,
      funding_source=?, reviewer_agent_id=?, min_reviewer_feedback=?, budget_error=NULL
      WHERE id=? AND version=? AND status='draft'`,
    next.title, next.acceptance_criteria, next.base_branch, next.developer_github_id, next.developer_login, next.developer_address,
    next.reviewer_github_id, next.reviewer_login, next.reviewer_address, next.total_units, next.reviewer_bps, next.expires_at, next.version,
    hash, u.wallet, now(), next.payout_mode, next.test_path, next.test_name, next.expected_failure, next.attestor_address,
    next.funding_source, next.reviewer_agent_id, next.min_reviewer_feedback, id, d.version,
  );
  if (res.changes === 0) throw new HttpError(409, "This draft changed since you opened it. Reload to see the latest terms.");
  await logActivity(id, `Terms updated to v${next.version}; both acceptances reset`, u.login);
  return { id, version: next.version };
}

export async function cancelDraft(u: SessionUser, id: string) {
  const b = await mustRow(id);
  if (b.maintainer_github_id !== u.github_id) throw new HttpError(403, "Only the maintainer can cancel this draft");
  if (b.status !== "draft") throw new HttpError(409, "Only drafts can be cancelled. Funded bounties refund after expiry.");
  if (await hasPendingFund(id)) throw new HttpError(409, "A funding transaction is pending");
  await run("UPDATE bounties SET status='cancelled', updated_at=? WHERE id=? AND status='draft'", now(), id);
  await logActivity(id, "Draft cancelled", u.login);
}

export async function acceptTerms(u: SessionUser, id: string, version: number) {
  const b = await mustRow(id);
  const role = u.github_id === b.developer_github_id ? "developer" : u.github_id === b.reviewer_github_id ? "reviewer" : null;
  if (!role) throw new HttpError(403, "Only the named developer or reviewer can accept these terms");
  if (b.status !== "draft") throw new HttpError(409, "These terms are already locked");
  if (version !== b.version) throw new HttpError(409, `The terms changed to v${b.version}. Read them again before accepting.`);
  const address = role === "developer" ? b.developer_address : b.reviewer_address;
  requireWallet(u, address);
  if (role === "reviewer" && b.reviewer_agent_id !== null) {
    // The terms name an ERC-8004 agent: the reviewer's wallet must own it, with enough Bountwin ratings.
    const owner = await agentOwner(b.reviewer_agent_id);
    if (!owner || owner.toLowerCase() !== address.toLowerCase())
      throw new HttpError(409, `This wallet does not own ERC-8004 agent #${b.reviewer_agent_id}, which the terms name as the reviewer`, "wallet");
    if (b.min_reviewer_feedback > 0) {
      const rep = await agentReputation(b.reviewer_agent_id);
      if (rep.count < b.min_reviewer_feedback)
        throw new HttpError(409, `Agent #${b.reviewer_agent_id} has ${rep.count} Bountwin rating${rep.count === 1 ? "" : "s"}; the terms require at least ${b.min_reviewer_feedback}`);
    }
  }
  await run(
    "INSERT OR IGNORE INTO acceptances (bounty_id, role, version, github_id, address, created_at) VALUES (?,?,?,?,?,?)",
    id, role, version, u.github_id, address, now(),
  );
  await logActivity(id, `${role === "developer" ? "Developer" : "Reviewer"} accepted terms v${version}`, u.login);
  await maybeFundFromBudget(b);
}

/** A bounty that funds from the budget is funded by the keeper as soon as both contributors accept the same terms. */
async function maybeFundFromBudget(b: BountyRow) {
  if (b.funding_source !== "budget" || b.status !== "draft") return null;
  const acc = await accepted(b.id, b.version);
  if (!acc.has("developer") || !acc.has("reviewer")) return null;
  if (b.expires_at <= now() + 300) return { error: "The expiry is too close to fund now. Edit the draft to move it later." };
  if (termsHash(termsOf(b)) !== b.terms_hash) return { error: "Stored terms hash does not match; reload the draft" };
  return fundFromBudget(b);
}

/** Maintainer retry: fund a Ready budget bounty now (for example after topping up the budget or renewing the session). */
export async function fundNowFromBudget(u: SessionUser, id: string) {
  const b = await mustRow(id);
  if (b.maintainer_github_id !== u.github_id) throw new HttpError(403, "Only the maintainer can fund this bounty");
  if (b.funding_source !== "budget") throw new HttpError(409, "This bounty is funded from a wallet, not a budget");
  const r = await maybeFundFromBudget(b);
  if (!r) throw new HttpError(409, "Both contributors must accept the current terms first, or funding is already on its way");
  if ("error" in r) throw new HttpError(409, r.error, "budget");
  return { hash: r.hash };
}

const accepted = async (id: string, version: number) =>
  new Set((await all<{ role: string }>("SELECT role FROM acceptances WHERE bounty_id = ? AND version = ?", id, version)).map((r) => r.role));

export async function prepareFund(u: SessionUser, id: string, version: number): Promise<FundArgs> {
  const b = await mustRow(id);
  if (b.maintainer_github_id !== u.github_id) throw new HttpError(403, "Only the maintainer funds this bounty");
  if (!chain.escrow) throw new HttpError(409, "The escrow contract is not deployed on this network yet");
  if (b.status !== "draft") throw new HttpError(409, "This bounty is already funded");
  if (version !== b.version) throw new HttpError(409, `Terms changed to v${b.version}. Review them again.`);
  const acc = await accepted(id, b.version);
  if (!acc.has("developer") || !acc.has("reviewer")) throw new HttpError(409, "Both contributors must accept the current terms first");
  if (b.expires_at <= now() + 300) throw new HttpError(409, "The expiry is too close. Edit the draft to move it later.", "expiresAt");
  requireWallet(u);
  // Recompute so the preview, DB record and contract call all use one hash.
  const hash = termsHash(termsOf(b));
  if (hash !== b.terms_hash) throw new HttpError(409, "Stored terms hash does not match; reload the draft");
  await run("UPDATE bounties SET funder_address = ? WHERE id = ?", u.wallet, id);
  return {
    fundingId: b.funding_id as Hex,
    termsHash: b.terms_hash as Hex,
    developer: b.developer_address as Hex,
    reviewer: b.reviewer_address as Hex,
    total: b.total_units,
    reviewerBps: b.reviewer_bps,
    expiresAt: b.expires_at,
    version: b.version,
    attestor: (b.payout_mode === "proof" ? b.attestor_address : ZERO) as Hex,
  };
}

// ------------------------------------------------------------------ evidence
async function savePull(bountyId: string, p: GhPull) {
  await run(
    `INSERT INTO pull_requests (bounty_id, repo_id, number, author_id, head_sha, base_ref, state, merged_at, merge_commit_sha, html_url, title, synced_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(bounty_id) DO UPDATE SET repo_id=excluded.repo_id, number=excluded.number, author_id=excluded.author_id, head_sha=excluded.head_sha,
       base_ref=excluded.base_ref, state=excluded.state, merged_at=excluded.merged_at, merge_commit_sha=excluded.merge_commit_sha,
       html_url=excluded.html_url, title=excluded.title, synced_at=excluded.synced_at`,
    bountyId, p.base.repo.id, p.number, p.user.id, p.head.sha, p.base.ref, p.state, p.merged_at, p.merge_commit_sha, p.html_url, p.title, now(),
  );
}

/** Explain exactly which field of the PR does not match the agreed terms. */
export function checkPull(b: BountyRow, p: GhPull): { field: string; message: string } | null {
  if (p.base.repo.id !== b.repo_id) return { field: "repo", message: `PR targets ${p.base.repo.full_name}, but the bounty is for ${b.repo_full_name}` };
  if (p.user.id !== b.developer_github_id) return { field: "author", message: `PR was opened by @${p.user.login}; the terms name @${b.developer_login}` };
  if (p.base.ref !== b.base_branch) return { field: "branch", message: `PR targets "${p.base.ref}"; the terms require "${b.base_branch}"` };
  if (!referencesIssue(p, b.repo_full_name, b.issue_no)) return { field: "issue", message: `PR title or body must reference #${b.issue_no} (for example "Fixes #${b.issue_no}")` };
  if (p.state === "closed" && !p.merged_at) return { field: "state", message: "PR is closed without merging" };
  return null;
}

async function onchainFor(b: BountyRow) {
  return chain.escrow ? readOnchain(b.funding_id as Hex) : null;
}

export async function linkPull(u: SessionUser, id: string, number: number) {
  const b = await mustRow(id);
  if (u.github_id !== b.developer_github_id) throw new HttpError(403, "Only the named developer can link a PR");
  if (b.status !== "funded") throw new HttpError(409, "Link the PR once the bounty is funded");
  if (!Number.isInteger(number) || number <= 0) throw new HttpError(400, "Enter the PR number", "pr");
  const oc = await onchainFor(b);
  if (oc && oc.developerShare !== "locked") throw new HttpError(409, "The developer share is already settled");
  const p = await getPull(b.repo_full_name, number, u.access_token);
  const bad = checkPull(b, p);
  if (bad) throw new HttpError(400, bad.message, bad.field);
  const taken = await one<{ bounty_id: string }>("SELECT bounty_id FROM pull_requests WHERE repo_id = ? AND number = ? AND bounty_id <> ?", b.repo_id, number, id);
  if (taken) throw new HttpError(409, `PR #${number} is already linked to another bounty`, "pr");
  await savePull(id, p);
  await logActivity(id, `Linked PR #${number}`, u.login, p.html_url);
}

export async function attachReview(
  u: SessionUser,
  id: string,
  input: { reviewId: number; testSteps: string; actualResult: string; expectedResult: string },
) {
  const b = await mustRow(id);
  if (u.github_id !== b.reviewer_github_id) throw new HttpError(403, "Only the named reviewer can attach a review");
  if (b.status !== "funded") throw new HttpError(409, "Attach reviews once the bounty is funded");
  for (const [k, label] of [["testSteps", "test steps"], ["actualResult", "the actual result"], ["expectedResult", "the expected result"]] as const)
    if (!input[k]?.trim()) throw new HttpError(400, `Describe ${label}`, k);
  const oc = await onchainFor(b);
  if (oc && oc.reviewerShare !== "locked") throw new HttpError(409, "The review share is already paid");
  const pr = await one<PrRow>("SELECT * FROM pull_requests WHERE bounty_id = ?", id);
  if (!pr) throw new HttpError(409, "The developer has not linked a PR yet");
  const reviews = await listReviews(b.repo_full_name, pr.number, u.access_token);
  const r = reviews.find((x) => x.id === Number(input.reviewId));
  if (!r) throw new HttpError(404, `Review ${input.reviewId} was not found on PR #${pr.number}`, "reviewId");
  if (r.user.id !== b.reviewer_github_id) throw new HttpError(400, `That review was written by @${r.user.login}, not @${b.reviewer_login}`, "reviewId");
  if (r.state === "DISMISSED") throw new HttpError(400, "That review was dismissed on GitHub. Submit a new one.", "reviewId");
  if (r.state !== "APPROVED" && r.state !== "CHANGES_REQUESTED")
    throw new HttpError(400, "Submit the GitHub review as Approve or Request changes, not a comment", "reviewId");
  const evidence = {
    repoId: b.repo_id, pr: pr.number, reviewId: r.id, reviewer: r.user.id, commit: r.commit_id, outcome: r.state,
    testSteps: input.testSteps.trim(), actualResult: input.actualResult.trim(), expectedResult: input.expectedResult.trim(),
  };
  await run(
    `INSERT INTO reviews (bounty_id, github_review_id, reviewer_id, commit_sha, outcome, github_state, summary, test_steps, actual_result,
       expected_result, evidence_hash, html_url, submitted_at, attached_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(github_review_id) DO UPDATE SET test_steps=excluded.test_steps, actual_result=excluded.actual_result,
       expected_result=excluded.expected_result, evidence_hash=excluded.evidence_hash, github_state=excluded.github_state, attached_at=excluded.attached_at`,
    id, r.id, r.user.id, r.commit_id, r.state, r.state, r.body.slice(0, 2000), evidence.testSteps, evidence.actualResult, evidence.expectedResult,
    hashJson(evidence), r.html_url, r.submitted_at, now(),
  );
  await logActivity(id, `Review attached: ${r.state === "APPROVED" ? "Approved" : "Changes requested"} on ${r.commit_id.slice(0, 7)}`, u.login, r.html_url);
}

/** Fresh GitHub pull of the linked PR and attached reviews. Failure keeps the last good state. */
export async function syncGithub(b: BountyRow, token?: string | null) {
  const pr = await one<PrRow>("SELECT * FROM pull_requests WHERE bounty_id = ?", b.id);
  try {
    if (pr) {
      const p = await getPull(b.repo_full_name, pr.number, token);
      await savePull(b.id, p);
      const reviews = await listReviews(b.repo_full_name, pr.number, token);
      for (const r of reviews) await run("UPDATE reviews SET github_state = ? WHERE github_review_id = ? AND bounty_id = ?", r.state, r.id, b.id);
      if (p.merged_at && !pr.merged_at) await logActivity(b.id, `PR #${p.number} merged on GitHub`, null, p.html_url);
    }
    await run("UPDATE bounties SET last_github_sync_at = ?, last_github_error = NULL WHERE id = ?", now(), b.id);
    return null;
  } catch (e) {
    const msg = e instanceof GitHubError && e.rateLimitedUntil
      ? `GitHub rate limit reached. Retry after ${new Date(e.rateLimitedUntil * 1000).toISOString().slice(11, 16)} UTC.`
      : e instanceof Error ? e.message : "GitHub sync failed";
    await run("UPDATE bounties SET last_github_error = ? WHERE id = ?", msg, b.id);
    return msg;
  }
}

export async function prepareRelease(u: SessionUser, id: string, kind: "review" | "developer") {
  const b = await mustRow(id);
  if (b.maintainer_github_id !== u.github_id) throw new HttpError(403, "Only the maintainer releases payouts");
  requireWallet(u, b.funder_address ?? undefined);
  const err = await syncGithub(b, u.access_token);
  if (err) throw new HttpError(503, `Could not refresh GitHub, so the release is on hold: ${err}`);
  const oc = await onchainFor(b);
  if (!oc) throw new HttpError(409, "The bounty is not funded on-chain");
  if ((await chainNow()) >= oc.expiresAt) throw new HttpError(409, "The bounty has expired; only a refund is possible now");
  const pr = await one<PrRow>("SELECT * FROM pull_requests WHERE bounty_id = ?", id);

  if (kind === "review") {
    if (oc.reviewerShare !== "locked") throw new HttpError(409, "The reviewer share is already settled");
    const r = await one<ReviewRow>("SELECT * FROM reviews WHERE bounty_id = ? ORDER BY attached_at DESC LIMIT 1", id);
    if (!r || !pr) throw new HttpError(409, "No review is attached yet");
    if (r.github_state === "DISMISSED") throw new HttpError(409, "The attached review was dismissed on GitHub. Ask for a new review.");
    if (r.commit_sha !== pr.head_sha) throw new HttpError(409, "The PR has new commits since this review. Ask the reviewer for a fresh review.");
    return { evidenceHash: r.evidence_hash as Hex };
  }
  if (oc.developerShare !== "locked") throw new HttpError(409, "The developer share is already settled");
  if (!pr) throw new HttpError(409, "No PR is linked yet");
  const p = await getPull(b.repo_full_name, pr.number, u.access_token);
  const bad = checkPull(b, p);
  if (bad) throw new HttpError(409, bad.message, bad.field);
  if (!p.merged_at) throw new HttpError(409, `PR #${p.number} is not merged yet`);
  return { evidenceHash: hashJson({ repoId: b.repo_id, pr: p.number, head: p.head.sha, mergeCommit: p.merge_commit_sha, mergedAt: p.merged_at }) };
}

export async function recordTx(u: SessionUser, id: string, kind: TxKind, hash: string) {
  const b = await mustRow(id);
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) throw new HttpError(400, "Invalid transaction hash");
  const roles = rolesOf(b, u);
  // Refunds and signed proofs (pay-on-proof bounties) can be submitted by anyone; the escrow fixes the recipient.
  const open = kind === "refund" || (b.payout_mode === "proof" && (kind === "releaseReview" || kind === "releaseDeveloper"));
  if (!open && !roles.includes("maintainer")) throw new HttpError(403, "Only the maintainer sends this transaction");
  await run(
    `INSERT INTO txs (chain_id, hash, bounty_id, kind, status, from_address, created_at, updated_at) VALUES (?,?,?,?, 'pending', ?, ?, ?)
     ON CONFLICT(chain_id, hash) DO NOTHING`,
    chain.id, hash.toLowerCase(), id, kind, u.wallet, now(), now(),
  );
  const label = { approve: "Allowance approval", fund: "Funding", releaseReview: "Review payout", releaseDeveloper: "Developer payout", refund: "Refund" }[kind];
  await logActivity(id, `${label} sent; waiting for receipt`, u.login, hash.toLowerCase());
}

// ------------------------------------------------------------------ views
type Shares = { developer: ShareStatus; reviewer: ShareStatus; devTx: string | null; revTx: string | null; fundTx: string | null; refundTx: string | null; funder: string | null; onchainHash: string | null };

function sharesFromEvents(events: ChainEventRow[]): Shares {
  const s: Shares = { developer: "none", reviewer: "none", devTx: null, revTx: null, fundTx: null, refundTx: null, funder: null, onchainHash: null };
  for (const e of events) {
    const d = JSON.parse(e.data);
    if (e.event === "Funded") Object.assign(s, { developer: "locked", reviewer: "locked", fundTx: e.tx_hash, funder: d.funder, onchainHash: d.termsHash });
    if (e.event === "ReviewReleased") Object.assign(s, { reviewer: "paid", revTx: e.tx_hash });
    if (e.event === "DeveloperReleased") Object.assign(s, { developer: "paid", devTx: e.tx_hash });
    if (e.event === "Refunded") {
      if (s.reviewer === "locked") s.reviewer = "refunded";
      if (s.developer === "locked") s.developer = "refunded";
      s.refundTx = e.tx_hash;
    }
  }
  return s;
}

function phaseOf(b: BountyRow, s: Shares, expiresAt: number, bothAccepted: boolean, t = now()): Phase {
  if (b.status === "cancelled") return "cancelled";
  if (s.developer === "none") return bothAccepted ? "ready" : "draft";
  const locked = s.developer === "locked" || s.reviewer === "locked";
  if (!locked) return s.developer === "paid" && s.reviewer === "paid" ? "settled" : "closed";
  return t >= expiresAt ? "expired" : "active";
}

/** Reconcile one bounty against GitHub and the chain, then build the public view. */
export async function loadBounty(id: string, viewer: SessionUser | null, opts: { sync?: boolean } = {}): Promise<BountyView | null> {
  let b = await getRow(id);
  if (!b) return null;
  let chainOk = true;
  let chainError: string | null = null;
  let oc: OnchainBounty | null = null;

  const rehearsal = isRehearsal(b.repo_full_name);
  // Both shares already paid or refunded on-chain: nothing on GitHub or the chain can change them, so skip the sync.
  const known = sharesFromEvents(await eventsFor(b.funding_id));
  const final = (x: ShareStatus) => x === "paid" || x === "refunded";
  const done = b.status === "funded" && final(known.developer) && final(known.reviewer);
  if (done) await Promise.all([reconcileTxs(id).catch(() => {}), b.reviewer_agent_id !== null ? indexExtras() : null]);
  if (opts.sync !== false && b.status !== "cancelled" && !done) {
    // Rehearsal records have no real repository to sync with; their chain state still refreshes.
    const [idx] = await Promise.all([indexEscrow(), indexExtras(), rehearsal ? null : syncGithub(b, viewer?.access_token)]);
    if (b.status === "draft" && b.funding_source === "budget") await maybeFundFromBudget(b).catch(() => null);
    if (!idx.ok) {
      chainOk = false;
      chainError = idx.error;
    }
    if (b.payout_mode === "proof" && b.status === "funded" && !rehearsal) {
      try {
        await retryRepro(b);
        await checkFix(b, viewer?.access_token);
      } catch (e) {
        await logActivity(id, `Proof check paused: ${e instanceof Error ? e.message.split("\n")[0] : "error"}`, null);
      }
    }
    try {
      await reconcileTxs(id);
      oc = await onchainFor(b);
    } catch (e) {
      chainOk = false;
      chainError = e instanceof Error ? e.message.split("\n")[0] : "RPC unavailable";
    }
    if (oc && b.status === "draft") {
      // Funded from a BountwinBudget: the escrow's funder is the budget contract, the maintainer's wallet stays the owner.
      const viaBudget = !!chain.budget && oc.funder.toLowerCase() === chain.budget.toLowerCase();
      await tx(() =>
        run(
          "UPDATE bounties SET status='funded', funder_address=?, funded_via=?, updated_at=? WHERE id=? AND status='draft'",
          viaBudget ? b!.funder_address : oc!.funder, viaBudget ? "budget" : "wallet", now(), id,
        ),
      );
      await logActivity(id, viaBudget ? "Funding confirmed on-chain from the maintainer's budget; terms are locked" : "Funding confirmed on-chain; terms are locked", null);
    }
    b = (await getRow(id))!;
  }

  const s = sharesFromEvents(await eventsFor(b.funding_id));
  // Prefer a direct contract read over indexed events when we have one.
  if (oc) Object.assign(s, { developer: oc.developerShare, reviewer: oc.reviewerShare, funder: oc.funder, onchainHash: oc.termsHash });

  const acc = await accepted(id, b.version);
  const bothAccepted = acc.has("developer") && acc.has("reviewer");
  const t = opts.sync === false || done ? now() : await chainNow();
  const phase = phaseOf(b, s, b.expires_at, bothAccepted, t);
  const total = BigInt(b.total_units);
  const { reviewer: revAmt, developer: devAmt } = splitAmount(total, b.reviewer_bps);

  const pr = await one<PrRow>("SELECT * FROM pull_requests WHERE bounty_id = ?", id) ?? null;
  const reviewRows = await all<ReviewRow>("SELECT * FROM reviews WHERE bounty_id = ? ORDER BY attached_at DESC", id);
  const reviews = reviewRows.map((r) => ({
    githubReviewId: r.github_review_id, outcome: r.outcome, githubState: r.github_state, commitSha: r.commit_sha, summary: r.summary,
    testSteps: r.test_steps, actualResult: r.actual_result, expectedResult: r.expected_result, evidenceHash: r.evidence_hash,
    htmlUrl: r.html_url, submittedAt: r.submitted_at, stale: !!pr && r.commit_sha !== pr.head_sha, dismissed: r.github_state === "DISMISSED",
  }));
  const txs = (await all<{ hash: string; kind: TxKind; status: "pending" | "confirmed" | "failed"; error: string | null; created_at: number }>(
    "SELECT hash, kind, status, error, created_at FROM txs WHERE chain_id = ? AND bounty_id = ? ORDER BY created_at DESC",
    chain.id, id,
  )).map((t) => ({ hash: t.hash, kind: t.kind, status: t.status, error: t.error, at: t.created_at }));
  const pendingOf = (k: TxKind) => txs.find((t) => t.kind === k && t.status === "pending")?.hash ?? null;

  const latest = reviews[0];
  const proofRows = b.payout_mode === "proof" ? await proofsOf(id) : [];
  const repro = proofRows.find((p) => p.kind === "repro");
  const fix = proofRows.find((p) => p.kind === "fix");
  const proofMode = b.payout_mode === "proof";
  const reviewWork = (): ShareView["work"] => {
    if (proofMode) {
      if (s.reviewer === "paid") return { label: "Bug reproduced, paid", tone: "mint" };
      if (s.reviewer === "refunded") return { label: "Refunded to funder", tone: "neutral" };
      if (repro?.status === "verified") return { label: "Bug reproduced", tone: "blue", detail: repro.relay_tx ? "Payout relayed, waiting for the receipt" : "Attested, ready to submit" };
      if (repro?.status === "rejected") return { label: "Reproduction rejected", tone: "red", detail: repro.message ?? undefined };
      return { label: "Waiting for a reproduction", tone: "neutral" };
    }
    if (s.reviewer === "paid") return { label: "Review accepted", tone: "mint" };
    if (s.reviewer === "refunded") return { label: "Refunded to funder", tone: "neutral" };
    if (!latest) return { label: pr ? "Waiting for a review" : "Waiting for a PR", tone: "neutral" };
    if (latest.dismissed) return { label: "Review dismissed", tone: "red", detail: "Submit a new review on GitHub" };
    if (latest.stale) return { label: "Review is stale", tone: "amber", detail: "New commits since the review" };
    return latest.outcome === "APPROVED"
      ? { label: "Approved", tone: "blue", detail: "Awaiting maintainer approval" }
      : { label: "Changes requested", tone: "amber", detail: "Awaiting maintainer approval" };
  };
  const devWork = (): ShareView["work"] => {
    if (proofMode) {
      if (s.developer === "paid") return { label: "Fix verified, paid", tone: "mint" };
      if (s.developer === "refunded") return { label: "Refunded to funder", tone: "neutral" };
      if (fix?.status === "verified") return { label: "Fix verified", tone: "blue", detail: fix.relay_tx ? "Payout relayed, waiting for the receipt" : "Attested, ready to submit" };
      if (fix?.status === "rejected") return { label: "Fix not accepted", tone: "red", detail: fix.message ?? undefined };
      if (pr?.merged_at) return { label: `PR #${pr.number} merged`, tone: "blue", detail: "Waiting for CI on the merge commit" };
      if (pr) return { label: `PR #${pr.number} open`, tone: "neutral" };
      return { label: repro?.status === "verified" ? "Bug reproduced, waiting for a fix" : "No PR linked", tone: "neutral" };
    }
    if (s.developer === "paid") return { label: "Merged and paid", tone: "mint" };
    if (s.developer === "refunded") return { label: "Refunded to funder", tone: "neutral" };
    if (!pr) return { label: "No PR linked", tone: "neutral" };
    if (pr.merged_at) return { label: `PR #${pr.number} merged`, tone: "blue", detail: "Ready for developer payout" };
    if (latest && !latest.stale && latest.outcome === "CHANGES_REQUESTED") return { label: "Changes requested", tone: "amber", detail: `PR #${pr.number} needs an update` };
    return { label: `PR #${pr.number} open`, tone: "neutral" };
  };

  const share = (role: "developer" | "reviewer"): ShareView => ({
    role,
    githubId: role === "developer" ? b.developer_github_id : b.reviewer_github_id,
    login: role === "developer" ? b.developer_login : b.reviewer_login,
    address: role === "developer" ? b.developer_address : b.reviewer_address,
    amount: (role === "developer" ? devAmt : revAmt).toString(),
    accepted: acc.has(role) || b.status === "funded",
    share: role === "developer" ? s.developer : s.reviewer,
    payoutTx: role === "developer" ? s.devTx : s.revTx,
    pendingTx: pendingOf(role === "developer" ? "releaseDeveloper" : "releaseReview"),
    work: role === "developer" ? devWork() : reviewWork(),
    isAgent: agentLogins().has((role === "developer" ? b.developer_login : b.reviewer_login).toLowerCase()),
  });
  const developer = share("developer");
  const reviewer = share("reviewer");

  let paid = 0n, locked = 0n, refunded = 0n;
  for (const sv of [developer, reviewer]) {
    const a = BigInt(sv.amount);
    if (sv.share === "paid") paid += a;
    else if (sv.share === "locked") locked += a;
    else if (sv.share === "refunded") refunded += a;
  }
  const funded = s.developer === "none" ? 0n : total;

  const activity: ActivityView[] = await all<ActivityView>("SELECT at, actor, message, ref FROM activity WHERE bounty_id = ? ORDER BY id DESC LIMIT 50", id);

  return {
    id: b.id,
    fundingId: b.funding_id,
    status: b.status,
    phase,
    title: b.title,
    acceptanceCriteria: b.acceptance_criteria,
    repo: { id: b.repo_id, fullName: b.repo_full_name, url: `https://github.com/${b.repo_full_name}` },
    issue: { number: b.issue_no, title: b.issue_title, url: `https://github.com/${b.repo_full_name}/issues/${b.issue_no}` },
    baseBranch: b.base_branch,
    maintainer: { githubId: b.maintainer_github_id, login: b.maintainer_login, address: b.funded_via === "budget" ? b.funder_address : s.funder ?? b.funder_address },
    funding: {
      source: b.funding_source,
      via: b.funded_via ?? (s.funder && chain.budget && s.funder.toLowerCase() === chain.budget.toLowerCase() ? "budget" : s.funder ? "wallet" : null),
      budgetError: b.status === "draft" ? b.budget_error : null,
      budget: chain.budget,
      keeper: keeperAddress(),
    },
    reviewerAgent: b.reviewer_agent_id !== null ? await reviewerAgentView(b, viewer) : null,
    developer,
    reviewer,
    totalUnits: b.total_units,
    reviewerBps: b.reviewer_bps,
    expiresAt: b.expires_at,
    version: b.version,
    termsHash: b.terms_hash,
    onchainTermsHash: s.onchainHash,
    totals: { funded: funded.toString(), paid: paid.toString(), locked: locked.toString(), refunded: refunded.toString() },
    pr: pr && { number: pr.number, title: pr.title, htmlUrl: pr.html_url, state: pr.state, headSha: pr.head_sha, baseRef: pr.base_ref, mergedAt: pr.merged_at, mergeCommitSha: pr.merge_commit_sha },
    reviews,
    txs,
    activity,
    fundingTx: s.fundTx,
    refundTx: s.refundTx,
    nextAction: proofMode && phase === "active" ? proofNext(b, developer, reviewer, pr, repro, fix) : nextAction(phase, developer, reviewer, pr, latest, bothAccepted, locked),
    payoutMode: b.payout_mode,
    proofSpec: proofMode ? { testPath: b.test_path!, testName: b.test_name!, expectedFailure: b.expected_failure!, attestor: b.attestor_address! } : null,
    proofs: proofRows.map((p) => {
      const r = JSON.parse(p.report) as { runner?: string; passed?: number; failed?: string[] };
      return {
        kind: p.kind, status: p.status, prNumber: p.pr_number, commitSha: p.commit_sha, testFileHash: p.test_file_hash, message: p.message,
        runUrl: p.run_url, runner: r.runner ?? null, passed: r.passed ?? 0, failed: r.failed ?? [], evidenceHash: p.evidence_hash,
        signature: p.signature, deadline: p.deadline, relayTx: p.relay_tx, relayError: p.relay_error, at: p.created_at,
        prUrl: `https://github.com/${b.repo_full_name}/pull/${p.pr_number}`,
      };
    }),
    attestor: { address: b.attestor_address, isBountwin: !!b.attestor_address && b.attestor_address.toLowerCase() === (attestorAddress() ?? "").toLowerCase() },
    viewer: { roles: rolesOf(b, viewer), login: viewer?.login ?? null, wallet: viewer?.wallet ?? null },
    sync: { githubAt: b.last_github_sync_at, githubError: b.last_github_error, chainOk, chainError, at: t },
    createdAt: b.created_at,
    rehearsal,
  };
}

function proofNext(
  b: BountyRow, dev: ShareView, rev: ShareView, pr: PrRow | null,
  repro: { status: string; relay_tx: string | null } | undefined, fix: { status: string; message: string | null; relay_tx: string | null } | undefined,
): BountyView["nextAction"] {
  if (dev.pendingTx || rev.pendingTx) return { text: "Payout sent. Waiting for the network to confirm it.", actor: null };
  if (rev.share === "locked") {
    if (repro?.status === "verified") return { text: "Bug proven. The signed proof is ready to pay the reviewer.", actor: "anyone" };
    return { text: `Waiting for @${rev.login} to prove the bug with a failing test`, actor: "reviewer" };
  }
  if (dev.share === "locked") {
    if (fix?.status === "verified") return { text: "Fix proven. The signed proof is ready to pay the developer.", actor: "anyone" };
    if (fix?.status === "rejected") return { text: `Fix not accepted: ${fix.message}`, actor: "developer" };
    if (!pr) return { text: `Bug proven. Waiting for @${dev.login} to open a fix`, actor: "developer" };
    if (pr.merged_at) return { text: `Fix merged. Waiting for the test to run on it.`, actor: null };
    return { text: `Waiting for the maintainer to merge the fix (PR #${pr.number})`, actor: "maintainer" };
  }
  return { text: "Both payouts are settled", actor: null };
}

function nextAction(
  phase: Phase, dev: ShareView, rev: ShareView, pr: PrRow | null,
  latest: BountyView["reviews"][number] | undefined, bothAccepted: boolean, locked: bigint,
): BountyView["nextAction"] {
  switch (phase) {
    case "cancelled": return { text: "Draft cancelled", actor: null };
    case "draft": {
      const missing = [!dev.accepted && `@${dev.login}`, !rev.accepted && `@${rev.login}`].filter(Boolean).join(" and ");
      return { text: `Waiting for ${missing} to accept the terms`, actor: !dev.accepted ? "developer" : "reviewer" };
    }
    case "ready": return { text: bothAccepted ? "Both contributors accepted. The maintainer can fund the escrow." : "", actor: "maintainer" };
    case "settled": return { text: "Both payouts are settled", actor: null };
    case "closed": return { text: "Settled. Unpaid shares were refunded to the funder.", actor: null };
    case "expired": return { text: `Expired. ${formatAmount(locked)} tUSD8 can be refunded to the funder.`, actor: "anyone" };
  }
  if (dev.pendingTx || rev.pendingTx) return { text: "Payout sent. Waiting for the receipt.", actor: null };
  if (dev.share === "locked" && pr?.merged_at) return { text: "PR is merged. The maintainer can release the developer payout.", actor: "maintainer" };
  if (rev.share === "locked" && latest && !latest.stale && !latest.dismissed) return { text: "Review submitted. The maintainer can accept it and pay the reviewer.", actor: "maintainer" };
  if (!pr) return { text: `Waiting for @${dev.login} to link a pull request`, actor: "developer" };
  if (rev.share === "locked" && (!latest || latest.stale || latest.dismissed))
    return { text: latest?.stale ? `New commits landed. Waiting for @${rev.login} to review again.` : `Waiting for @${rev.login} to review PR #${pr.number}`, actor: "reviewer" };
  if (latest?.outcome === "CHANGES_REQUESTED" && latest.stale === false) return { text: "Waiting for the developer to update the PR", actor: "developer" };
  return { text: `Waiting for PR #${pr.number} to be merged`, actor: "maintainer" };
}

async function proofSummary(b: BountyRow, s: Shares) {
  const proofs = await proofsOf(b.id);
  const repro = proofs.find((p) => p.kind === "repro");
  if (s.reviewer === "locked") return repro?.status === "verified" ? "Bug proven, payout on its way" : "Waiting for someone to prove the bug";
  if (s.developer === "locked") return proofs.find((p) => p.kind === "fix")?.status === "verified" ? "Fix proven, payout on its way" : "Bug proven, waiting for a fix";
  return "Settled";
}

export async function listBounties(viewer: SessionUser | null, t = now()): Promise<BountySummary[]> {
  const rows = await all<BountyRow>("SELECT * FROM bounties WHERE chain_id = ? AND status <> 'cancelled' ORDER BY created_at DESC LIMIT 200", chain.id);
  const agents = agentLogins();
  return Promise.all(rows.map(async (b) => {
    const s = sharesFromEvents(await eventsFor(b.funding_id));
    const acc = await accepted(b.id, b.version);
    const phase = phaseOf(b, s, b.expires_at, acc.has("developer") && acc.has("reviewer"), t);
    const { reviewer, developer } = splitAmount(BigInt(b.total_units), b.reviewer_bps);
    const roles = rolesOf(b, viewer);
    const pr = await one<PrRow>("SELECT * FROM pull_requests WHERE bounty_id = ?", b.id);
    const latest = await one<ReviewRow>("SELECT * FROM reviews WHERE bounty_id = ? ORDER BY attached_at DESC LIMIT 1", b.id);
    const stale = !!latest && !!pr && latest.commit_sha !== pr.head_sha;
    const needs: BountySummary["needs"] = [];
    if (phase === "active") {
      if (roles.includes("reviewer") && s.reviewer === "locked" && pr && (!latest || stale)) needs.push("review");
      if (roles.includes("developer") && s.developer === "locked" && (!pr || (latest?.outcome === "CHANGES_REQUESTED" && !stale))) needs.push("revision");
      if (roles.includes("maintainer") && ((s.reviewer === "locked" && latest && !stale) || (s.developer === "locked" && pr?.merged_at))) needs.push("approval");
    }
    if ((phase === "draft" || phase === "ready") && roles.some((r) => r !== "maintainer") && !roles.every((r) => r === "maintainer" || acc.has(r))) needs.push("approval");
    if (phase === "ready" && roles.includes("maintainer")) needs.push("approval");
    const next =
      phase === "draft" ? "Waiting for terms acceptance" : phase === "ready" ? "Ready to fund" : phase === "expired" ? "Expired, refundable"
      : phase === "settled" ? "Settled" : phase === "closed" ? "Closed" : pr?.merged_at ? "Merged, awaiting payout" : latest ? (stale ? "Needs a fresh review" : "Review awaiting approval") : pr ? "In review" : "Waiting for a PR";
    return {
      id: b.id, title: b.title, repo: b.repo_full_name, issueNo: b.issue_no, totalUnits: b.total_units,
      developer: { login: b.developer_login, amount: developer.toString(), share: s.developer, isAgent: agents.has(b.developer_login.toLowerCase()) },
      reviewer: { login: b.reviewer_login, amount: reviewer.toString(), share: s.reviewer, isAgent: agents.has(b.reviewer_login.toLowerCase()) },
      reviewerBps: b.reviewer_bps, createdAt: b.created_at, rehearsal: isRehearsal(b.repo_full_name),
      phase, nextAction: b.payout_mode === "proof" && phase === "active" ? await proofSummary(b, s) : next, expiresAt: b.expires_at, roles, needs,
      payoutMode: b.payout_mode,
      fundingSource: b.funding_source,
      reviewerAgentId: b.reviewer_agent_id,
    };
  }));
}

async function reviewerAgentView(b: BountyRow, viewer: SessionUser | null): Promise<BountyView["reviewerAgent"]> {
  const ident = await agentIdentity(b.reviewer_agent_id!).catch(() => null);
  const rated = await ratedForBounty(b.id, b.funder_address).catch(() => null);
  return {
    agentId: b.reviewer_agent_id!,
    minFeedback: b.min_reviewer_feedback,
    registry: erc8004.identity,
    reputation: erc8004.reputation,
    owner: ident?.owner ?? null,
    ownsReviewerWallet: !!ident?.owner && ident.owner.toLowerCase() === b.reviewer_address.toLowerCase(),
    name: ident?.name ?? null,
    registrationTx: ident?.registrationTx ?? null,
    feedback: ident?.reputation ?? { count: 0, average: null, raters: 0 },
    ratedByMaintainer: rated,
    tag: FEEDBACK_TAG,
    canRate:
      !!viewer && viewer.github_id === b.maintainer_github_id && !!viewer.wallet && !!b.funder_address &&
      viewer.wallet.toLowerCase() === b.funder_address.toLowerCase() && !rated,
  };
}
