import "server-only";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { githubMode, listCheckRuns } from "./github";
import { filesAt } from "./fixture-repo";

/**
 * What CI reported for one commit, in the shape the bountwin-verify workflow publishes.
 * `failed` lists every failing test id ("tests/x.test.js > name") so a proof can require
 * that exactly the agreed test fails, not "CI is red for some reason".
 */
export type CiReport = {
  commit: string;
  testPath: string;
  testName: string;
  /** status of the agreed test: missing when the file or test name does not exist */
  status: "passed" | "failed" | "missing";
  message: string;
  testFileHash: string | null;
  failed: string[];
  passed: number;
  runUrl: string | null;
  runner: "github-actions" | "local-sandbox";
};

export const CHECK_NAME = "bountwin-verify";
/** sha256 of the test file, the same digest the bountwin-verify workflow publishes. */
export const fileHash = (content: string) => `0x${createHash("sha256").update(content).digest("hex")}`;
const testId = (p: string, n: string) => `${p} > ${n}`;

// ------------------------------------------------------------------ local sandbox (fixture GitHub)

const decode = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#10;/g, "\n").replace(/&amp;/g, "&");

/** Parse node's JUnit reporter output into test ids and failure messages. */
export function parseJunit(xml: string, cwd: string): { id: string; failure: string | null }[] {
  const out: { id: string; failure: string | null }[] = [];
  const re = /<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g;
  for (const m of xml.matchAll(re)) {
    const attrs = m[1];
    const name = decode(/\bname="([^"]*)"/.exec(attrs)?.[1] ?? "");
    const file = decode(/\bfile="([^"]*)"/.exec(attrs)?.[1] ?? "");
    const rel = file ? path.relative(cwd, file).split(path.sep).join("/") : "";
    const inner = m[3] ?? "";
    const fail = /<failure\b([^>]*)>([\s\S]*?)<\/failure>|<failure\b([^>]*)\/>/.exec(inner);
    let failure: string | null = null;
    if (fail) failure = decode(/\bmessage="([^"]*)"/.exec(fail[1] ?? fail[3] ?? "")?.[1] ?? "") || decode(fail[2] ?? "").trim();
    out.push({ id: rel ? testId(rel, name) : name, failure });
  }
  return out;
}

/**
 * Run the repository's tests for one commit in a throwaway directory. The test process runs under Node's
 * permission model: it can read only that directory, cannot write files, spawn processes or load addons.
 */
async function runSandbox(files: Record<string, string>, testPath: string, testName: string, commit: string): Promise<CiReport> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "bountwin-ci-"));
  try {
    for (const [p, content] of Object.entries(files)) {
      const target = path.join(dir, p);
      if (!target.startsWith(dir)) continue;
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, content);
    }
    const testFiles = Object.keys(files).filter((p) => /^tests?\/.*\.test\.(m?js)$/.test(p)).sort();
    const xml = await new Promise<string>((resolve) => {
      execFile(
        process.execPath,
        ["--permission", `--allow-fs-read=${dir}`, "--test", "--test-isolation=none", "--test-reporter=junit", ...testFiles],
        { cwd: dir, timeout: 20_000, maxBuffer: 4 * 1024 * 1024, env: { PATH: process.env.PATH ?? "", NODE_ENV: "test" } },
        (_err, stdout) => resolve(String(stdout)),
      );
    });
    const cases = parseJunit(xml, dir);
    const id = testId(testPath, testName);
    const mine = cases.find((c) => c.id === id);
    const content = files[testPath];
    return {
      commit,
      testPath,
      testName,
      status: !content || !mine ? "missing" : mine.failure === null ? "passed" : "failed",
      message: mine?.failure ?? (content ? `No test named "${testName}" ran in ${testPath}` : `${testPath} does not exist at ${commit.slice(0, 7)}`),
      testFileHash: content ? fileHash(content) : null,
      failed: cases.filter((c) => c.failure !== null).map((c) => c.id),
      passed: cases.filter((c) => c.failure === null).length,
      runUrl: null,
      runner: "local-sandbox",
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// ------------------------------------------------------------------ public

/**
 * CI result for the agreed test at one commit.
 * live: the newest completed `bountwin-verify` check run created by GitHub Actions on that commit.
 * fixture: the tests really run, in the sandbox above, against the fixture repo's files at that commit.
 */
export async function ciReport(repo: string, sha: string, testPath: string, testName: string, token?: string | null): Promise<CiReport | null> {
  if (githubMode() === "fixture") {
    const files = await filesAt(sha);
    if (!files) return null;
    return runSandbox(files, testPath, testName, sha);
  }
  const runs = (await listCheckRuns(repo, sha, CHECK_NAME, token))
    .filter((r) => r.status === "completed" && r.app?.slug === "github-actions" && r.head_sha === sha)
    .sort((a, b) => b.id - a.id);
  const latest = runs[0];
  if (!latest?.output.text) return null;
  try {
    const r = JSON.parse(latest.output.text) as Omit<CiReport, "runUrl" | "runner" | "status" | "message" | "testFileHash"> & {
      tests: { id: string; status: "passed" | "failed"; message?: string }[];
      files: Record<string, string>;
    };
    const id = testId(testPath, testName);
    const mine = r.tests.find((t) => t.id === id);
    return {
      commit: sha,
      testPath,
      testName,
      status: !mine ? "missing" : mine.status,
      message: mine?.message ?? (mine ? "" : `No test named "${testName}" in ${testPath}`),
      testFileHash: r.files?.[testPath] ?? null,
      failed: r.tests.filter((t) => t.status === "failed").map((t) => t.id),
      passed: r.tests.filter((t) => t.status === "passed").length,
      runUrl: latest.html_url,
      runner: "github-actions",
    };
  } catch {
    return null;
  }
}
