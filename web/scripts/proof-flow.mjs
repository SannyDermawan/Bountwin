// End-to-end "pay on CI proof" run against a Bountwin server in fixture-GitHub mode (local Anvil or Aevum).
// Three independent parties: the maintainer and the developer are driven here with their own wallets,
// the reviewer is the reference AI agent running as its own process (agent/reviewer.mjs) with its own wallet.
//
//   node scripts/proof-flow.mjs                      local Anvil defaults
//   TOTAL=1 MAINTAINER_KEY=… DEVELOPER_KEY=… AGENT_KEY=… node scripts/proof-flow.mjs   (Aevum rehearsal)
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, defineChain, domainSeparator, http, parseAbi, parseSignature } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BOUNTWIN_URL ?? "http://localhost:3000").replace(/\/$/, "");
const TOTAL = process.env.TOTAL ?? "100";
const keys = {
  maintainer: process.env.MAINTAINER_KEY ?? "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  developer: process.env.DEVELOPER_KEY ?? "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  agent: process.env.AGENT_KEY ?? "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a",
};
const acct = Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, privateKeyToAccount(v)]));
const log = (who, msg) => console.log(`${new Date().toISOString().slice(11, 19)}  ${who.padEnd(10)} ${msg}`);

function session() {
  let cookie = "";
  return async (p, { method = "GET", body } = {}) => {
    const res = await fetch(BASE + p, {
      method: body !== undefined && method === "GET" ? "POST" : method,
      headers: { "content-type": "application/json", origin: BASE, ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.getSetCookie?.() ?? [];
    if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${p}: ${data.error ?? res.status}`);
    return data;
  };
}

async function signIn(as, account) {
  const api = session();
  await api("/api/auth/demo", { body: { as } });
  const me = (await api("/api/me")).user;
  if (me.wallet?.toLowerCase() !== account.address.toLowerCase()) {
    const { message } = await api("/api/wallet/challenge", { body: { address: account.address } });
    await api("/api/wallet/verify", { body: { message, signature: await account.signMessage({ message }) } });
  }
  return api;
}

const maya = await signIn("maintainer", acct.maintainer);
const andi = await signIn("developer", acct.developer);
const { attestor } = await maya("/api/attestor");
log("server", `attestor ${attestor}`);

// 1. Maintainer: a fresh issue and a bounty that pays on CI proof.
const { number: issueNo } = await maya("/api/dev/fixture", { body: { action: "newIssue", title: "Invoice totals drift by one unit with zero-decimal currencies" } });
const { id } = await maya("/api/bounties", {
  body: {
    repo: "bountwin-labs/ledger-kit", issueNo, title: "JPY invoice totals drift by one yen",
    acceptanceCriteria: "Invoice totals in zero-decimal currencies equal the rounded sum of the exact line amounts.",
    baseBranch: "main", developerLogin: "andi-dev", developerAddress: acct.developer.address,
    reviewerLogin: "repro-agent", reviewerAddress: acct.agent.address, total: TOTAL, reviewerPercent: "20",
    expiresAt: Math.floor(Date.now() / 1000) + 7 * 86400, payoutMode: "proof", testPath: "tests/invoice-jpy.test.js",
    testName: "JPY total rounds once, not per line", expectedFailure: "999 !== 1000",
  },
});
log("maintainer", `bounty ${id} for ledger-kit #${issueNo}: ${TOTAL} tUSD8, pay on CI proof`);

// 2. The AI reviewer agent runs as its own process: it accepts the terms, waits for funding, then works.
const agent = spawn(process.execPath, [path.join(here, "..", "..", "agent", "reviewer.mjs"), id], {
  env: { ...process.env, BOUNTWIN_URL: BASE, AGENT_KEY: keys.agent },
  stdio: ["ignore", "pipe", "pipe"],
});
const agentDone = new Promise((resolve) => agent.on("exit", resolve));
agent.stdout.on("data", (d) => String(d).split("\n").filter(Boolean).forEach((l) => console.log(`         agent | ${l}`)));
agent.stderr.on("data", (d) => process.stderr.write(`         agent ! ${d}`));

// 3. Developer accepts.
const draft = await andi(`/api/bounties/${id}`);
await andi(`/api/bounties/${id}/accept`, { body: { version: draft.version } });
log("developer", `accepted terms v${draft.version}`);

// 4. Maintainer funds with one permit signature + one transaction.
for (let i = 0; ; i++) {
  const v = await maya(`/api/bounties/${id}`);
  if (v.developer.accepted && v.reviewer.accepted) break;
  if (i > 60) throw new Error("agent did not accept the terms");
  await new Promise((r) => setTimeout(r, 1000));
}
const args = await maya(`/api/bounties/${id}/fund`, { body: { version: draft.version } });
const cfg = await (await fetch(`${BASE}/api/attestor`)).json();
const rpc = process.env.RPC_URL ?? (cfg.chainId === 44005 ? "https://rpc-test.qday.info" : "http://127.0.0.1:8545");
const chainDef = defineChain({ id: cfg.chainId, name: "bountwin", nativeCurrency: { name: "gas", symbol: "gas", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } });
const pub = createPublicClient({ chain: chainDef, transport: http(rpc) });
const wallet = createWalletClient({ account: acct.maintainer, chain: chainDef, transport: http(rpc) });
const escrowAbi = parseAbi([
  "struct Terms { bytes32 termsHash; address developer; address reviewer; address attestor; uint256 total; uint16 reviewerBps; uint64 expiresAt; }",
  "function token() view returns (address)",
  "function fundWithPermit(bytes32 id, Terms t, uint256 deadline, uint8 v, bytes32 r, bytes32 s)",
]);
const tokenAbi = parseAbi(["function name() view returns (string)", "function nonces(address) view returns (uint256)", "function DOMAIN_SEPARATOR() view returns (bytes32)"]);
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
  args: [args.fundingId, terms, deadline, Number(sig.v ?? BigInt(sig.yParity + 27)), sig.r, sig.s],
  type: cfg.chainId === 44005 ? "legacy" : undefined,
});
await maya(`/api/bounties/${id}/tx`, { body: { kind: "fund", hash: fundTx } });
await pub.waitForTransactionReceipt({ hash: fundTx });
log("maintainer", `funded with one permit signature: ${fundTx}`);
await maya(`/api/bounties/${id}`); // server notices the funding

// 5. Wait for the agent to reproduce the bug and get paid.
const code = await agentDone;
if (code !== 0) throw new Error(`agent exited with ${code}`);
for (let i = 0; ; i++) {
  const v = await maya(`/api/bounties/${id}`);
  if (v.reviewer.share === "paid") {
    log("escrow", `reviewer paid ${Number(v.reviewer.amount) / 1e6} tUSD8 · developer share ${v.developer.share} · ${v.reviewer.payoutTx}`);
    break;
  }
  if (i > 60) throw new Error("reviewer payout not confirmed");
  await new Promise((r) => setTimeout(r, 2000));
}

// 6. Developer fixes the bug (keeping the agent's test), links the PR, the maintainer merges.
const { number: pr } = await andi("/api/dev/fixture", { body: { action: "openPull", bountyId: id } });
await andi(`/api/bounties/${id}/pr`, { body: { number: pr } });
log("developer", `opened and linked fix PR #${pr}`);
await maya("/api/dev/fixture", { body: { action: "merge", bountyId: id } });
log("maintainer", `merged PR #${pr}`);

// 7. Any page view syncs: CI runs the same test on the merge commit, the attestor signs, the relayer pays.
for (let i = 0; ; i++) {
  const v = await maya(`/api/bounties/${id}`);
  const fix = v.proofs.find((p) => p.kind === "fix");
  if (fix?.status === "rejected") throw new Error(`fix rejected: ${fix.message}`);
  if (v.developer.share === "paid") {
    log("escrow", `developer paid ${Number(v.developer.amount) / 1e6} tUSD8 · ${v.developer.payoutTx}`);
    log("result", `${v.phase}: funded ${Number(v.totals.funded) / 1e6} = paid ${Number(v.totals.paid) / 1e6} + locked ${Number(v.totals.locked) / 1e6}`);
    console.log(`\n${BASE}/app/bounties/${id}`);
    break;
  }
  if (i > 60) throw new Error("developer payout not confirmed");
  await new Promise((r) => setTimeout(r, 2000));
}
