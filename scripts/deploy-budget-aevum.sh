#!/usr/bin/env bash
# Deploy BountwinBudget to QDay Aevum next to the LIVE escrow, verify it on the explorer, and add it to
# deployments/aevum.json without touching the escrow record.
# Usage: ./scripts/deploy-budget-aevum.sh   (reads DEPLOYER_KEY from the root .env)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RPC=https://rpc-test.qday.info
EXPLORER=https://explorer-test.qday.info
MANIFEST="$ROOT/deployments/aevum.json"
TOKEN=0x456569838f1d43009A91ebA4263147Afd7233483
ESCROW=$(python -c "import json,sys; print(json.load(sys.stdin)['escrow'])" <"$MANIFEST")
[ "$ESCROW" = "0x4Bca0f1deb795f84CA23F475F3ffE39677a75716" ] || { echo "deployments/aevum.json does not point at the live escrow"; exit 1; }
if [ -z "${DEPLOYER_KEY:-}" ] && [ -f "$ROOT/.env" ]; then set -a; . "$ROOT/.env"; set +a; fi
: "${DEPLOYER_KEY:?Set DEPLOYER_KEY in the root .env}"

# Pre-flight: chain, token = the escrow's token = official tUSD8 with 6 decimals, gas, Shanghai bytecode.
[ "$(cast chain-id --rpc-url $RPC)" = "44005" ] || { echo "RPC is not chain 44005"; exit 1; }
[ "$(cast call "$ESCROW" 'token()(address)' --rpc-url $RPC)" = "$TOKEN" ] || { echo "escrow token is not tUSD8"; exit 1; }
[ "$(cast call $TOKEN 'decimals()(uint8)' --rpc-url $RPC)" = "6" ] || { echo "tUSD8 decimals != 6"; exit 1; }
ME=$(cast wallet address --private-key "$DEPLOYER_KEY")
[ "$(cast balance "$ME" --rpc-url $RPC)" != "0" ] || { echo "$ME has no tQDAY for gas"; exit 1; }
"$ROOT/scripts/check-shanghai.sh" BountwinBudget
COMMIT=$(git -C "$ROOT" rev-parse --short HEAD)

OUT=$(cd "$ROOT/contracts" && ESCROW_ADDRESS=$ESCROW TOKEN_ADDRESS=$TOKEN forge script script/DeployBudget.s.sol --rpc-url $RPC --broadcast --legacy --private-key "$DEPLOYER_KEY" 2>&1) || { echo "$OUT"; exit 1; }
BUDGET=$(echo "$OUT" | awk '/ budget /{print $2}')
START=$(echo "$OUT" | awk '/ startBlock /{print $2}')
[ -n "$BUDGET" ] || { echo "$OUT"; exit 1; }
TX=$(python -c "import json,sys; d=json.load(sys.stdin); print(next(t['hash'] for t in d['transactions'] if t['transactionType']=='CREATE'))" <"$ROOT/contracts/broadcast/DeployBudget.s.sol/44005/run-latest.json")
BLOCK=$(cast receipt "$TX" blockNumber --rpc-url $RPC)

# Verify the source on the Blockscout explorer (same as the escrow).
(cd "$ROOT/contracts" && forge verify-contract "$BUDGET" src/BountwinBudget.sol:BountwinBudget --verifier blockscout \
  --verifier-url "$EXPLORER/api/" --chain-id 44005 --compiler-version 0.8.28 --evm-version shanghai \
  --constructor-args "$(cast abi-encode 'constructor(address,address)' "$ESCROW" $TOKEN)" --watch) || echo "verification did not finish; rerun forge verify-contract"

python - "$MANIFEST" "$BUDGET" "$TX" "$BLOCK" "$START" "$ME" "$COMMIT" <<'PY'
import json, sys
path, budget, tx, block, start, deployer, commit = sys.argv[1:]
m = json.load(open(path))
m["budget"] = {"address": budget, "deployTx": tx, "block": int(block), "startBlock": int(start), "deployer": deployer,
               "commit": commit, "abi": "contracts/out/BountwinBudget.sol/BountwinBudget.json"}
json.dump(m, open(path, "w"), indent=2)
open(path, "a").write("\n")
PY
echo "Budget:  $BUDGET  ($EXPLORER/address/$BUDGET)"
echo "Tx:      $TX  block $BLOCK"
