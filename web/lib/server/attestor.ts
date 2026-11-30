import "server-only";
import { createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { chain, escrowAbi, viemChain } from "../chain";

// The attestor signs one statement: "this evidence releases this share". It never holds funds.
// The relayer only pays gas to submit a signed attestation; the escrow decides who gets paid.
// Both keys are server-only (never NEXT_PUBLIC_*). Without ATTESTOR_KEY, proof mode is unavailable.

const key = (v: string | undefined) => (v && /^0x[0-9a-fA-F]{64}$/.test(v.trim()) ? (v.trim() as Hex) : null);
const attestorKey = () => key(process.env.ATTESTOR_KEY);
const relayerKey = () => key(process.env.RELAYER_KEY) ?? attestorKey();

export const attestorAddress = (): string | null => {
  const k = attestorKey();
  return k ? privateKeyToAccount(k).address : null;
};
export const relayerAddress = (): string | null => {
  const k = relayerKey();
  return k ? privateKeyToAccount(k).address : null;
};

export const KIND = { review: 0, developer: 1 } as const;

const domain = () => ({ name: "BountwinEscrow", version: "2", chainId: chain.id, verifyingContract: chain.escrow! });
const types = {
  Release: [
    { name: "id", type: "bytes32" },
    { name: "kind", type: "uint8" },
    { name: "evidenceHash", type: "bytes32" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

/** EIP-712 signature over Release(id, kind, evidenceHash, deadline), verified on-chain by the escrow. */
export async function signRelease(fundingId: Hex, kind: 0 | 1, evidenceHash: Hex, deadline: number): Promise<Hex> {
  const k = attestorKey();
  if (!k || !chain.escrow) throw new Error("No attestor key configured");
  return privateKeyToAccount(k).signTypedData({
    domain: domain(),
    types,
    primaryType: "Release",
    message: { id: fundingId, kind, evidenceHash, deadline: BigInt(deadline) },
  });
}

/** Submit a signed attestation. Anyone may do this; here the relayer pays the gas. */
export async function relayRelease(fundingId: Hex, kind: 0 | 1, evidenceHash: Hex, deadline: number, signature: Hex): Promise<Hex> {
  const k = relayerKey();
  if (!k || !chain.escrow) throw new Error("No relayer key configured");
  const account = privateKeyToAccount(k);
  const client = createWalletClient({ account, chain: viemChain, transport: http(chain.rpc, { timeout: 30_000 }) });
  return client.writeContract({
    address: chain.escrow,
    abi: escrowAbi,
    functionName: "releaseWithAttestation",
    args: [fundingId, kind, evidenceHash, BigInt(deadline), signature],
    // Aevum tooling and the official faucet use legacy transactions.
    type: chain.key === "aevum" ? "legacy" : undefined,
  });
}
