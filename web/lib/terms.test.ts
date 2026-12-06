import { describe, expect, it } from "vitest";
import { canonicalJson, termsHash, type TermsInput } from "./terms";

const base: TermsInput = {
  chainId: 44005,
  escrow: "0x0000000000000000000000000000000000000001",
  fundingId: "0x01",
  repoId: 7001,
  repo: "bountwin-labs/ledger-kit",
  issueNo: 42,
  baseBranch: "main",
  title: "Fix rounding",
  acceptanceCriteria: "Totals match",
  maintainerGithubId: 1,
  developerGithubId: 2,
  developerAddress: "0xAbC0000000000000000000000000000000000002",
  reviewerGithubId: 3,
  reviewerAddress: "0x0000000000000000000000000000000000000003",
  totalUnits: "100000000",
  reviewerBps: 2000,
  expiresAt: 1_900_000_000,
  version: 1,
};

describe("terms hash", () => {
  it("is order-independent and case-insensitive for addresses", () => {
    expect(canonicalJson({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe('{"a":[2,{"c":2,"d":1}],"b":1}');
    expect(termsHash(base)).toBe(termsHash({ ...base, developerAddress: base.developerAddress.toLowerCase() }));
  });
  it("changes whenever a term or the version changes", () => {
    const h = termsHash(base);
    expect(termsHash({ ...base, reviewerBps: 2500 })).not.toBe(h);
    expect(termsHash({ ...base, version: 2 })).not.toBe(h);
    expect(termsHash({ ...base, expiresAt: base.expiresAt + 1 })).not.toBe(h);
  });
  it("binds the CI proof spec and attestor when paying on proof, and keeps manual hashes unchanged", () => {
    const proof = { testPath: "tests/invoice-jpy.test.js", testName: "JPY total rounds once", expectedFailure: "999 !== 1000", attestor: "0x00000000000000000000000000000000000000Aa" };
    expect(termsHash({ ...base, proof: null })).toBe(termsHash(base));
    const h = termsHash({ ...base, proof });
    expect(h).not.toBe(termsHash(base));
    expect(termsHash({ ...base, proof: { ...proof, attestor: proof.attestor.toLowerCase() } })).toBe(h);
    for (const k of ["testPath", "testName", "expectedFailure"] as const) expect(termsHash({ ...base, proof: { ...proof, [k]: "x" } })).not.toBe(h);
  });
});

describe("terms hash compatibility with funded bounties", () => {
  // The real bounties on QDay Aevum. Their hash is stored in the escrow, so it must never change.
  const live: (TermsInput & { expected: string })[] = [
    {
      chainId: 44005, escrow: "0x4Bca0f1deb795f84CA23F475F3ffE39677a75716",
      fundingId: "0x95c7ddfb9973e49def23eae1e1cec9640cfca8770a0f368b290d44e9e03f513e", repoId: 1480192809, repo: "SannyDermawan/ledger-kit",
      issueNo: 1, baseBranch: "main", title: "JPY invoice totals drift by one yen",
      acceptanceCriteria: "Invoice totals in zero-decimal currencies equal the rounded sum of the exact line amounts.",
      maintainerGithubId: 181724081, developerGithubId: 350281548, developerAddress: "0xF95EB58Cf93406378E05Ee4040003a0f972E1346",
      reviewerGithubId: 334874871, reviewerAddress: "0x57321FD67845Dd1cBdb2ac10CaF62cfD572F1716", totalUnits: "1000000", reviewerBps: 2000,
      expiresAt: 1796788156, version: 1,
      proof: { testPath: "tests/invoice-jpy.test.js", testName: "JPY total rounds once, not per line", expectedFailure: "999 !== 1000", attestor: "0x98a9a9D27974F2eE77BB3Fb96b312FcFFF6099fa" },
      expected: "0xa6349fb686ffd1dfbaa78029f3c1b245ae1a154ef74b9a83c43b5ff3b516310e", // bounty bwn5ytilkj, real GitHub
    },
    {
      chainId: 44005, escrow: "0x4Bca0f1deb795f84CA23F475F3ffE39677a75716",
      fundingId: "0xaa2bb20fde6a60639f3ab843613afb25dad1f1d9fb47312334bf6b9a4c59bd70", repoId: 7001, repo: "bountwin-labs/ledger-kit",
      issueNo: 201, baseBranch: "main", title: "JPY invoice totals drift by one yen",
      acceptanceCriteria: "Invoice totals in zero-decimal currencies equal the rounded sum of the exact line amounts.",
      maintainerGithubId: 9001, developerGithubId: 9002, developerAddress: "0xF95EB58Cf93406378E05Ee4040003a0f972E1346",
      reviewerGithubId: 9004, reviewerAddress: "0x57321FD67845Dd1cBdb2ac10CaF62cfD572F1716", totalUnits: "1000000", reviewerBps: 2000,
      expiresAt: 1796685863, version: 1,
      proof: { testPath: "tests/invoice-jpy.test.js", testName: "JPY total rounds once, not per line", expectedFailure: "999 !== 1000", attestor: "0x98a9a9D27974F2eE77BB3Fb96b312FcFFF6099fa" },
      expected: "0xb81bc6ece0cad8ff8587f90a450ae1d141462cefce4585e72cd1f36095940f57", // bounty bwbdukswrb, rehearsal
    },
  ];

  it("reproduces the hashes stored on-chain for the live bounties", () => {
    for (const { expected, ...t } of live) {
      expect(termsHash(t)).toBe(expected);
      expect(termsHash({ ...t, reviewerAgent: null })).toBe(expected);
      expect(termsHash({ ...t, reviewerAgent: undefined })).toBe(expected);
    }
  });

  it("binds the reviewer's ERC-8004 identity only when the terms name one", () => {
    const { expected, ...t } = live[0];
    const withAgent = termsHash({ ...t, reviewerAgent: { agentId: "0", minFeedback: 0 } });
    expect(withAgent).not.toBe(expected);
    expect(termsHash({ ...t, reviewerAgent: { agentId: "1", minFeedback: 0 } })).not.toBe(withAgent);
    expect(termsHash({ ...t, reviewerAgent: { agentId: "0", minFeedback: 1 } })).not.toBe(withAgent);
  });
});
