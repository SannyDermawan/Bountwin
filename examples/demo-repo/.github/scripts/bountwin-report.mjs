// Runs the repository's tests with Node's test runner and prints the report Bountwin verifies:
// every test id ("tests/file.test.js > name") with its status and failure message, plus a sha256 of
// every test file so a payout can require that the same test file was used before and after a fix.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    if (f === "node_modules" || f.startsWith(".")) return [];
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const testFiles = walk(root)
  .map((p) => path.relative(root, p).split(path.sep).join("/"))
  .filter((p) => /^tests?\/.*\.test\.m?js$/.test(p))
  .sort();

// JUnit goes to its own file, so anything the code under test prints to stdout cannot become part of the report.
const junit = path.join(mkdtempSync(path.join(process.env.RUNNER_TEMP ?? os.tmpdir(), "bountwin-")), "junit.xml");
try {
  execFileSync(process.execPath, ["--test", "--test-reporter=junit", `--test-reporter-destination=${junit}`, ...testFiles], { stdio: "ignore" });
} catch {
  // failing tests exit non-zero; the report still lists them
}
const xml = readFileSync(junit, "utf8");

const decode = (s) =>
  s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#10;/g, "\n").replace(/&amp;/g, "&");
const tests = [];
for (const m of xml.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)) {
  const name = decode(/\bname="([^"]*)"/.exec(m[1])?.[1] ?? "");
  const file = decode(/\bfile="([^"]*)"/.exec(m[1])?.[1] ?? "");
  const rel = file ? path.relative(root, file).split(path.sep).join("/") : "";
  const fail = /<failure\b([^>]*)>([\s\S]*?)<\/failure>|<failure\b([^>]*)\/>/.exec(m[3] ?? "");
  const message = fail ? decode(/\bmessage="([^"]*)"/.exec(fail[1] ?? fail[3] ?? "")?.[1] ?? "") || decode(fail[2] ?? "").trim() : "";
  tests.push({ id: `${rel} > ${name}`, status: fail ? "failed" : "passed", ...(fail ? { message } : {}) });
}

const files = Object.fromEntries(testFiles.map((p) => [p, `0x${createHash("sha256").update(readFileSync(p)).digest("hex")}`]));
process.stdout.write(JSON.stringify({ commit: process.env.GITHUB_SHA ?? null, tests, files }, null, 2) + "\n");
