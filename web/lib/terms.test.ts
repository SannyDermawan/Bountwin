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
