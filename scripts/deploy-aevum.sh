#!/usr/bin/env bash
# Deploy BountwinEscrow to QDay Aevum testnet (chain 44005) against the official tUSD8.
# Usage: ./scripts/deploy-aevum.sh   (reads DEPLOYER_KEY from the root .env, or pass it inline)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RPC=https://rpc-test.qday.info
TOKEN=0x456569838f1d43009A91ebA4263147Afd7233483
# The live escrow holds real bounties and the README's on-chain proof. Never replace it by accident.
if [ -f "$ROOT/deployments/aevum.json" ] && [ "${FORCE_NEW_ESCROW:-}" != "1" ]; then
  echo "deployments/aevum.json already records the live escrow. New contracts deploy next to it (see deploy-budget-aevum.sh)."
  echo "Set FORCE_NEW_ESCROW=1 only if you really mean to deploy a second escrow."
  exit 1
fi
# Testnet wallets live in the gitignored root .env (DEPLOYER_KEY=...)
if [ -z "${DEPLOYER_KEY:-}" ] && [ -f "$ROOT/.env" ]; then set -a; . "$ROOT/.env"; set +a; fi
: "${DEPLOYER_KEY:?Set DEPLOYER_KEY to a wallet funded with tQDAY from https://faucet.qday.info}"

# Pre-flight checks from the PRD: chain id, token bytecode, decimals, gas balance.
[ "$(cast chain-id --rpc-url $RPC)" = "44005" ] || { echo "RPC is not chain 44005"; exit 1; }
[ "$(cast code $TOKEN --rpc-url $RPC | wc -c)" -gt 10 ] || { echo "tUSD8 has no bytecode"; exit 1; }
[ "$(cast call $TOKEN 'decimals()(uint8)' --rpc-url $RPC)" = "6" ] || { echo "tUSD8 decimals != 6"; exit 1; }
ME=$(cast wallet address --private-key "$DEPLOYER_KEY")
BAL=$(cast balance "$ME" --rpc-url $RPC)
[ "$BAL" != "0" ] || { echo "$ME has no tQDAY for gas. Claim from https://faucet.qday.info"; exit 1; }
echo "Deployer $ME · gas balance $BAL wei"
"$ROOT/scripts/check-shanghai.sh"

OUT=$(cd "$ROOT/contracts" && TOKEN_ADDRESS=$TOKEN forge script script/Deploy.s.sol --rpc-url $RPC --broadcast --private-key "$DEPLOYER_KEY" --legacy 2>&1) || { echo "$OUT"; exit 1; }
ESCROW=$(echo "$OUT" | awk '/ escrow /{print $2}')
START=$(echo "$OUT" | awk '/ startBlock /{print $2}')
[ -n "$ESCROW" ] || { echo "$OUT"; exit 1; }

mkdir -p "$ROOT/deployments"
cat >"$ROOT/deployments/aevum.json" <<JSON
{
  "chainId": 44005,
  "rpc": "$RPC",
  "explorer": "https://explorer-test.qday.info",
  "token": "$TOKEN",
  "escrow": "$ESCROW",
  "startBlock": $START,
  "deployer": "$ME",
  "abi": "contracts/out/BountwinEscrow.sol/BountwinEscrow.json"
}
JSON
echo
echo "Escrow:      $ESCROW"
echo "Explorer:    https://explorer-test.qday.info/address/$ESCROW"
echo "Start block: $START"
echo
echo "Set in the web environment:"
echo "  NEXT_PUBLIC_CHAIN=aevum"
echo "  NEXT_PUBLIC_ESCROW_ADDRESS=$ESCROW"
echo "  NEXT_PUBLIC_ESCROW_START_BLOCK=$START"
