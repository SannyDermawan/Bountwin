import { keccak256, toBytes, type Hex } from "viem";

/** Stable JSON: keys sorted at every level so the same terms always hash the same. */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(typeof v === "bigint" ? v.toString() : v);
}

export const hashJson = (v: unknown): Hex => keccak256(toBytes(canonicalJson(v)));

export const fundingIdFor = (chainId: number, bountyId: string): Hex => keccak256(toBytes(`bountwin:${chainId}:${bountyId}`));

export type TermsInput = {
  chainId: number;
  escrow: string;
  fundingId: string;
  repoId: number;
  repo: string;
  issueNo: number;
  baseBranch: string;
  title: string;
  acceptanceCriteria: string;
  maintainerGithubId: number;
  developerGithubId: number;
  developerAddress: string;
  reviewerGithubId: number;
  reviewerAddress: string;
  totalUnits: string;
  reviewerBps: number;
  expiresAt: number;
  version: number;
  /** Pay on CI proof: the agreed test, the failure that proves the bug, and who may attest. */
  proof?: { testPath: string; testName: string; expectedFailure: string; attestor: string } | null;
  /**
   * Optional ERC-8004 identity the reviewer must hold (agentId in the Identity Registry) and the minimum number of
   * Bountwin ratings it needs. Hashed only when set, so every earlier bounty keeps its hash.
   */
  reviewerAgent?: { agentId: string; minFeedback: number } | null;
};

export const termsHash = ({ proof, reviewerAgent, ...t }: TermsInput) =>
  hashJson({
    ...t,
    ...(reviewerAgent ? { reviewerAgent: { agentId: String(reviewerAgent.agentId), minFeedback: reviewerAgent.minFeedback } } : {}),
    developerAddress: t.developerAddress.toLowerCase(),
    reviewerAddress: t.reviewerAddress.toLowerCase(),
    escrow: t.escrow.toLowerCase(),
    // Manual-approval terms keep the v1 shape so existing hashes stay valid.
    ...(proof ? { proof: { ...proof, attestor: proof.attestor.toLowerCase() }, v: "bountwin-terms-2" } : { v: "bountwin-terms-1" }),
  });
