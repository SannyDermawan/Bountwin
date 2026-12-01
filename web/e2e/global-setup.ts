import { createPublicClient, createWalletClient, defineChain, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";

// Local demo only: top up the maintainer's mock tUSD8 so repeated E2E runs never run dry.
// MockUSD8 has a public mint; on Aevum (chain 44005) this does nothing.
export default async function globalSetup() {
  const base = process.env.E2E_BASE_URL ?? "http://localhost:3000";
  const cfg = (await (await fetch(`${base}/api/attestor`)).json()) as { chainId: number; escrow: string };
  if (cfg.chainId !== 31337) return;
  const rpc = "http://127.0.0.1:8545";
  const chain = defineChain({ id: 31337, name: "anvil", nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } });
  const pub = createPublicClient({ chain, transport: http(rpc) });
  const abi = parseAbi(["function token() view returns (address)", "function balanceOf(address) view returns (uint256)", "function mint(address,uint256)"]);
  const token = await pub.readContract({ address: cfg.escrow as `0x${string}`, abi, functionName: "token" });
  const maya = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
  const bal = await pub.readContract({ address: token, abi, functionName: "balanceOf", args: [maya.address] });
  if (bal >= 500_000_000n) return;
  const wallet = createWalletClient({ account: maya, chain, transport: http(rpc) });
  const hash = await wallet.writeContract({ address: token, abi, functionName: "mint", args: [maya.address, 1_000_000_000n] });
  await pub.waitForTransactionReceipt({ hash });
}
