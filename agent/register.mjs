#!/usr/bin/env node
// Register the reviewer agent in the ERC-8004 Identity Registry, once, from the agent's own wallet.
//
// The agent's registration file (https://eips.ethereum.org/EIPS/eip-8004#registration-v1) is inlined as a
// data: URI, so the identity needs no hosting. After register() the URI is updated once to list the agent's
// own registration (agentId + registry), as the EIP recommends. The id is saved as AGENT_ERC8004_ID.
//
// Usage:  node agent/register.mjs
// Env (environment, then agent/.env, then the root .env):
//   AGENT_KEY                    the agent's wallet key (pays a little gas)
//   AGENT_GITHUB_LOGIN           optional: the agent's GitHub account, listed as a service
//   ERC8004_IDENTITY_REGISTRY    default: Bountwin's registry on QDay Aevum
//   RPC_URL, CHAIN_ID            default: QDay Aevum testnet (https://rpc-test.qday.info, 44005)

import { appendFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, defineChain, http, parseAbi, parseEventLogs } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const here = path.dirname(fileURLToPath(import.meta.url));
for (const f of [path.join(here, ".env"), path.join(here, "..", ".env")]) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const RPC = process.env.RPC_URL ?? "https://rpc-test.qday.info";
const CHAIN_ID = Number(process.env.CHAIN_ID ?? 44005);
const REGISTRY = process.env.ERC8004_IDENTITY_REGISTRY ?? "0x3e546249396cE5024172cE757fdE206B3f1fe16C";
if (!process.env.AGENT_KEY) throw new Error("Set AGENT_KEY (the agent's wallet key) in .env");
if (process.env.AGENT_ERC8004_ID) {
  console.log(`Already registered as ERC-8004 agent #${process.env.AGENT_ERC8004_ID}. Remove AGENT_ERC8004_ID to register again.`);
  process.exit(0);
}

const account = privateKeyToAccount(process.env.AGENT_KEY);
const chain = defineChain({ id: CHAIN_ID, name: "QDay Aevum", nativeCurrency: { name: "tQDAY", symbol: "tQDAY", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const pub = createPublicClient({ chain, transport: http(RPC) });
const wallet = createWalletClient({ account, chain, transport: http(RPC) });
const abi = parseAbi([
  "function register(string agentURI) returns (uint256 agentId)",
  "function setAgentURI(uint256 agentId, string newURI)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
]);

const login = process.env.AGENT_GITHUB_LOGIN?.trim();
const file = (agentId) => ({
  type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
  name: "Bountwin reviewer agent",
  description:
    "Reproduces reported bugs with one failing test and claims the reviewer share of Bountwin bounties that pay on CI proof. " +
    "It never edits production code; CI decides whether the bug is proven.",
  image: "",
  services: [
    { name: "source", endpoint: "https://github.com/SannyDermawan/Bountwin/tree/main/agent" },
    ...(login ? [{ name: "github", endpoint: `https://github.com/${login}` }] : []),
  ],
  x402Support: false,
  active: true,
  registrations: agentId === undefined ? [] : [{ agentId: Number(agentId), agentRegistry: `eip155:${CHAIN_ID}:${REGISTRY}` }],
  supportedTrust: ["reputation"],
});
const uri = (f) => `data:application/json;base64,${Buffer.from(JSON.stringify(f)).toString("base64")}`;
const legacy = CHAIN_ID === 44005 ? { type: "legacy" } : {};

console.log(`agent wallet ${account.address} · registry ${REGISTRY} · chain ${CHAIN_ID}`);
const regTx = await wallet.writeContract({ address: REGISTRY, abi, functionName: "register", args: [uri(file())], ...legacy });
const receipt = await pub.waitForTransactionReceipt({ hash: regTx });
if (receipt.status !== "success") throw new Error(`register reverted: ${regTx}`);
const [ev] = parseEventLogs({ abi, logs: receipt.logs, eventName: "Registered" });
const agentId = ev.args.agentId;
console.log(`registered ERC-8004 agent #${agentId}: tx ${regTx} (block ${receipt.blockNumber})`);

const uriTx = await wallet.writeContract({ address: REGISTRY, abi, functionName: "setAgentURI", args: [agentId, uri(file(agentId))], ...legacy });
await pub.waitForTransactionReceipt({ hash: uriTx });
console.log(`registration file now lists its own id: tx ${uriTx}`);
const owner = await pub.readContract({ address: REGISTRY, abi, functionName: "ownerOf", args: [agentId] });
console.log(`ownerOf(${agentId}) = ${owner}`);

appendFileSync(path.join(here, "..", ".env"), `\n# ERC-8004 identity of the reviewer agent (registered by agent/register.mjs)\nAGENT_ERC8004_ID=${agentId}\n`);
console.log("saved AGENT_ERC8004_ID to the root .env");
