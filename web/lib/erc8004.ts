import { parseAbi, type Abi, type Address } from "viem";
import { chain } from "./chain";

// ERC-8004 ("Trustless Agents", https://eips.ethereum.org/EIPS/eip-8004): the Identity Registry (an agent is an
// ERC-721 whose URI points at its registration file) and the Reputation Registry (giveFeedback). No registries
// existed on QDay Aevum, so Bountwin deployed non-upgradeable ports of the reference implementation
// (contracts/src/erc8004, deployments/aevum.json). Addresses are public and also overridable by env.

const env = (v: string | undefined) => (v && v.trim() ? v.trim() : undefined);

/** Recorded in deployments/aevum.json after deploying; null means "not deployed on this chain". */
const AEVUM_REGISTRIES = {
  identity: "0x3e546249396cE5024172cE757fdE206B3f1fe16C" as Address | null,
  reputation: "0x69213825454f4F2E874C4A341895D8B7d656eB94" as Address | null,
  startBlock: "5024364",
};

export const erc8004 = {
  identity: (env(process.env.NEXT_PUBLIC_ERC8004_IDENTITY_REGISTRY) as Address | undefined) ?? (chain.key === "aevum" ? AEVUM_REGISTRIES.identity : null),
  reputation: (env(process.env.NEXT_PUBLIC_ERC8004_REPUTATION_REGISTRY) as Address | undefined) ?? (chain.key === "aevum" ? AEVUM_REGISTRIES.reputation : null),
  startBlock: BigInt(env(process.env.NEXT_PUBLIC_ERC8004_START_BLOCK) ?? (chain.key === "aevum" ? AEVUM_REGISTRIES.startBlock : "0")),
};

export const identityAbi = parseAbi([
  "function register(string agentURI) returns (uint256 agentId)",
  "function setAgentURI(uint256 agentId, string newURI)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function tokenURI(uint256 tokenId) view returns (string)",
  "function getAgentWallet(uint256 agentId) view returns (address)",
  "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
  "event URIUpdated(uint256 indexed agentId, string newURI, address indexed updatedBy)",
  "error ERC721NonexistentToken(uint256 tokenId)",
]);

export const reputationAbi = parseAbi([
  "function giveFeedback(uint256 agentId, int128 value, uint8 valueDecimals, string tag1, string tag2, string endpoint, string feedbackURI, bytes32 feedbackHash)",
  "function getLastIndex(uint256 agentId, address clientAddress) view returns (uint64)",
  "function readFeedback(uint256 agentId, address clientAddress, uint64 feedbackIndex) view returns (int128 value, uint8 valueDecimals, string tag1, string tag2, bool isRevoked)",
  "function getClients(uint256 agentId) view returns (address[])",
  "function revokeFeedback(uint256 agentId, uint64 feedbackIndex)",
  "event NewFeedback(uint256 indexed agentId, address indexed clientAddress, uint64 feedbackIndex, int128 value, uint8 valueDecimals, string indexed indexedTag1, string tag1, string tag2, string endpoint, string feedbackURI, bytes32 feedbackHash)",
  "event FeedbackRevoked(uint256 indexed agentId, address indexed clientAddress, uint64 indexed feedbackIndex)",
]);

/** The tag Bountwin writes on every rating, and the per-bounty tag that links a rating back to its bounty. */
export const FEEDBACK_TAG = "bountwin-review";
export const bountyFeedbackTag = (chainId: number, bountyId: string) => `bountwin:${chainId}:${bountyId}`;

export const REGISTRATION_TYPE = "https://eips.ethereum.org/EIPS/eip-8004#registration-v1";

/** EIP-8004 registration file, inlined as a data: URI so the identity needs no hosting. */
export function registrationFile(o: { name: string; description: string; endpoint: string; agentId?: number; registry?: string }) {
  return {
    type: REGISTRATION_TYPE,
    name: o.name,
    description: o.description,
    image: "",
    services: [{ name: "repository", endpoint: o.endpoint }],
    x402Support: false,
    active: true,
    registrations: o.agentId !== undefined && o.registry ? [{ agentId: o.agentId, agentRegistry: o.registry }] : [],
    supportedTrust: ["reputation"],
  };
}

export const registrationUri = (file: object) => {
  const bytes = new TextEncoder().encode(JSON.stringify(file));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return `data:application/json;base64,${btoa(bin)}`;
};

/** Read a data:application/json;base64 registration file; null for anything else (we never fetch URLs here). */
export function parseRegistrationUri(uri: string): { name?: string; description?: string; services?: { name: string; endpoint: string }[] } | null {
  const m = /^data:application\/json;base64,([A-Za-z0-9+/=]+)$/.exec(uri.trim());
  if (!m) return null;
  try {
    const bin = atob(m[1]);
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  } catch {
    return null;
  }
}

/** Contracts for the extras indexer (server). */
export function erc8004Contracts(): { name: string; address: Address; abi: Abi; startBlock: bigint }[] {
  if (!erc8004.identity || !erc8004.reputation) return [];
  return [
    { name: "identity", address: erc8004.identity, abi: identityAbi, startBlock: erc8004.startBlock },
    { name: "reputation", address: erc8004.reputation, abi: reputationAbi, startBlock: erc8004.startBlock },
  ];
}
