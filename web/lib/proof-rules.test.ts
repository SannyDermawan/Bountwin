import { describe, expect, it } from "vitest";
import { reproFilesProblem } from "./proof-rules";

// The server-side rule behind "an agent cannot ship production code through a reproduction PR"
// (web/lib/server/proofs.ts calls it with the files GitHub reports for the PR).
const TEST = "tests/invoice-jpy.test.js";

describe("reproduction PR files", () => {
  it("accepts a PR that adds only the agreed test", () => {
    expect(reproFilesProblem([TEST], TEST)).toBeNull();
  });

  it("refuses a PR that changes the agreed test and a second file", () => {
    expect(reproFilesProblem([TEST, "src/invoice.js"], TEST)).toBe(`A reproduction PR may only add ${TEST}. It also changes: src/invoice.js`);
  });

  it("refuses a PR that changes only non-test files", () => {
    expect(reproFilesProblem(["src/invoice.js"], TEST)).toBe(`A reproduction PR must add ${TEST} and nothing else. It changes: src/invoice.js`);
  });

  it("refuses a PR that adds a different test file", () => {
    expect(reproFilesProblem(["tests/other.test.js"], TEST)).toMatch(/must add tests\/invoice-jpy\.test\.js/);
  });

  it("refuses an empty PR", () => {
    expect(reproFilesProblem([], TEST)).toBe(`A reproduction PR must add ${TEST}. It changes nothing.`);
  });

  it("refuses a workflow change hidden next to the test", () => {
    expect(reproFilesProblem([".github/workflows/bountwin-test.yml", TEST], TEST)).toMatch(/also changes: \.github\/workflows\/bountwin-test\.yml/);
  });
});
