#!/usr/bin/env bash
# One-command local demo: Anvil chain + MockUSD8 + escrow + fixture GitHub + Next.js.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ANVIL_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 # Anvil account 0 (public test key)

mkdir -p "$ROOT/.anvil"
if ! cast chain-id --rpc-url http://127.0.0.1:8545 >/dev/null 2>&1; then
  anvil --chain-id 31337 --state "$ROOT/.anvil/state.json" --state-interval 5 >"$ROOT/.anvil/anvil.log" 2>&1 &
  sleep 2
fi

if [ ! -f "$ROOT/web/.env.local" ]; then
  OUT=$(cd "$ROOT/contracts" && forge script script/Deploy.s.sol --rpc-url local --broadcast --private-key $ANVIL_KEY 2>&1)
  TOKEN=$(echo "$OUT" | awk '/ token /{print $2}')
  ESCROW=$(echo "$OUT" | awk '/ escrow /{print $2}')
  BOUT=$(cd "$ROOT/contracts" && ESCROW_ADDRESS=$ESCROW forge script script/DeployBudget.s.sol --rpc-url local --broadcast --private-key $ANVIL_KEY 2>&1)
  BUDGET=$(echo "$BOUT" | awk '/ budget /{print $2}')
  BUDGET_START=$(echo "$BOUT" | awk '/ startBlock /{print $2}')
  cat >"$ROOT/web/.env.local" <<ENV
NEXT_PUBLIC_CHAIN=local
NEXT_PUBLIC_RPC_URL=http://127.0.0.1:8545
NEXT_PUBLIC_TOKEN_ADDRESS=$TOKEN
NEXT_PUBLIC_ESCROW_ADDRESS=$ESCROW
NEXT_PUBLIC_ESCROW_START_BLOCK=0
NEXT_PUBLIC_DEMO_WALLETS=1
NEXT_PUBLIC_REPO_URL=https://github.com/SannyDermawan/Bountwin
GITHUB_MODE=fixture
NEXT_PUBLIC_BUDGET_ADDRESS=$BUDGET
NEXT_PUBLIC_BUDGET_START_BLOCK=$BUDGET_START
# Anvil accounts 5 and 6 (public test keys): the local attestor and the local Bountwin keeper
ATTESTOR_KEY=0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba
BUDGET_KEEPER_KEY=0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e
ENV
  echo "Deployed MockUSD8 $TOKEN, escrow $ESCROW and budget $BUDGET to Anvil"
fi

cd "$ROOT/web" && npm run dev
