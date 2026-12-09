#!/usr/bin/env node
// Bountwin reference reviewer agent.
//
// An independent worker with its own GitHub identity and its own wallet. Given a bounty that pays on CI
// proof, it reads the issue and the code, asks an LLM to write the one test that reproduces the bug,
// pushes it as a pull request, and claims the reviewer share. Bountwin only verifies and settles: the
// escrow pays this agent's wallet when CI shows the agreed test failing with the agreed failure.
//
// Usage:  node agent/reviewer.mjs <bountyId>
// Env (read from the environment, then ../.env and agent/.env):
//   BOUNTWIN_URL   app URL (default http://localhost:3000)
//   AGENT_KEY      the agent's wallet key (default: Anvil account 4, local demo only)
//   API_KEY_GROQ or LLM_API_KEY, LLM_BASE_URL (default Groq), LLM_MODEL (default: best available)
//   GITHUB_TOKEN   live GitHub only: token of the agent's GitHub account (contents + pull requests write)
//   MAX_ATTEMPTS   default 3

import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { privateKeyToAccount } from "viem/accounts";
import { validateTestOutput } from "./lib/guard.mjs";
import { buildMessages } from "./lib/prompt.mjs";

// Retry network failures (connection reset, DNS); HTTP errors are returned as they are.
async function fetchRetry(input, init, tries = 4) {
  for (let i = 0; ; i++) {
    try {
      return await fetch(input, init);
    } catch (e) {
      if (i >= tries - 1) throw e;
      await new Promise((r) => setTimeout(r, 500 * 2 ** i));
    }
  }
}

const here = path.dirname(fileURLToPath(import.meta.url));
for (const f of [path.join(here, ".env"), path.join(here, "..", ".env")]) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const BASE = (process.env.BOUNTWIN_URL ?? "http://localhost:3000").replace(/\/$/, "");
const ANVIL_4 = "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a";
const account = privateKeyToAccount(process.env.AGENT_KEY ?? ANVIL_4);
const LLM_KEY = process.env.LLM_API_KEY ?? process.env.API_KEY_GROQ ?? process.env.GROQ_API_KEY;
const LLM_BASE = (process.env.LLM_BASE_URL ?? "https://api.groq.com/openai/v1").replace(/\/$/, "");
const MAX_ATTEMPTS = Number(process.env.MAX_ATTEMPTS ?? 3);
const bountyId = process.argv[2];

const log = (step, msg) => console.log(`${new Date().toISOString().slice(11, 19)}  ${step.padEnd(8)} ${msg}`);
const die = (msg) => {
  console.error(`\nagent stopped: ${msg}`);
  process.exit(1);
};
if (!bountyId) die("usage: node agent/reviewer.mjs <bountyId>");
if (!LLM_KEY) die("set API_KEY_GROQ (or LLM_API_KEY) in .env");

// ------------------------------------------------------------------ Bountwin API (cookie session)
let cookie = "";
async function bw(pathname, { method = "GET", body } = {}) {
  const res = await fetchRetry(BASE + pathname, {
    method: body !== undefined && method === "GET" ? "POST" : method,
    headers: { "content-type": "application/json", origin: BASE, ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const set = res.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error ?? `${res.status} ${pathname}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// ------------------------------------------------------------------ GitHub (live mode only)
async function gh(pathname, { method = "GET", body } = {}) {
  const res = await fetchRetry(`https://api.github.com${pathname}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "bountwin-repro-agent",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`GitHub ${method} ${pathname}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

async function readRepoLive(repo, branch) {
  const ref = await gh(`/repos/${repo}/git/ref/heads/${branch}`);
  const tree = await gh(`/repos/${repo}/git/trees/${ref.object.sha}?recursive=1`);
  const wanted = tree.tree
    .filter((t) => t.type === "blob" && t.size < 20_000 && /\.(m?[jt]sx?|json|md)$/.test(t.path) && !/node_modules|dist\//.test(t.path))
    .slice(0, 25);
  const files = {};
  for (const t of wanted) {
    const blob = await gh(`/repos/${repo}/git/blobs/${t.sha}`);
    files[t.path] = Buffer.from(blob.content, "base64").toString("utf8");
  }
  return { commit: ref.object.sha, files };
}

async function pushLive(repo, base, testPath, content, issueNo, testName, existing) {
  // Push to the repository when the agent may, otherwise to the agent's own fork (the usual open-source flow).
  const upstream = await gh(`/repos/${repo}`);
  let target = repo;
  if (!upstream.permissions?.push) {
    const fork = await gh(`/repos/${repo}/forks`, { method: "POST", body: { default_branch_only: true } });
    target = fork.full_name;
    for (let i = 0; i < 20 && !(await gh(`/repos/${target}`).catch(() => null)); i++) await new Promise((r) => setTimeout(r, 3000));
  }
  const branch = `bountwin/repro-${bountyId}`;
  const baseRef = await gh(`/repos/${repo}/git/ref/heads/${base}`);
  if (!existing) {
    await gh(`/repos/${target}/git/refs`, { method: "POST", body: { ref: `refs/heads/${branch}`, sha: baseRef.object.sha } }).catch(() =>
      gh(`/repos/${target}/git/refs/heads/${branch}`, { method: "PATCH", body: { sha: baseRef.object.sha, force: true } }),
    );
  }
  const current = await gh(`/repos/${target}/contents/${testPath}?ref=${branch}`).catch(() => null);
  await gh(`/repos/${target}/contents/${testPath}`, {
    method: "PUT",
    body: { message: `Reproduce #${issueNo}: ${testName}`, content: Buffer.from(content).toString("base64"), branch, ...(current?.sha ? { sha: current.sha } : {}) },
  });
  if (existing) return existing;
  const owner = target.split("/")[0];
  // A rerun after a crash reuses the PR that is already open for this branch.
  const [open] = await gh(`/repos/${repo}/pulls?state=open&head=${owner}:${branch}`).catch(() => []);
  if (open?.number) return open.number;
  const pr = await gh(`/repos/${repo}/pulls`, {
    method: "POST",
    body: {
      title: `Reproduce #${issueNo}: ${testName}`,
      head: target === repo ? branch : `${owner}:${branch}`,
      base,
      body: `Reproduces #${issueNo}. Adds \`${testPath}\`, which fails on \`${base}\` with the failure agreed in the Bountwin terms.`,
    },
  });
  return pr.number;
}

// ------------------------------------------------------------------ LLM
async function pickModel() {
  if (process.env.LLM_MODEL) return process.env.LLM_MODEL;
  const res = await fetchRetry(`${LLM_BASE}/models`, { headers: { Authorization: `Bearer ${LLM_KEY}` } });
  const ids = (await res.json()).data?.map((m) => m.id) ?? [];
  const prefer = ["openai/gpt-oss-120b", "llama-3.3-70b-versatile", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"];
  return prefer.find((m) => ids.includes(m)) ?? ids.find((m) => !/whisper|guard|orpheus|tts/.test(m)) ?? die("no usable chat model");
}

async function writeTest(model, ctx, feedback) {
  const messages = buildMessages(ctx, feedback);
  const res = await fetchRetry(`${LLM_BASE}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${LLM_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ model, temperature: 0.1, response_format: { type: "json_object" }, messages }),
  });
  if (!res.ok) throw new Error(`LLM ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const out = JSON.parse((await res.json()).choices[0].message.content);
  // Nothing the model wrote is pushed before it passes the guard: one file, the agreed path, no forbidden code.
  const check = validateTestOutput(out, { testPath: ctx.testPath, testName: ctx.testName });
  if (!check.ok) throw Object.assign(new Error(`safety check refused the answer: ${check.reasons.join("; ")}`), { refused: true });
  const content = check.file.content;
  return { content: content.endsWith("\n") ? content : content + "\n", reasoning: String(out.reasoning ?? "").slice(0, 300) };
}

// ------------------------------------------------------------------ run
const me0 = await bw("/api/me");
const live = me0.mode === "live";
log("identity", `wallet ${account.address} · GitHub mode ${me0.mode}`);
if (live) {
  if (!process.env.GITHUB_TOKEN) die("live GitHub needs GITHUB_TOKEN for the agent's own GitHub account");
  await bw("/api/auth/token", { body: { token: process.env.GITHUB_TOKEN } });
} else {
  await bw("/api/auth/demo", { body: { as: "agent" } });
}
let me = (await bw("/api/me")).user;
log("sign-in", `signed in as @${me.login}`);
if (me.wallet?.toLowerCase() !== account.address.toLowerCase()) {
  const { message } = await bw("/api/wallet/challenge", { body: { address: account.address } });
  await bw("/api/wallet/verify", { body: { message, signature: await account.signMessage({ message }) } });
  me = (await bw("/api/me")).user;
  log("wallet", `linked ${account.address} to @${me.login} with a one-time signature`);
}

let bounty = await bw(`/api/bounties/${bountyId}`);
if (bounty.payoutMode !== "proof" || !bounty.proofSpec) die("this bounty pays on maintainer approval, not on CI proof");
if (bounty.reviewer.login.toLowerCase() !== me.login.toLowerCase()) die(`the terms name @${bounty.reviewer.login} as reviewer, not @${me.login}`);
if (bounty.reviewer.address.toLowerCase() !== account.address.toLowerCase()) die(`the terms pay ${bounty.reviewer.address}, not this agent's wallet ${account.address}`);

// Terms: the agent accepts only work it can do (a test spec) paid to its own wallet, then waits for funding.
if (bounty.status === "draft") {
  if (!bounty.reviewer.accepted) {
    await bw(`/api/bounties/${bountyId}/accept`, { body: { version: bounty.version } });
    log("terms", `accepted terms v${bounty.version}: ${Number(bounty.reviewer.amount) / 1e6} tUSD8 for reproducing the bug, paid to ${account.address}`);
  }
  log("wait", "waiting for the maintainer to fund the escrow");
  for (let i = 0; bounty.status === "draft"; i++) {
    if (i > 360) die("not funded after 30 minutes");
    await new Promise((r) => setTimeout(r, 5_000));
    bounty = await bw(`/api/bounties/${bountyId}`);
  }
  log("funded", `escrow holds ${Number(bounty.totals.funded) / 1e6} tUSD8 (tx ${bounty.fundingTx ?? "confirmed"})`);
}
if (bounty.reviewer.share !== "locked") die(`the reviewer share is ${bounty.reviewer.share}, nothing to claim`);
const spec = bounty.proofSpec;
log("bounty", `${bounty.repo.fullName}#${bounty.issue.number} · reviewer share ${Number(bounty.reviewer.amount) / 1e6} tUSD8 · test "${spec.testName}"`);

const repoState = live
  ? await readRepoLive(bounty.repo.fullName, bounty.baseBranch)
  : await bw("/api/dev/fixture", { body: { action: "files", bountyId } });
// The issue text is read as untrusted data: it reaches the model only inside an <untrusted_issue> block.
const issueBody = live
  ? ((await gh(`/repos/${bounty.repo.fullName}/issues/${bounty.issue.number}`).catch(() => null))?.body ?? "")
  : (repoState.issue?.body ?? "");
log("read", `${Object.keys(repoState.files).length} files at ${repoState.commit.slice(0, 7)}`);

const model = await pickModel();
const ctx = {
  repo: bounty.repo.fullName, base: bounty.baseBranch, issueNo: bounty.issue.number, issueTitle: bounty.issue.title, issueBody,
  criteria: bounty.acceptanceCriteria, testPath: spec.testPath, testName: spec.testName, expectedFailure: spec.expectedFailure, files: repoState.files,
};

let feedback = null;
let pr = null;
for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
  log("think", `attempt ${attempt}/${MAX_ATTEMPTS} · ${model}`);
  let test;
  try {
    test = await writeTest(model, ctx, feedback);
  } catch (e) {
    feedback = e.message;
    log(e.refused ? "refuse" : "think", e.refused ? `${feedback}. Nothing was pushed.` : `no usable answer: ${feedback}`);
    continue;
  }
  log("write", `${spec.testPath} (${test.content.split("\n").length} lines) · ${test.reasoning}`);

  const update = pr !== null;
  if (live) pr = await pushLive(bounty.repo.fullName, bounty.baseBranch, spec.testPath, test.content, bounty.issue.number, spec.testName, pr);
  else pr = (await bw("/api/dev/fixture", { body: update ? { action: "updateRepro", bountyId, number: pr, content: test.content } : { action: "openRepro", bountyId, content: test.content } })).number;
  log("push", update ? `pushed a new commit to PR #${pr}` : `PR #${pr} opened by @${me.login}`);

  // Live GitHub: CI needs a moment; the server answers 409 until the bountwin-verify check has reported.
  for (let wait = 0; ; wait++) {
    try {
      const r = await bw(`/api/bounties/${bountyId}/repro`, { body: { number: pr } });
      log("proof", `CI: "${spec.testName}" fails with "${r.report.message.replace(/\s+/g, " ").trim()}" on ${r.report.commit.slice(0, 7)} (${r.report.runner})`);
      log("attest", `evidence ${r.evidenceHash.slice(0, 10)}… signed by the bounty's attestor`);
      if (r.proof?.relay_tx) log("paid", `reviewer payout relayed: ${r.proof.relay_tx}`);
      else if (r.proof?.relay_error) log("paid", `relay failed (${r.proof.relay_error}); the signed proof can be submitted from the bounty page`);
      console.log(`\nDone. ${BASE}/app/bounties/${bountyId}`);
      process.exit(0);
    } catch (e) {
      if (e.status >= 500 && wait < 40) {
        log("wait", `the server failed (${e.message}); trying again`);
        await new Promise((r) => setTimeout(r, 5_000));
        continue;
      }
      if (e.status === 409 && /CI has not reported/.test(e.message) && wait < 40) {
        if (wait === 0) log("wait", "waiting for the bountwin-verify check on GitHub");
        await new Promise((r) => setTimeout(r, 15_000));
        continue;
      }
      if (e.status === 400) {
        feedback = e.message;
        log("reject", feedback);
        break;
      }
      throw e;
    }
  }
}
die(`no accepted reproduction after ${MAX_ATTEMPTS} attempts`);
