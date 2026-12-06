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
  /** BountwinBudget (scoped session keys over a maintainer's deposit), when deployed on this chain. */
  budget: Address | null;
  budgetStartBlock: bigint;
};

const env = (v: string | undefined) => (v && v.trim() ? v.trim() : undefined);

const KEY: ChainKey = env(process.env.NEXT_PUBLIC_CHAIN) === "local" ? "local" : "aevum";

/** BountwinBudget on Aevum (deployments/aevum.json). Public addresses, so the hosted app needs no extra env. */
const AEVUM_BUDGET = { address: null as Address | null, startBlock: "0" };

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
    budget: (env(process.env.NEXT_PUBLIC_BUDGET_ADDRESS) as Address) ?? AEVUM_BUDGET.address,
    budgetStartBlock: BigInt(env(process.env.NEXT_PUBLIC_BUDGET_START_BLOCK) ?? AEVUM_BUDGET.startBlock),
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
    budget: (env(process.env.NEXT_PUBLIC_BUDGET_ADDRESS) as Address) ?? null,
    budgetStartBlock: BigInt(env(process.env.NEXT_PUBLIC_BUDGET_START_BLOCK) ?? "0"),
  },
};

export const chain = MANIFESTS[KEY];

/** The public QDay Aevum deployment, linked from the site even when the app itself runs on a local chain. */
export const AEVUM_DEPLOYMENT = {
  explorer: "https://explorer-test.qday.info",
  escrow: (KEY === "aevum" && MANIFESTS.aevum.escrow) || "0x4Bca0f1deb795f84CA23F475F3ffE39677a75716",
  token: MANIFESTS.aevum.token.address,
} as const;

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
  "struct Bounty { address funder; address developer; address reviewer; uint64 expiresAt; uint16 reviewerBps; uint8 developerShare; uint8 reviewerShare; uint128 developerAmount; uint128 reviewerAmount; bytes32 termsHash; address attestor; }",
  "struct Terms { bytes32 termsHash; address developer; address reviewer; address attestor; uint256 total; uint16 reviewerBps; uint64 expiresAt; }",
  "function token() view returns (address)",
  "function fund(bytes32 id, Terms t)",
  "function fundWithPermit(bytes32 id, Terms t, uint256 deadline, uint8 v, bytes32 r, bytes32 s)",
  "function releaseReview(bytes32 id, bytes32 evidenceHash)",
  "function releaseDeveloper(bytes32 id, bytes32 mergeEvidenceHash)",
  "function releaseWithAttestation(bytes32 id, uint8 kind, bytes32 evidenceHash, uint256 deadline, bytes signature)",
  "function releaseDigest(bytes32 id, uint8 kind, bytes32 evidenceHash, uint256 deadline) view returns (bytes32)",
  "function refundExpired(bytes32 id)",
  "function getBounty(bytes32 id) view returns (Bounty)",
  "function totals(bytes32 id) view returns (uint256 funded, uint256 paid, uint256 locked, uint256 refunded)",
  "event Funded(bytes32 indexed id, address indexed funder, bytes32 termsHash, address developer, address reviewer, uint256 developerAmount, uint256 reviewerAmount, uint64 expiresAt)",
  "event AttestorSet(bytes32 indexed id, address indexed attestor)",
  "event ReviewReleased(bytes32 indexed id, address indexed reviewer, uint256 amount, bytes32 evidenceHash)",
  "event DeveloperReleased(bytes32 indexed id, address indexed developer, uint256 amount, bytes32 mergeEvidenceHash)",
  "event Attested(bytes32 indexed id, uint8 kind, address indexed attestor, address relayer)",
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
  "error NoAttestor()",
  "error InvalidKind()",
  "error AttestationExpired()",
  "error InvalidAttestation()",
]);

export const erc20Abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function name() view returns (string)",
  "function nonces(address owner) view returns (uint256)",
  "function DOMAIN_SEPARATOR() view returns (bytes32)",
  "function decimals() view returns (uint8)",
]);

export const budgetAbi = parseAbi([
  "struct Terms { bytes32 termsHash; address developer; address reviewer; address attestor; uint256 total; uint16 reviewerBps; uint64 expiresAt; }",
  "struct Session { uint128 capPerPeriod; uint128 maxPerBounty; uint128 spentInPeriod; uint64 periodSeconds; uint64 periodStart; uint64 expiresAt; uint64 maxBountyDuration; address attestor; bool revoked; }",
  "function escrow() view returns (address)",
  "function token() view returns (address)",
  "function balanceOf(address owner) view returns (uint256)",
  "function totalBalance() view returns (uint256)",
  "function bountyOwner(bytes32 id) view returns (address)",
  "function refundCredited(bytes32 id) view returns (bool)",
  "function sessionOf(address owner, address key) view returns (Session)",
  "function availableToFund(address owner, address key) view returns (uint256)",
  "function deposit(uint256 amount)",
  "function depositWithPermit(uint256 amount, uint256 deadline, uint8 v, bytes32 r, bytes32 s)",
  "function withdraw(uint256 amount, address to)",
  "function setSession(address key, uint128 capPerPeriod, uint128 maxPerBounty, uint64 periodSeconds, uint64 expiresAt, uint64 maxBountyDuration, address attestor)",
  "function revokeSession(address key)",
  "function releaseReview(bytes32 id, bytes32 evidenceHash)",
  "function releaseDeveloper(bytes32 id, bytes32 mergeEvidenceHash)",
  "function fundBounty(address owner, bytes32 id, Terms t)",
  "function reclaimExpired(bytes32 id)",
  "event Deposited(address indexed owner, uint256 amount)",
  "event Withdrawn(address indexed owner, address indexed to, uint256 amount)",
  "event SessionSet(address indexed owner, address indexed key, uint128 capPerPeriod, uint128 maxPerBounty, uint64 periodSeconds, uint64 expiresAt, uint64 maxBountyDuration, address attestor)",
  "event SessionRevoked(address indexed owner, address indexed key)",
  "event BountyFunded(address indexed owner, address indexed key, bytes32 indexed id, uint256 total)",
  "event ReleasedByOwner(address indexed owner, bytes32 indexed id, uint8 kind)",
  "event RefundCredited(address indexed owner, bytes32 indexed id, uint256 amount)",
  "error ZeroAddress()",
  "error ZeroValue()",
  "error TokenMismatch()",
  "error TransferMismatch()",
  "error InsufficientBalance()",
  "error InvalidSession()",
  "error NoSession()",
  "error SessionIsRevoked()",
  "error SessionExpired()",
  "error OverMaxPerBounty()",
  "error OverPeriodCap()",
  "error WrongAttestor()",
  "error RecipientIsKeyOrOwner()",
  "error BountyTooLong()",
  "error AlreadyFunded()",
  "error NotBountyOwner()",
  "error UnknownBounty()",
  "error AlreadyCredited()",
  "error NothingToReclaim()",
  "error AllowanceLeft()",
]);

/** Plain-language reasons for BountwinBudget and escrow reverts, shown to maintainers. */
export const BUDGET_ERRORS: Record<string, string> = {
  NoSession: "The keeper has no session on this budget. Create one on the Budget page.",
  SessionIsRevoked: "The budget session was revoked. Create a new session to fund from the budget again.",
  SessionExpired: "The budget session has expired. Create a new session on the Budget page.",
  OverMaxPerBounty: "This bounty is larger than the session's maximum per bounty.",
  OverPeriodCap: "This bounty would exceed the session's spending cap for the current period.",
  InsufficientBalance: "The budget balance is too low for this bounty. Deposit more on the Budget page.",
  WrongAttestor: "The bounty's attestor is not the one the session allows.",
  RecipientIsKeyOrOwner: "The developer or reviewer wallet is the budget owner or the keeper.",
  BountyTooLong: "The bounty's expiry is later than the session allows.",
  AlreadyFunded: "This bounty was already funded from the budget.",
  IdAlreadyUsed: "This bounty is already funded on the escrow.",
  NotBountyOwner: "Only the budget owner who funded this bounty can release it.",
  NothingToReclaim: "Nothing was refunded for this bounty.",
  AlreadyCredited: "The refund was already returned to the budget.",
};

export type TxKind = "approve" | "fund" | "releaseReview" | "releaseDeveloper" | "refund";
export type HexHash = Hex;
