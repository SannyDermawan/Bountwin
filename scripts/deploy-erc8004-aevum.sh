#!/usr/bin/env bash
# Deploy the ERC-8004 Identity and Reputation registries to QDay Aevum (none existed there), verify them on the
# explorer, and add them to deployments/aevum.json without touching the escrow or budget records.
# Usage: ./scripts/deploy-erc8004-aevum.sh   (reads DEPLOYER_KEY from the root .env)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RPC=https://rpc-test.qday.info
EXPLORER=https://explorer-test.qday.info
MANIFEST="$ROOT/deployments/aevum.json"
if [ -z "${DEPLOYER_KEY:-}" ] && [ -f "$ROOT/.env" ]; then set -a; . "$ROOT/.env"; set +a; fi
: "${DEPLOYER_KEY:?Set DEPLOYER_KEY in the root .env}"

[ "$(cast chain-id --rpc-url $RPC)" = "44005" ] || { echo "RPC is not chain 44005"; exit 1; }
# The official singleton addresses have no code on Aevum (checked before deploying our own).
for a in 0x8004A818BFB912233c491871b3d84c89A494BD9e 0x8004B663056A597Dffe9eCcC1965A193B7388713; do
  echo "official $a code: $(cast code $a --rpc-url $RPC)"
done
ME=$(cast wallet address --private-key "$DEPLOYER_KEY")
[ "$(cast balance "$ME" --rpc-url $RPC)" != "0" ] || { echo "$ME has no tQDAY for gas"; exit 1; }
"$ROOT/scripts/check-shanghai.sh" IdentityRegistry ReputationRegistry
COMMIT=$(git -C "$ROOT" rev-parse --short HEAD)

OUT=$(cd "$ROOT/contracts" && forge script script/DeployErc8004.s.sol --rpc-url $RPC --broadcast --legacy --private-key "$DEPLOYER_KEY" 2>&1) || { echo "$OUT"; exit 1; }
ID=$(echo "$OUT" | awk '/ identity /{print $2}')
REP=$(echo "$OUT" | awk '/ reputation /{print $2}')
START=$(echo "$OUT" | awk '/ startBlock /{print $2}')
[ -n "$ID" ] && [ -n "$REP" ] || { echo "$OUT"; exit 1; }
RUN="$ROOT/contracts/broadcast/DeployErc8004.s.sol/44005/run-latest.json"
TX_ID=$(python -c "import json,sys; d=json.load(sys.stdin); print([t['hash'] for t in d['transactions'] if t['transactionType']=='CREATE'][0])" <"$RUN")
TX_REP=$(python -c "import json,sys; d=json.load(sys.stdin); print([t['hash'] for t in d['transactions'] if t['transactionType']=='CREATE'][1])" <"$RUN")

(cd "$ROOT/contracts" && forge verify-contract "$ID" src/erc8004/IdentityRegistry.sol:IdentityRegistry --verifier blockscout \
  --verifier-url "$EXPLORER/api/" --chain-id 44005 --compiler-version 0.8.28 --evm-version shanghai --watch) || echo "identity verification did not finish"
(cd "$ROOT/contracts" && forge verify-contract "$REP" src/erc8004/ReputationRegistry.sol:ReputationRegistry --verifier blockscout \
  --verifier-url "$EXPLORER/api/" --chain-id 44005 --compiler-version 0.8.28 --evm-version shanghai \
  --constructor-args "$(cast abi-encode 'constructor(address)' "$ID")" --watch) || echo "reputation verification did not finish"

python - "$MANIFEST" "$ID" "$REP" "$TX_ID" "$TX_REP" "$START" "$ME" "$COMMIT" <<'PY'
import json, sys
path, ident, rep, tx_id, tx_rep, start, deployer, commit = sys.argv[1:]
m = json.load(open(path))
m["erc8004"] = {
  "note": "No ERC-8004 registries existed on Aevum; these are non-upgradeable ports of the reference implementation (erc-8004/erc-8004-contracts v2.0.0)",
  "identity": {"address": ident, "deployTx": tx_id},
  "reputation": {"address": rep, "deployTx": tx_rep},
  "startBlock": int(start), "deployer": deployer, "commit": commit,
}
json.dump(m, open(path, "w"), indent=2)
open(path, "a").write("\n")
PY
echo "Identity:   $ID   ($EXPLORER/address/$ID)"
echo "Reputation: $REP  ($EXPLORER/address/$REP)"
