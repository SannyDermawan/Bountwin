#!/usr/bin/env bash
# Aevum runs the Shanghai EVM: fail if the escrow bytecode contains Cancun-only opcodes.
set -euo pipefail
cd "$(dirname "$0")/../contracts"
forge build >/dev/null 2>&1
BAD=$(cast disassemble "$(forge inspect BountwinEscrow deployedBytecode)" | grep -E "MCOPY|TSTORE|TLOAD|BLOBHASH|BLOBBASEFEE" || true)
[ -z "$BAD" ] || { echo "Cancun-only opcodes found:"; echo "$BAD"; exit 1; }
echo "BountwinEscrow bytecode is Shanghai-safe"
