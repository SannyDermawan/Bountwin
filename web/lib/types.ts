import type { ShareStatus, TxKind } from "./chain";

export type Role = "maintainer" | "developer" | "reviewer";
/** Demo personas: the three roles plus an AI reviewer agent with its own GitHub identity and wallet. */
export type Persona = Role | "agent";
export type Tone = "neutral" | "mint" | "amber" | "red" | "blue";

export type Phase = "draft" | "ready" | "active" | "settled" | "expired" | "closed" | "cancelled";

export type ShareView = {
  role: "developer" | "reviewer";
  githubId: number;
  login: string;
  address: string;
  amount: string; // base units
  accepted: boolean;
  share: ShareStatus;
  payoutTx: string | null;
  pendingTx: string | null;
  work: { label: string; tone: Tone; detail?: string };
  isAgent: boolean;
};

export type ProofView = {
  kind: "repro" | "fix";
  status: "verified" | "rejected";
  prNumber: number;
  prUrl: string;
  commitSha: string;
  testFileHash: string;
  message: string | null;
  runUrl: string | null;
  runner: string | null;
  passed: number;
  failed: string[];
  evidenceHash: string;
  signature: string | null;
  deadline: number | null;
  relayTx: string | null;
  relayError: string | null;
  at: number;
};

export type ReviewView = {
  githubReviewId: number;
  outcome: "APPROVED" | "CHANGES_REQUESTED";
  githubState: string;
  commitSha: string;
  summary: string;
  testSteps: string;
  actualResult: string;
  expectedResult: string;
  evidenceHash: string;
  htmlUrl: string;
  submittedAt: string;
  stale: boolean;
  dismissed: boolean;
};

export type PullView = {
  number: number;
  title: string;
  htmlUrl: string;
  state: string;
  headSha: string;
  baseRef: string;
  mergedAt: string | null;
  mergeCommitSha: string | null;
};

export type TxView = { hash: string; kind: TxKind; status: "pending" | "confirmed" | "failed"; error: string | null; at: number };
export type ActivityView = { at: number; actor: string | null; message: string; ref: string | null };

export type FundArgs = {
  fundingId: `0x${string}`;
  termsHash: `0x${string}`;
  developer: `0x${string}`;
  reviewer: `0x${string}`;
  total: string;
  reviewerBps: number;
  expiresAt: number;
  version: number;
  attestor: `0x${string}`;
};

export type BountyView = {
  id: string;
  fundingId: string;
  status: "draft" | "cancelled" | "funded";
  phase: Phase;
  title: string;
  acceptanceCriteria: string;
  repo: { id: number; fullName: string; url: string };
  issue: { number: number; title: string; url: string };
  baseBranch: string;
  maintainer: { githubId: number; login: string; address: string | null };
  developer: ShareView;
  reviewer: ShareView;
  totalUnits: string;
  reviewerBps: number;
  expiresAt: number;
  version: number;
  termsHash: string;
  onchainTermsHash: string | null;
  totals: { funded: string; paid: string; locked: string; refunded: string };
  pr: PullView | null;
  reviews: ReviewView[];
  txs: TxView[];
  activity: ActivityView[];
  fundingTx: string | null;
  refundTx: string | null;
  nextAction: { text: string; actor: Role | "anyone" | null };
  viewer: { roles: Role[]; login: string | null; wallet: string | null };
  sync: { githubAt: number | null; githubError: string | null; chainOk: boolean; chainError: string | null; at: number };
  createdAt: number;
  /** A testnet rehearsal recorded with the built-in GitHub: payouts are real on-chain, repository links are not. */
  rehearsal: boolean;
  payoutMode: "manual" | "proof";
  proofSpec: { testPath: string; testName: string; expectedFailure: string; attestor: string } | null;
  proofs: ProofView[];
  attestor: { address: string | null; isBountwin: boolean };
  /** How the bounty is funded: from the maintainer's wallet, or by the Bountwin keeper from their BountwinBudget. */
  funding: { source: "wallet" | "budget"; via: "wallet" | "budget" | null; budgetError: string | null; budget: string | null; keeper: string | null };
  /** The reviewer's ERC-8004 identity, when the terms name one. Read from the registries on-chain. */
  reviewerAgent: {
    agentId: string;
    minFeedback: number;
    registry: string | null;
    reputation: string | null;
    owner: string | null;
    ownsReviewerWallet: boolean;
    name: string | null;
    registrationTx: string | null;
    feedback: { count: number; average: number | null; raters: number };
    ratedByMaintainer: { tx: string; value: number | null } | null;
    tag: string;
    canRate: boolean;
  } | null;
};

export type BountySummary = {
  id: string;
  title: string;
  repo: string;
  issueNo: number;
  totalUnits: string;
  developer: { login: string; amount: string; share: ShareStatus; isAgent: boolean };
  reviewer: { login: string; amount: string; share: ShareStatus; isAgent: boolean };
  reviewerBps: number;
  createdAt: number;
  rehearsal: boolean;
  phase: Phase;
  nextAction: string;
  expiresAt: number;
  roles: Role[];
  needs: ("review" | "revision" | "approval")[];
  payoutMode: "manual" | "proof";
  fundingSource: "wallet" | "budget";
  reviewerAgentId: string | null;
};
