import { defineChain, parseAbi, type Address, type Hex } from "viem";

// One manifest drives wallet prompts, explorer links, footer and detail pages.
export type ChainKey = "aevum" | "local";

export type ChainManifest = {
  key: ChainKey;
  id: number;
  name: string;
  label: string;
  rpc: string;
  ws?: string;
  explorer: string | null;
  faucet: string | null;
  native: { name: string; symbol: string; decimals: number };
  token: { address: Address; symbol: string; decimals: number };
  escrow: Address | null;
  startBlock: bigint;
};

const env = (v: string | undefined) => (v && v.trim() ? v.trim() : undefined);

const KEY: ChainKey = env(process.env.NEXT_PUBLIC_CHAIN) === "local" ? "local" : "aevum";

const MANIFESTS: Record<ChainKey, ChainManifest> = {
  aevum: {
    key: "aevum",
    id: 44005,
    name: "QDay Aevum",
    label: "QDay Aevum Testnet",
    rpc: env(process.env.NEXT_PUBLIC_RPC_URL) ?? "https://rpc-test.qday.info",
    explorer: "https://explorer-test.qday.info",
    faucet: "https://faucet.qday.info",
    native: { name: "tQDAY", symbol: "tQDAY", decimals: 18 },
    token: { address: "0x456569838f1d43009A91ebA4263147Afd7233483", symbol: "tUSD8", decimals: 6 },
    escrow: (env(process.env.NEXT_PUBLIC_ESCROW_ADDRESS) as Address) ?? null,
    startBlock: BigInt(env(process.env.NEXT_PUBLIC_ESCROW_START_BLOCK) ?? "0"),
  },
  local: {
    key: "local",
    id: 31337,
    name: "Bountwin Local",
    label: "Local Anvil chain",
    rpc: env(process.env.NEXT_PUBLIC_RPC_URL) ?? "http://127.0.0.1:8545",
    explorer: null,
    faucet: null,
    native: { name: "Ether", symbol: "ETH", decimals: 18 },
    token: {
      address: (env(process.env.NEXT_PUBLIC_TOKEN_ADDRESS) as Address) ?? "0x0000000000000000000000000000000000000000",
      symbol: "tUSD8",
      decimals: 6,
    },
    escrow: (env(process.env.NEXT_PUBLIC_ESCROW_ADDRESS) as Address) ?? null,
    startBlock: BigInt(env(process.env.NEXT_PUBLIC_ESCROW_START_BLOCK) ?? "0"),
  },
};

export const chain = MANIFESTS[KEY];

export const viemChain = defineChain({
  id: chain.id,
  name: chain.name,
  nativeCurrency: chain.native,
  rpcUrls: { default: { http: [chain.rpc], ...(chain.ws ? { webSocket: [chain.ws] } : {}) } },
  ...(chain.explorer ? { blockExplorers: { default: { name: "QDay Explorer", url: chain.explorer } } } : {}),
});

export const explorerAddress = (a: string) => (chain.explorer ? `${chain.explorer}/address/${a}` : null);
export const explorerTx = (h: string) => (chain.explorer ? `${chain.explorer}/tx/${h}` : null);
export const shortHex = (h: string, a = 6, b = 4) => (h.length > a + b + 2 ? `${h.slice(0, a)}…${h.slice(-b)}` : h);

/** Parameters for wallet_addEthereumChain (EIP-3085), straight from the QDay wiki. */
export const addChainParams = {
  chainId: `0x${chain.id.toString(16)}`,
  chainName: chain.name,
  rpcUrls: [chain.rpc],
  blockExplorerUrls: chain.explorer ? [chain.explorer] : undefined,
  nativeCurrency: chain.native,
};

export const SHARE = { None: 0, Locked: 1, Paid: 2, Refunded: 3 } as const;
export type ShareStatus = "none" | "locked" | "paid" | "refunded";
export const shareName = (n: number): ShareStatus => (["none", "locked", "paid", "refunded"] as const)[n] ?? "none";

export const escrowAbi = parseAbi([
  "struct Bounty { address funder; address developer; address reviewer; uint64 expiresAt; uint16 reviewerBps; uint8 developerShare; uint8 reviewerShare; uint128 developerAmount; uint128 reviewerAmount; bytes32 termsHash; }",
  "function token() view returns (address)",
  "function fund(bytes32 id, bytes32 termsHash, address developer, address reviewer, uint256 total, uint16 reviewerBps, uint64 expiresAt)",
  "function releaseReview(bytes32 id, bytes32 evidenceHash)",
  "function releaseDeveloper(bytes32 id, bytes32 mergeEvidenceHash)",
  "function refundExpired(bytes32 id)",
  "function getBounty(bytes32 id) view returns (Bounty)",
  "function totals(bytes32 id) view returns (uint256 funded, uint256 paid, uint256 locked, uint256 refunded)",
  "event Funded(bytes32 indexed id, address indexed funder, bytes32 termsHash, address developer, address reviewer, uint256 developerAmount, uint256 reviewerAmount, uint64 expiresAt)",
  "event ReviewReleased(bytes32 indexed id, address indexed reviewer, uint256 amount, bytes32 evidenceHash)",
  "event DeveloperReleased(bytes32 indexed id, address indexed developer, uint256 amount, bytes32 mergeEvidenceHash)",
  "event Refunded(bytes32 indexed id, address indexed funder, uint256 amount)",
  "error IdAlreadyUsed()",
  "error ZeroValue()",
  "error ZeroAddress()",
  "error DuplicateRole()",
  "error InvalidBps()",
  "error ZeroShare()",
  "error ExpiryInPast()",
  "error AmountTooLarge()",
  "error TransferMismatch()",
  "error UnknownBounty()",
  "error NotFunder()",
  "error Expired()",
  "error NotExpired()",
  "error ShareNotLocked()",
  "error NothingToRefund()",
]);

export const erc20Abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function decimals() view returns (uint8)",
]);

export type TxKind = "approve" | "fund" | "releaseReview" | "releaseDeveloper" | "refund";
export type HexHash = Hex;
