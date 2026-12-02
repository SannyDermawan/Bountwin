#!/usr/bin/env bash
# Aevum runs the Shanghai EVM: fail if a contract's bytecode contains Cancun-only opcodes.
# Usage: scripts/check-shanghai.sh [Contract ...]   (default: every contract Bountwin deploys)
set -euo pipefail
cd "$(dirname "$0")/../contracts"
forge build >/dev/null 2>&1
CONTRACTS=("$@")
[ ${#CONTRACTS[@]} -gt 0 ] || CONTRACTS=(BountwinEscrow BountwinBudget)
for c in "${CONTRACTS[@]}"; do
  BAD=$(cast disassemble "$(forge inspect "$c" deployedBytecode)" | grep -E "MCOPY|TSTORE|TLOAD|BLOBHASH|BLOBBASEFEE" || true)
  [ -z "$BAD" ] || { echo "$c: Cancun-only opcodes found:"; echo "$BAD"; exit 1; }
  echo "$c bytecode is Shanghai-safe"
done
