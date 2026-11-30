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
  cat >"$ROOT/web/.env.local" <<ENV
NEXT_PUBLIC_CHAIN=local
NEXT_PUBLIC_RPC_URL=http://127.0.0.1:8545
NEXT_PUBLIC_TOKEN_ADDRESS=$TOKEN
NEXT_PUBLIC_ESCROW_ADDRESS=$ESCROW
NEXT_PUBLIC_ESCROW_START_BLOCK=0
NEXT_PUBLIC_DEMO_WALLETS=1
NEXT_PUBLIC_REPO_URL=https://github.com/SannyDermawan/Bountwin
GITHUB_MODE=fixture
ENV
  echo "Deployed MockUSD8 $TOKEN and escrow $ESCROW to Anvil"
fi

cd "$ROOT/web" && npm run dev
