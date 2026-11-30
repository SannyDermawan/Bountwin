#!/usr/bin/env bash
# Localhost rehearsal against QDay Aevum: the real escrow and tUSD8, fixture GitHub, and the three
# throwaway testnet wallets from the gitignored root .env acting as maintainer, developer, reviewer and the AI
# reviewer agent; ATTESTOR_KEY signs CI results and relays them.
# Never use this for a hosted deploy: the demo keys are inlined into the browser bundle.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
set -a; . "$ROOT/.env"; set +a
DEP="$ROOT/deployments/aevum.json"
ESCROW=$(python -c "import json,sys;print(json.load(sys.stdin)['escrow'])" < "$DEP")
START=$(python -c "import json,sys;print(json.load(sys.stdin)['startBlock'])" < "$DEP")
export NEXT_PUBLIC_CHAIN=aevum NEXT_PUBLIC_RPC_URL=https://rpc-test.qday.info \
  NEXT_PUBLIC_ESCROW_ADDRESS=$ESCROW NEXT_PUBLIC_ESCROW_START_BLOCK=$START \
  NEXT_PUBLIC_DEMO_WALLETS=1 GITHUB_MODE=fixture DATA_DIR="$ROOT/web/.data-aevum-${ESCROW:2:8}" \
  NEXT_PUBLIC_DEMO_KEY_MAINTAINER=$DEPLOYER_KEY NEXT_PUBLIC_DEMO_KEY_DEVELOPER=$DEVELOPER_KEY NEXT_PUBLIC_DEMO_KEY_REVIEWER=$REVIEWER_KEY \
  NEXT_PUBLIC_DEMO_KEY_AGENT=${AGENT_KEY:-} ATTESTOR_KEY=${ATTESTOR_KEY:-}
cd "$ROOT/web" && npm run dev
