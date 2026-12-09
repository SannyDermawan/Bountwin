// Pay on CI proof against REAL GitHub and the hosted Bountwin (live GitHub mode) on QDay Aevum.
// Three independent GitHub accounts and three wallets:
//   maintainer  MAINTAINER_GITHUB_TOKEN + DEPLOYER_KEY   owns the repo, opens the issue, funds, merges
//   reviewer    AGENT_GITHUB_TOKEN      + AGENT_KEY      the reference AI agent (agent/reviewer.mjs), its own process
//   developer   DEVELOPER_GITHUB_TOKEN  + DEVELOPER_KEY  forks the repo and opens the fix
// Values come from the environment, then the repository's root .env (never printed).
//
//   node scripts/live-flow.mjs                 full run: issue, bounty, agent, fix, merge, payouts
//   node scripts/live-flow.mjs --bounty bwXXXX  resume an existing bounty
//   --scenario tax   a second real bug (tax rounded down); the maintainer adds src/tax.js to the repo first
//   --budget         fund from the maintainer's BountwinBudget: deposit, allow the keeper, the keeper funds,
//                    and at the end revoke the keeper (BUDGET_KEEPER_ADDRESS must be the server's keeper)
//   --agent          name the reviewer's ERC-8004 identity (AGENT_ERC8004_ID) in the terms and rate it after
//                    it is paid (giveFeedback from the maintainer's wallet)
//   Evidence (every tx hash, PR and run) is written to deployments/proof-<bounty>.json.
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, defineChain, domainSeparator, http, parseAbi, parseSignature, BaseError, ContractFunctionRevertedError } from "viem";
import { privateKeyToAccount } from "viem/accounts";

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
for (const line of readFileSync(path.join(here, "..", "..", ".env"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const need = (k) => process.env[k] || (console.error(`Missing ${k} in .env`), process.exit(1));

const BASE = (process.env.BOUNTWIN_URL ?? "https://bountwin.vercel.app").replace(/\/$/, "");
const REPO = process.env.DEMO_REPO ?? "SannyDermawan/ledger-kit";
const TOTAL = process.env.TOTAL ?? "1";
const flag = (f) => process.argv.includes(f);
const arg = (f) => (flag(f) ? process.argv[process.argv.indexOf(f) + 1] : null);
const BUDGET = flag("--budget");
const AGENT_ID = flag("--agent") ? need("AGENT_ERC8004_ID") : null;

const TAX_BUGGY = `import { MINOR_UNITS } from "./invoice.js";

/** Tax on a net amount, in the invoice currency. */
export function taxAmount(net, ratePercent, currency) {
  const digits = MINOR_UNITS[currency] ?? 2;
  const f = 10 ** digits;
  // Truncates instead of rounding, so the tax is one unit short half of the time.
  return Math.floor(((net * ratePercent) / 100) * f) / f;
}
`;

const SCENARIOS = {
  invoice: {
    issueTitle: "Invoice totals drift by one unit with zero-decimal currencies",
    issueBody: [
      "`invoiceTotal` rounds every line before adding them up. For currencies without a minor unit (JPY, KRW) the total drifts by one unit.",
      "",
      "**Example.** Three lines of ¥333.40 should total ¥1,000 (¥1,000.20 rounded once). `invoiceTotal` returns ¥999.",
      "",
      "**Expected.** Add the exact line amounts first, then round once in the invoice currency.",
    ],
    title: "JPY invoice totals drift by one yen",
    criteria: "Invoice totals in zero-decimal currencies equal the rounded sum of the exact line amounts.",
    spec: { testPath: "tests/invoice-jpy.test.js", testName: "JPY total rounds once, not per line", expectedFailure: "999 !== 1000" },
    fixFile: "src/invoice.js",
    fix: (src) =>
      src
        .replace("// Each line is rounded before summing, so zero-decimal currencies can drift by a unit.", "// Add the exact amounts first, then round once in the invoice currency.")
        .replace("return lines.reduce((sum, line) => sum + round(line.qty * line.unitPrice, digits), 0);", "return round(lines.reduce((sum, line) => sum + line.qty * line.unitPrice, 0), digits);"),
    prTitle: "Round invoice totals once for zero-decimal currencies",
    prBody: "Adds the exact line amounts first, then rounds once in the invoice currency.",
    setup: null,
  },
  tax: {
    issueTitle: "Tax is rounded down instead of to the nearest unit",
    issueBody: [
      "`taxAmount` truncates. For JPY, 10% tax on ¥1,005 is ¥100.50, which should round to ¥101; `taxAmount` returns ¥100.",
      "",
      "**Expected.** Round the tax to the nearest unit of the invoice currency, like the totals.",
    ],
    title: "Tax is one yen short on half the invoices",
    criteria: "taxAmount rounds to the nearest minor unit of the invoice currency (half up), for zero-decimal currencies too.",
    spec: { testPath: "tests/tax-rounding.test.js", testName: "JPY tax rounds to the nearest yen", expectedFailure: "100 !== 101" },
    fixFile: "src/tax.js",
    fix: (src) =>
      src
        .replace('import { MINOR_UNITS } from "./invoice.js";', 'import { MINOR_UNITS, round } from "./invoice.js";')
        .replace("  const f = 10 ** digits;\n  // Truncates instead of rounding, so the tax is one unit short half of the time.\n  return Math.floor(((net * ratePercent) / 100) * f) / f;", "  return round((net * ratePercent) / 100, digits);"),
    prTitle: "Round tax to the nearest unit",
    prBody: "Rounds the tax with the same helper as the totals instead of truncating it.",
    // The library gains tax support (with the bug) on main before the issue is filed.
    setup: async () => {
      const exists = await gh(tok.maintainer, `/repos/${REPO}/contents/src/tax.js?ref=main`).catch(() => null);
      if (exists) return;
      await gh(tok.maintainer, `/repos/${REPO}/contents/src/tax.js`, {
        method: "PUT",
        body: { message: "Add taxAmount for invoice tax lines", content: Buffer.from(TAX_BUGGY).toString("base64"), branch: "main" },
      });
      log("maintainer", "added src/tax.js (taxAmount) to main");
      // Wait for CI on main to finish so the agent reads a settled default branch.
      await sleep(5000);
    },
  },
};
const SC = SCENARIOS[arg("--scenario") ?? "invoice"];
if (!SC) throw new Error(`Unknown scenario; use one of ${Object.keys(SCENARIOS).join(", ")}`);
const ISSUE_TITLE = SC.issueTitle;
const SPEC = SC.spec;
const EVIDENCE = {};
const note = (k, v) => {
  EVIDENCE[k] = v;
  writeFileSync(path.join(here, "..", "..", "deployments", `proof-${id ?? "pending"}.json`), JSON.stringify(EVIDENCE, null, 2) + "\n");
};
const tok = { maintainer: need("MAINTAINER_GITHUB_TOKEN"), developer: need("DEVELOPER_GITHUB_TOKEN"), agent: need("AGENT_GITHUB_TOKEN") };
const acct = { maintainer: privateKeyToAccount(need("DEPLOYER_KEY")), developer: privateKeyToAccount(need("DEVELOPER_KEY")), agent: privateKeyToAccount(need("AGENT_KEY")) };
const resume = process.argv.includes("--bounty") ? process.argv[process.argv.indexOf("--bounty") + 1] : null;
const log = (who, msg) => console.log(`${new Date().toISOString().slice(11, 19)}  ${who.padEnd(10)} ${msg}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ GitHub
async function gh(token, p, { method = "GET", body } = {}) {
  const res = await fetchRetry(`https://api.github.com${p}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "bountwin-live-flow", ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(`GitHub ${method} ${p}: ${res.status} ${data.message ?? ""}`), { status: res.status });
  return data;
}

/** Fork pull requests from new accounts wait for a maintainer to approve their workflow runs, as on any public repo. */
async function approveRuns() {
  const { workflow_runs = [] } = await gh(tok.maintainer, `/repos/${REPO}/actions/runs?status=action_required&per_page=20`).catch(() => ({}));
  for (const r of workflow_runs) {
    await gh(tok.maintainer, `/repos/${REPO}/actions/runs/${r.id}/approve`, { method: "POST" }).catch(() => {});
    log("maintainer", `approved CI run "${r.name}" for ${r.head_repository?.full_name ?? "a fork"} @ ${r.head_sha.slice(0, 7)}`);
  }
}

// ------------------------------------------------------------------ Bountwin
function session() {
  let cookie = "";
  const api = async (p, { body } = {}, attempt = 0) => {
    const res = await fetchRetry(BASE + p, {
      method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", origin: BASE, ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.getSetCookie?.() ?? [];
    if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
    const data = await res.json().catch(() => ({}));
    // Reads are safe to repeat: retry a server error (for example a dropped database connection) a few times.
    if (res.status >= 500 && body === undefined && attempt < 4) {
      await sleep(1500 * (attempt + 1));
      return api(p, { body }, attempt + 1);
    }
    if (!res.ok) throw Object.assign(new Error(`${p}: ${data.error ?? res.status}`), { status: res.status });
    return data;
  };
  return api;
}

async function signIn(role) {
  const api = session();
  const { login } = await api("/api/auth/token", { body: { token: tok[role] } });
  const me = (await api("/api/me")).user;
  if (me.wallet?.toLowerCase() !== acct[role].address.toLowerCase()) {
    const { message } = await api("/api/wallet/challenge", { body: { address: acct[role].address } });
    await api("/api/wallet/verify", { body: { message, signature: await acct[role].signMessage({ message }) } });
  }
  log(role, `signed in to Bountwin as @${login}, wallet ${acct[role].address.slice(0, 6)}…${acct[role].address.slice(-4)}`);
  return { api, login };
}

// ------------------------------------------------------------------ 0. identities and repository
const who = {};
for (const role of ["maintainer", "developer", "agent"]) who[role] = (await gh(tok[role], "/user")).login;
if (new Set(Object.values(who).map((x) => x.toLowerCase())).size !== 3) throw new Error(`Three different GitHub accounts are needed: ${JSON.stringify(who)}`);
log("github", `maintainer @${who.maintainer} · developer @${who.developer} · AI agent @${who.agent}`);

const repo = await gh(tok.maintainer, `/repos/${REPO}`);
if (!repo.permissions?.admin) throw new Error(`@${who.maintainer} must be an admin of ${REPO}`);
const main = await gh(tok.maintainer, `/repos/${REPO}/git/ref/heads/main`).catch(() => null);
if (!main) throw new Error(`${REPO} has no main branch yet. Push examples/demo-repo to it first.`);

const maya = await signIn("maintainer");
const dev = await signIn("developer");
let id = resume;
let issueNo;

// ------------------------------------------------------------------ chain clients (QDay Aevum)
const cfg = await (await fetchRetry(`${BASE}/api/attestor`)).json();
const RPC = "https://rpc-test.qday.info";
const chainDef = defineChain({ id: cfg.chainId, name: "QDay Aevum", nativeCurrency: { name: "tQDAY", symbol: "tQDAY", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const pub = createPublicClient({ chain: chainDef, transport: http(RPC) });
const mayaWallet = createWalletClient({ account: acct.maintainer, chain: chainDef, transport: http(RPC) });
const X = (h) => `https://explorer-test.qday.info/tx/${h}`;
const budgetAbi = parseAbi([
  "struct Session { uint128 capPerPeriod; uint128 maxPerBounty; uint128 spentInPeriod; uint64 periodSeconds; uint64 periodStart; uint64 expiresAt; uint64 maxBountyDuration; address attestor; bool revoked; }",
  "struct Terms { bytes32 termsHash; address developer; address reviewer; address attestor; uint256 total; uint16 reviewerBps; uint64 expiresAt; }",
  "function balanceOf(address) view returns (uint256)",
  "function sessionOf(address owner, address key) view returns (Session)",
  "function depositWithPermit(uint256 amount, uint256 deadline, uint8 v, bytes32 r, bytes32 s)",
  "function setSession(address key, uint128 capPerPeriod, uint128 maxPerBounty, uint64 periodSeconds, uint64 expiresAt, uint64 maxBountyDuration, address attestor)",
  "function revokeSession(address key)",
  "function fundBounty(address owner, bytes32 id, Terms t)",
  "error SessionIsRevoked()",
]);
const tokenAbi = parseAbi(["function name() view returns (string)", "function nonces(address) view returns (uint256)", "function DOMAIN_SEPARATOR() view returns (bytes32)", "function balanceOf(address) view returns (uint256)"]);
const TOKEN = "0x456569838f1d43009A91ebA4263147Afd7233483";

async function permit(spender, value) {
  const [name, nonce, sep] = await Promise.all(["name", "nonces", "DOMAIN_SEPARATOR"].map((f) => pub.readContract({ address: TOKEN, abi: tokenAbi, functionName: f, args: f === "nonces" ? [acct.maintainer.address] : [] })));
  const version = ["2", "1"].find((ver) => domainSeparator({ domain: { name, version: ver, chainId: cfg.chainId, verifyingContract: TOKEN } }) === sep);
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
  const sig = parseSignature(
    await acct.maintainer.signTypedData({
      domain: { name, version, chainId: cfg.chainId, verifyingContract: TOKEN },
      types: { Permit: [{ name: "owner", type: "address" }, { name: "spender", type: "address" }, { name: "value", type: "uint256" }, { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" }] },
      primaryType: "Permit",
      message: { owner: acct.maintainer.address, spender, value, nonce, deadline },
    }),
  );
  return { deadline, v: Number(sig.v ?? BigInt(sig.yParity + 27)), r: sig.r, s: sig.s };
}
async function send(label, args) {
  const hash = await mayaWallet.writeContract({ ...args, type: "legacy" });
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`${label} reverted: ${hash}`);
  log("maintainer", `${label}: ${X(hash)}`);
  return hash;
}

// ------------------------------------------------------------------ 0b. the maintainer's budget (--budget)
const units = BigInt(Math.round(Number(TOTAL) * 1e6));
if (BUDGET && !resume) {
  if (!cfg.budget || !cfg.keeper) throw new Error("The server reports no budget or keeper; start it with BUDGET_KEEPER_KEY");
  const bal = await pub.readContract({ address: cfg.budget, abi: budgetAbi, functionName: "balanceOf", args: [acct.maintainer.address] });
  if (bal < units) {
    const need_ = units - bal;
    const p = await permit(cfg.budget, need_);
    EVIDENCE.deposit = await send(`deposited ${Number(need_) / 1e6} tUSD8 into the budget with one permit signature`, {
      address: cfg.budget, abi: budgetAbi, functionName: "depositWithPermit", args: [need_, p.deadline, p.v, p.r, p.s],
    });
  }
  const s = await pub.readContract({ address: cfg.budget, abi: budgetAbi, functionName: "sessionOf", args: [acct.maintainer.address, cfg.keeper] });
  if (s.expiresAt === 0n || s.revoked || BigInt(Math.floor(Date.now() / 1000)) >= s.expiresAt) {
    const now = BigInt(Math.floor(Date.now() / 1000));
    EVIDENCE.setSession = await send("allowed the keeper: 20 tUSD8 per 30 days, 5 per bounty, valid 30 days", {
      address: cfg.budget, abi: budgetAbi, functionName: "setSession",
      args: [cfg.keeper, 20_000_000n, 5_000_000n, 30n * 86400n, now + 30n * 86400n, 30n * 86400n, cfg.attestor],
    });
  }
}

if (!id) {
  if (SC.setup) await SC.setup();
  // ---------------------------------------------------------------- 1. the issue
  const open = await gh(tok.maintainer, `/repos/${REPO}/issues?state=open&creator=${who.maintainer}&per_page=50`);
  const existing = open.find((i) => i.title === ISSUE_TITLE && !i.pull_request);
  issueNo = existing?.number ?? (await gh(tok.maintainer, `/repos/${REPO}/issues`, {
    method: "POST",
    body: {
      title: ISSUE_TITLE,
      body: [
        ...SC.issueBody,
        "",
        "There is a bounty for this on Bountwin: 20% to whoever proves the bug with a failing test, 80% to the fix. Both are paid by an escrow on QDay Aevum when CI shows the result.",
      ].join("\n"),
    },
  })).number;
  log("maintainer", `issue #${issueNo}: https://github.com/${REPO}/issues/${issueNo}`);

  // ---------------------------------------------------------------- 2. the bounty
  ({ id } = await maya.api("/api/bounties", {
    body: {
      repo: REPO, issueNo, title: SC.title,
      acceptanceCriteria: SC.criteria,
      baseBranch: "main", developerLogin: dev.login, developerAddress: acct.developer.address,
      reviewerLogin: who.agent, reviewerAddress: acct.agent.address, total: TOTAL, reviewerPercent: "20",
      expiresAt: Math.floor(Date.now() / 1000) + 7 * 86400, payoutMode: "proof", ...SPEC,
      ...(BUDGET ? { fundingSource: "budget" } : {}),
      ...(AGENT_ID !== null ? { reviewerAgentId: AGENT_ID, minReviewerFeedback: 0 } : {}),
    },
  }));
  log("maintainer", `bounty ${BASE}/app/bounties/${id} · ${TOTAL} tUSD8 · pays on CI proof${BUDGET ? " · funds from the budget" : ""}${AGENT_ID !== null ? ` · reviewer must own ERC-8004 agent #${AGENT_ID}` : ""}`);
  note("issue", `https://github.com/${REPO}/issues/${issueNo}`);
}

let v = await maya.api(`/api/bounties/${id}`);
issueNo = v.issue.number;

// ------------------------------------------------------------------ 3. the AI agent, as its own process
let agentDone = Promise.resolve(0);
if (v.reviewer.share !== "paid" && !(v.proofs ?? []).some((p) => p.kind === "repro" && p.status === "verified")) {
  const agent = spawn(process.execPath, [path.join(here, "..", "..", "agent", "reviewer.mjs"), id], {
    env: { ...process.env, BOUNTWIN_URL: BASE, GITHUB_TOKEN: tok.agent, AGENT_KEY: process.env.AGENT_KEY },
    stdio: ["ignore", "pipe", "pipe"],
  });
  agentDone = new Promise((resolve) => agent.on("exit", resolve));
  agent.stdout.on("data", (d) => String(d).split("\n").filter(Boolean).forEach((l) => console.log(`         agent | ${l}`)));
  agent.stderr.on("data", (d) => process.stderr.write(`         agent ! ${d}`));
}

// ------------------------------------------------------------------ 4. developer accepts, maintainer funds
if (v.status === "draft") {
  if (!v.developer.accepted) {
    await dev.api(`/api/bounties/${id}/accept`, { body: { version: v.version } });
    log("developer", `accepted terms v${v.version}`);
  }
  for (let i = 0; !(v.developer.accepted && v.reviewer.accepted); i++) {
    if (i > 90) throw new Error("the agent did not accept the terms");
    await sleep(2000);
    v = await maya.api(`/api/bounties/${id}`);
  }
}
if (v.status === "draft" && BUDGET) {
  // Nobody signs here: the server's keeper funds the bounty from the budget once both have accepted.
  for (let i = 0; (v = await maya.api(`/api/bounties/${id}`)).status === "draft"; i++) {
    if (v.funding.budgetError) throw new Error(`the keeper could not fund: ${v.funding.budgetError}`);
    if (i > 60) throw new Error("the keeper did not fund the bounty");
    await sleep(3000);
  }
  const fund = v.txs.find((t) => t.kind === "fund");
  note("keeperFund", fund?.hash);
  log("keeper", `funded ${TOTAL} tUSD8 from the maintainer's budget, no signature from the maintainer: ${X(fund?.hash)}`);
}
if (v.status === "draft") {
  const args = await maya.api(`/api/bounties/${id}/fund`, { body: { version: v.version } });
  const wallet = mayaWallet;
  const escrowAbi = parseAbi([
    "struct Terms { bytes32 termsHash; address developer; address reviewer; address attestor; uint256 total; uint16 reviewerBps; uint64 expiresAt; }",
    "function token() view returns (address)",
    "function fundWithPermit(bytes32 id, Terms t, uint256 deadline, uint8 v, bytes32 r, bytes32 s)",
  ]);
  const token = await pub.readContract({ address: cfg.escrow, abi: escrowAbi, functionName: "token" });
  const [name, nonce, sep] = await Promise.all(["name", "nonces", "DOMAIN_SEPARATOR"].map((f) => pub.readContract({ address: token, abi: tokenAbi, functionName: f, args: f === "nonces" ? [acct.maintainer.address] : [] })));
  const version = ["2", "1"].find((ver) => domainSeparator({ domain: { name, version: ver, chainId: cfg.chainId, verifyingContract: token } }) === sep);
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
  const sig = parseSignature(
    await acct.maintainer.signTypedData({
      domain: { name, version, chainId: cfg.chainId, verifyingContract: token },
      types: { Permit: [{ name: "owner", type: "address" }, { name: "spender", type: "address" }, { name: "value", type: "uint256" }, { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" }] },
      primaryType: "Permit",
      message: { owner: acct.maintainer.address, spender: cfg.escrow, value: BigInt(args.total), nonce, deadline },
    }),
  );
  const terms = { termsHash: args.termsHash, developer: args.developer, reviewer: args.reviewer, attestor: args.attestor, total: BigInt(args.total), reviewerBps: args.reviewerBps, expiresAt: BigInt(args.expiresAt) };
  const fundTx = await wallet.writeContract({
    address: cfg.escrow, abi: escrowAbi, functionName: "fundWithPermit",
    args: [args.fundingId, terms, deadline, Number(sig.v ?? BigInt(sig.yParity + 27)), sig.r, sig.s], type: "legacy",
  });
  await maya.api(`/api/bounties/${id}/tx`, { body: { kind: "fund", hash: fundTx } });
  await pub.waitForTransactionReceipt({ hash: fundTx });
  log("maintainer", `funded ${TOTAL} tUSD8 with one permit signature: https://explorer-test.qday.info/tx/${fundTx}`);
  v = await maya.api(`/api/bounties/${id}`);
}

// ------------------------------------------------------------------ 5. the agent proves the bug on real CI
let exited = null;
agentDone.then((c) => (exited = c));
for (let i = 0; exited === null; i++) {
  await approveRuns();
  await sleep(10_000);
  if (i > 90) throw new Error("the agent did not finish in 15 minutes");
}
if (exited !== 0) throw new Error(`the agent exited with ${exited}`);
for (let i = 0; (v = await maya.api(`/api/bounties/${id}`)).reviewer.share !== "paid"; i++) {
  if (i > 40) throw new Error("the reviewer payout was not confirmed");
  await sleep(5000);
}
const repro = v.proofs.find((p) => p.kind === "repro");
log("escrow", `AI agent paid ${Number(v.reviewer.amount) / 1e6} tUSD8 for PR #${repro.prNumber}: https://explorer-test.qday.info/tx/${v.reviewer.payoutTx}`);
note("reproPr", repro.prUrl);
note("reproRun", repro.runUrl);
note("reviewerPayout", v.reviewer.payoutTx);

// ------------------------------------------------------------------ 5b. the maintainer rates the agent (--agent)
if (AGENT_ID !== null && v.reviewerAgent && !v.reviewerAgent.ratedByMaintainer) {
  const repAbi = parseAbi(["function giveFeedback(uint256 agentId, int128 value, uint8 valueDecimals, string tag1, string tag2, string endpoint, string feedbackURI, bytes32 feedbackHash)"]);
  const hash = await send(`rated ERC-8004 agent #${AGENT_ID} 95/100 for this bounty`, {
    address: v.reviewerAgent.reputation, abi: repAbi, functionName: "giveFeedback",
    args: [BigInt(AGENT_ID), 95n, 0, "bountwin-review", `bountwin:${cfg.chainId}:${id}`, "", "", repro.evidenceHash],
  });
  note("giveFeedback", hash);
}

// ------------------------------------------------------------------ 6. developer forks, fixes (keeping the agent's test), links
if (!v.pr) {
  const reproPull = await gh(tok.developer, `/repos/${REPO}/pulls/${repro.prNumber}`);
  const testFile = await gh(tok.developer, `/repos/${reproPull.head.repo.full_name}/contents/${SPEC.testPath}?ref=${reproPull.head.sha}`);
  const source = Buffer.from((await gh(tok.developer, `/repos/${REPO}/contents/${SC.fixFile}?ref=main`)).content, "base64").toString("utf8");
  const fixed = SC.fix(source);
  if (fixed === source) throw new Error(`${SC.fixFile} changed upstream; update the fix in this script`);

  const fork = (await gh(tok.developer, `/repos/${REPO}/forks`, { method: "POST", body: { default_branch_only: true } })).full_name;
  for (let i = 0; i < 20 && !(await gh(tok.developer, `/repos/${fork}/git/ref/heads/main`).catch(() => null)); i++) await sleep(3000);
  const baseSha = (await gh(tok.developer, `/repos/${REPO}/git/ref/heads/main`)).object.sha;
  const baseTree = (await gh(tok.developer, `/repos/${REPO}/git/commits/${baseSha}`)).tree.sha;
  const blob = async (content, encoding) => (await gh(tok.developer, `/repos/${fork}/git/blobs`, { method: "POST", body: { content, encoding } })).sha;
  const tree = await gh(tok.developer, `/repos/${fork}/git/trees`, {
    method: "POST",
    body: {
      base_tree: baseTree,
      tree: [
        { path: SC.fixFile, mode: "100644", type: "blob", sha: await blob(fixed, "utf-8") },
        { path: SPEC.testPath, mode: "100644", type: "blob", sha: await blob(testFile.content.replace(/\n/g, ""), "base64") },
      ],
    },
  });
  const commit = await gh(tok.developer, `/repos/${fork}/git/commits`, {
    method: "POST",
    body: { message: `${SC.prTitle} (fixes #${issueNo})\n\nKeeps ${SPEC.testPath} from the reproduction unchanged.`, tree: tree.sha, parents: [baseSha] },
  });
  const branch = `fix-${id}`;
  await gh(tok.developer, `/repos/${fork}/git/refs`, { method: "POST", body: { ref: `refs/heads/${branch}`, sha: commit.sha } }).catch(() =>
    gh(tok.developer, `/repos/${fork}/git/refs/heads/${branch}`, { method: "PATCH", body: { sha: commit.sha, force: true } }),
  );
  const pull = await gh(tok.developer, `/repos/${REPO}/pulls`, {
    method: "POST",
    body: {
      title: SC.prTitle,
      head: `${fork.split("/")[0]}:${branch}`,
      base: "main",
      body: `Fixes #${issueNo}\n\n${SC.prBody} Keeps \`${SPEC.testPath}\` from #${repro.prNumber} byte for byte, so the test that proved the bug now passes.`,
    },
  });
  await dev.api(`/api/bounties/${id}/pr`, { body: { number: pull.number } });
  log("developer", `opened and linked fix PR #${pull.number}: ${pull.html_url}`);
  v = await maya.api(`/api/bounties/${id}`);
}

// ------------------------------------------------------------------ 7. maintainer merges once CI on the PR is green
if (!v.pr.mergedAt) {
  for (let i = 0; ; i++) {
    await approveRuns();
    const pull = await gh(tok.maintainer, `/repos/${REPO}/pulls/${v.pr.number}`);
    const { check_runs = [] } = await gh(tok.maintainer, `/repos/${REPO}/commits/${pull.head.sha}/check-runs?check_name=bountwin-verify`);
    const done = check_runs.find((c) => c.status === "completed");
    if (done) {
      log("github", `bountwin-verify on PR #${v.pr.number}: ${done.conclusion}`);
      break;
    }
    if (i > 60) throw new Error("CI did not report on the fix PR");
    await sleep(10_000);
  }
  const merged = await gh(tok.maintainer, `/repos/${REPO}/pulls/${v.pr.number}/merge`, { method: "PUT", body: { merge_method: "merge" } });
  log("maintainer", `merged PR #${v.pr.number} as ${merged.sha.slice(0, 7)}`);
}

// ------------------------------------------------------------------ 8. CI on the merge commit, attestation, payout
for (let i = 0; (v = await maya.api(`/api/bounties/${id}`)).developer.share !== "paid"; i++) {
  const fix = v.proofs.find((p) => p.kind === "fix");
  if (fix?.status === "rejected") throw new Error(`fix rejected: ${fix.message}`);
  if (i > 60) throw new Error("the developer payout was not confirmed");
  await sleep(10_000);
}
for (let i = 0; !v.developer.payoutTx && i < 10; i++) {
  await sleep(5000);
  v = await maya.api(`/api/bounties/${id}`);
}
log("escrow", `developer paid ${Number(v.developer.amount) / 1e6} tUSD8: https://explorer-test.qday.info/tx/${v.developer.payoutTx}`);
log("result", `${v.phase}: paid ${Number(v.totals.paid) / 1e6} of ${Number(v.totals.funded) / 1e6} tUSD8`);
const fixProof = v.proofs.find((p) => p.kind === "fix");
note("fixPr", fixProof?.prUrl);
note("fixRun", fixProof?.runUrl);
note("developerPayout", v.developer.payoutTx);
note("bounty", `${BASE.replace(/^http:\/\/localhost:\d+/, "https://bountwin.vercel.app")}/app/bounties/${id}`);

// ------------------------------------------------------------------ 9. revoke the keeper (--budget)
if (BUDGET) {
  note("revoke", await send("revoked the keeper in one transaction", { address: cfg.budget, abi: budgetAbi, functionName: "revokeSession", args: [cfg.keeper] }));
  // What the keeper would get now: the contract refuses (shown by simulation; nothing is sent).
  try {
    await pub.simulateContract({
      address: cfg.budget, abi: budgetAbi, functionName: "fundBounty", account: cfg.keeper,
      args: [acct.maintainer.address, `0x${"ab".repeat(32)}`, { termsHash: `0x${"cd".repeat(32)}`, developer: acct.developer.address, reviewer: acct.agent.address, attestor: cfg.attestor, total: 100000n, reviewerBps: 2000, expiresAt: BigInt(Math.floor(Date.now() / 1000) + 86400) }],
    });
    throw new Error("fundBounty after revoke did not revert");
  } catch (e) {
    const name = e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError)?.data?.errorName : null;
    if (name !== "SessionIsRevoked") throw e;
    log("budget", "fundBounty by the keeper after the revoke reverts with SessionIsRevoked");
    note("fundAfterRevoke", "reverts with SessionIsRevoked (simulated)");
  }
}
console.log(`\nIssue   https://github.com/${REPO}/issues/${issueNo}\nBounty  ${BASE}/app/bounties/${id}`);
