import "server-only";
import type { Hex } from "viem";
import { chain } from "../chain";
import { hashJson } from "../terms";
import { attestorAddress, KIND, relayerAddress, relayRelease, signRelease } from "./attestor";
import { checkPull, getRow, type BountyRow } from "./bounties";
import { ciReport, type CiReport } from "./ci";
import { all, logActivity, now, one, run } from "./db";
import { getPull, listPullFiles, referencesIssue } from "./github";
import { chainNow, readOnchain } from "./indexer";
import { HttpError, type SessionUser } from "./session";

// Pay on CI proof.
// repro: the reviewer's PR adds only the agreed test; CI on that commit shows exactly that test failing
//        with the agreed failure. That proves the bug and releases the reviewer share, before any fix exists.
// fix:   the developer's PR is merged; CI on the merge commit runs the same test file (same hash) and it
//        passes with nothing else failing. That releases the developer share.
// Each verified proof is signed by the attestor (EIP-712) and relayed to the escrow, which checks the
// signature against the attestor fixed at funding.

export type ProofRow = {
  bounty_id: string;
  kind: "repro" | "fix";
  pr_number: number;
  commit_sha: string;
  author_id: number | null;
  test_file_hash: string;
  status: "verified" | "rejected";
  message: string | null;
  report: string;
  run_url: string | null;
  evidence_hash: string;
  signature: string | null;
  deadline: number | null;
  relay_tx: string | null;
  relay_error: string | null;
  created_at: number;
};

export const proofsOf = (bountyId: string) => all<ProofRow>("SELECT * FROM proofs WHERE bounty_id = ? ORDER BY created_at", bountyId);
const proofOf = (bountyId: string, kind: "repro" | "fix") => one<ProofRow>("SELECT * FROM proofs WHERE bounty_id = ? AND kind = ?", bountyId, kind);

const idOf = (b: BountyRow) => `${b.test_path} > ${b.test_name}`;

async function save(b: BountyRow, kind: "repro" | "fix", pr: number, author: number | null, r: CiReport, status: "verified" | "rejected", evidenceHash: string, message: string) {
  await run(
    `INSERT INTO proofs (bounty_id, kind, pr_number, commit_sha, author_id, test_file_hash, status, message, report, run_url, evidence_hash, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(bounty_id, kind) DO UPDATE SET pr_number=excluded.pr_number, commit_sha=excluded.commit_sha, author_id=excluded.author_id,
       test_file_hash=excluded.test_file_hash, status=excluded.status, message=excluded.message, report=excluded.report, run_url=excluded.run_url,
       evidence_hash=excluded.evidence_hash, signature=NULL, deadline=NULL, relay_tx=NULL, relay_error=NULL, created_at=excluded.created_at`,
    b.id, kind, pr, r.commit, author, r.testFileHash ?? "", status, message, JSON.stringify(r), r.runUrl, evidenceHash, now(),
  );
}

const inFlight = new Set<string>();

/** Sign the verified proof as the attestor and relay it. Safe to call repeatedly. */
async function settle(b: BountyRow, kind: "repro" | "fix") {
  const p = await proofOf(b.id, kind);
  if (!p || p.status !== "verified" || p.relay_tx) return;
  const mine = attestorAddress();
  if (!mine || b.attestor_address?.toLowerCase() !== mine.toLowerCase()) return; // another attestor signs this bounty
  const key = `${b.id}:${kind}`;
  if (inFlight.has(key)) return;
  inFlight.add(key);
  try {
    const share = kind === "repro" ? KIND.review : KIND.developer;
    const deadline = now() + 3600;
    const signature = p.signature && p.deadline && p.deadline > now() + 60 ? (p.signature as Hex) : await signRelease(b.funding_id as Hex, share, p.evidence_hash as Hex, deadline);
    const dl = p.signature && p.deadline && p.deadline > now() + 60 ? p.deadline : deadline;
    await run("UPDATE proofs SET signature = ?, deadline = ? WHERE bounty_id = ? AND kind = ?", signature, dl, b.id, kind);
    if (!relayerAddress()) return;
    try {
      const hash = await relayRelease(b.funding_id as Hex, share, p.evidence_hash as Hex, dl, signature);
      await run("UPDATE proofs SET relay_tx = ?, relay_error = NULL WHERE bounty_id = ? AND kind = ?", hash.toLowerCase(), b.id, kind);
      await run(
        `INSERT INTO txs (chain_id, hash, bounty_id, kind, status, from_address, created_at, updated_at) VALUES (?,?,?,?, 'pending', ?, ?, ?)
         ON CONFLICT(chain_id, hash) DO NOTHING`,
        chain.id, hash.toLowerCase(), b.id, kind === "repro" ? "releaseReview" : "releaseDeveloper", relayerAddress(), now(), now(),
      );
      await logActivity(
        b.id,
        kind === "repro" ? "Reproduction attested; reviewer payout relayed to the escrow" : "Fix attested; developer payout relayed to the escrow",
        "bountwin-attestor",
        hash.toLowerCase(),
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message.split("\n")[0] : "Relay failed";
      await run("UPDATE proofs SET relay_error = ? WHERE bounty_id = ? AND kind = ?", msg, b.id, kind);
      await logActivity(b.id, `Attestation signed, relay failed: ${msg}. Anyone can submit it from the bounty page.`, "bountwin-attestor");
    }
  } finally {
    inFlight.delete(key);
  }
}

/** Reviewer (human or agent) claims the reviewer share with a reproduction PR. */
export async function submitRepro(u: SessionUser, id: string, number: number) {
  const b = await getRow(id);
  if (!b) throw new HttpError(404, "Bounty not found");
  if (b.payout_mode !== "proof") throw new HttpError(409, "This bounty pays on maintainer approval, not on CI proof");
  if (u.github_id !== b.reviewer_github_id) throw new HttpError(403, `Only @${b.reviewer_login} can submit the reproduction`);
  if (b.status !== "funded") throw new HttpError(409, "Submit the reproduction once the bounty is funded");
  if (!Number.isInteger(number) || number <= 0) throw new HttpError(400, "Enter the PR number", "pr");
  const oc = await readOnchain(b.funding_id as Hex);
  if (!oc) throw new HttpError(409, "The bounty is not funded on-chain");
  if (oc.reviewerShare !== "locked") throw new HttpError(409, "The reviewer share is already settled");
  if ((await chainNow()) >= oc.expiresAt) throw new HttpError(409, "The bounty has expired");

  const p = await getPull(b.repo_full_name, number, u.access_token);
  if (p.base.repo.id !== b.repo_id) throw new HttpError(400, `PR targets ${p.base.repo.full_name}, not ${b.repo_full_name}`, "repo");
  if (p.user.id !== b.reviewer_github_id) throw new HttpError(400, `PR was opened by @${p.user.login}; the terms name @${b.reviewer_login}`, "author");
  if (p.base.ref !== b.base_branch) throw new HttpError(400, `PR targets "${p.base.ref}"; the terms require "${b.base_branch}"`, "branch");
  if (!referencesIssue(p, b.repo_full_name, b.issue_no)) throw new HttpError(400, `PR title or body must reference #${b.issue_no}`, "issue");
  const files = await listPullFiles(b.repo_full_name, number, u.access_token);
  if (files.length !== 1 || files[0] !== b.test_path)
    throw new HttpError(400, `A reproduction PR may only add ${b.test_path}. It changes: ${files.join(", ") || "nothing"}`, "files");

  const r = await ciReport(b.repo_full_name, p.head.sha, b.test_path!, b.test_name!, u.access_token);
  if (!r) throw new HttpError(409, `CI has not reported on ${p.head.sha.slice(0, 7)} yet. Wait for the bountwin-verify check, then submit again.`);
  const reject = async (msg: string, field = "ci"): Promise<never> => {
    await save(b, "repro", number, p.user.id, r, "rejected", "", msg);
    await logActivity(id, `Reproduction rejected: ${msg}`, u.login, r.runUrl ?? p.html_url);
    throw new HttpError(400, msg, field);
  };
  if (r.status === "missing") await reject(r.message);
  if (r.status !== "failed") await reject(`The test passes on ${p.head.sha.slice(0, 7)}, so it does not reproduce the bug`);
  if (!r.message.includes(b.expected_failure!)) await reject(`The test fails, but with "${r.message.replace(/\s+/g, " ").trim()}" instead of the agreed "${b.expected_failure}"`);
  const others = r.failed.filter((t) => t !== idOf(b));
  if (others.length) await reject(`Other tests fail too (${others.join(", ")}), so the failure is not isolated`);

  const evidence = {
    kind: "repro", repoId: b.repo_id, pr: number, commit: p.head.sha, author: p.user.id, testPath: b.test_path, testName: b.test_name,
    testFileHash: r.testFileHash, message: r.message, runUrl: r.runUrl, runner: r.runner,
  };
  const evidenceHash = hashJson(evidence);
  await save(b, "repro", number, p.user.id, r, "verified", evidenceHash, r.message);
  await logActivity(id, `Bug reproduced: ${b.test_name} fails on ${p.head.sha.slice(0, 7)} as agreed`, u.login, r.runUrl ?? p.html_url);
  await settle(b, "repro");
  return { evidenceHash, report: r, proof: await proofOf(id, "repro") };
}

/** Developer share: check the merged fix against the same test. Runs on every sync; idempotent. */
const checking = new Set<string>();

export async function checkFix(b: BountyRow, token?: string | null) {
  if (b.payout_mode !== "proof" || b.status !== "funded" || checking.has(b.id)) return;
  checking.add(b.id);
  try {
    await checkFixOnce(b, token);
  } finally {
    checking.delete(b.id);
  }
}

async function checkFixOnce(b: BountyRow, token?: string | null) {
  const repro = await proofOf(b.id, "repro");
  const fix = await proofOf(b.id, "fix");
  if (fix?.status === "verified") return settle(b, "fix");
  if (repro?.status !== "verified") return;
  const pr = await one<{ number: number }>("SELECT number FROM pull_requests WHERE bounty_id = ?", b.id);
  if (!pr) return;
  const p = await getPull(b.repo_full_name, pr.number, token);
  if (!p.merged_at || !p.merge_commit_sha) return;
  if (fix && fix.commit_sha === p.merge_commit_sha) return; // already judged this merge
  const oc = await readOnchain(b.funding_id as Hex);
  if (!oc || oc.developerShare !== "locked") return;
  if (checkPull(b, p)) return;

  const r = await ciReport(b.repo_full_name, p.merge_commit_sha, b.test_path!, b.test_name!, token);
  if (!r) return; // CI still running
  const fail = async (msg: string) => {
    await save(b, "fix", p.number, p.user.id, r, "rejected", "", msg);
    await logActivity(b.id, `Fix not accepted: ${msg}`, null, r.runUrl ?? p.html_url);
  };
  if (r.testFileHash !== repro.test_file_hash) return fail(`${b.test_path} on the merge commit is not the test that reproduced the bug`);
  if (r.status !== "passed") return fail(`${b.test_name} still ${r.status === "missing" ? "is missing" : "fails"} on ${p.merge_commit_sha.slice(0, 7)}`);
  if (r.failed.length) return fail(`Other tests fail on the merge commit: ${r.failed.join(", ")}`);

  const evidence = {
    kind: "fix", repoId: b.repo_id, pr: p.number, mergeCommit: p.merge_commit_sha, head: p.head.sha, author: p.user.id,
    testPath: b.test_path, testName: b.test_name, testFileHash: r.testFileHash, passed: r.passed, runUrl: r.runUrl, runner: r.runner,
  };
  const evidenceHash = hashJson(evidence);
  await save(b, "fix", p.number, p.user.id, r, "verified", evidenceHash, `${b.test_name} passes on ${p.merge_commit_sha.slice(0, 7)}`);
  await logActivity(b.id, `Fix verified: ${b.test_name} passes on the merge commit ${p.merge_commit_sha.slice(0, 7)}`, null, r.runUrl ?? p.html_url);
  await settle(b, "fix");
}

/** Retry signing or relaying a verified reproduction (for example after an RPC hiccup). */
export async function retryRepro(b: BountyRow) {
  if (b.payout_mode === "proof" && b.status === "funded") await settle(b, "repro");
}

export const proofConfig = () => ({ attestor: attestorAddress(), relayer: relayerAddress() });
