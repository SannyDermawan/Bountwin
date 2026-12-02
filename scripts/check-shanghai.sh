#!/usr/bin/env bash
# Aevum runs the Shanghai EVM: fail if a contract's bytecode contains Cancun-only opcodes.
# Usage: scripts/check-shanghai.sh [Contract ...]   (default: every contract Bountwin deploys)
#
# The compiler appends a CBOR metadata blob (IPFS hash + solc version) to the runtime code; its last two bytes
# give its length. It is data, never executed, and its random hash bytes can look like opcodes, so it is
# stripped before disassembling. evm_version = "shanghai" in foundry.toml keeps solc from emitting them.
set -euo pipefail
cd "$(dirname "$0")/../contracts"
forge build >/dev/null 2>&1
CONTRACTS=("$@")
[ ${#CONTRACTS[@]} -gt 0 ] || CONTRACTS=(BountwinEscrow BountwinBudget IdentityRegistry ReputationRegistry)
for c in "${CONTRACTS[@]}"; do
  CODE=$(forge inspect "$c" deployedBytecode)
  HEX=${CODE#0x}
  META_LEN=$(( 16#${HEX: -4} ))
  RUNTIME="0x${HEX:0:$(( ${#HEX} - (META_LEN + 2) * 2 ))}"
  BAD=$(cast disassemble "$RUNTIME" | grep -E "MCOPY|TSTORE|TLOAD|BLOBHASH|BLOBBASEFEE" || true)
  [ -z "$BAD" ] || { echo "$c: Cancun-only opcodes found:"; echo "$BAD"; exit 1; }
  echo "$c bytecode is Shanghai-safe ($(( ${#RUNTIME} / 2 - 1 )) bytes of code, $META_LEN-byte metadata skipped)"
done
