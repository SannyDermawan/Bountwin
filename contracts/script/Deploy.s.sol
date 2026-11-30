// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {BountwinEscrow} from "../src/BountwinEscrow.sol";
import {MockUSD8} from "../src/mocks/MockUSD8.sol";

/// Aevum:  TOKEN_ADDRESS=0x4565...3483 forge script script/Deploy.s.sol --rpc-url aevum --broadcast --private-key $DEPLOYER_KEY
/// Local:  forge script script/Deploy.s.sol --rpc-url local --broadcast --private-key <anvil key 0>
///         (no TOKEN_ADDRESS -> deploys MockUSD8 and mints 1,000 tUSD8 to the first 4 anvil accounts)
contract Deploy is Script {
    function run() external {
        address tokenAddr = vm.envOr("TOKEN_ADDRESS", address(0));
        vm.startBroadcast();
        if (tokenAddr == address(0)) {
            require(block.chainid == 31337, "TOKEN_ADDRESS required outside anvil");
            MockUSD8 mock = new MockUSD8();
            for (uint256 i; i < 4; i++) {
                mock.mint(vm.addr(vm.deriveKey("test test test test test test test test test test test junk", uint32(i))), 1_000e6);
            }
            tokenAddr = address(mock);
        } else {
            require(tokenAddr.code.length > 0, "token has no code");
        }
        BountwinEscrow escrow = new BountwinEscrow(IERC20(tokenAddr));
        vm.stopBroadcast();

        console2.log("chainId", block.chainid);
        console2.log("token", tokenAddr);
        console2.log("escrow", address(escrow));
        console2.log("startBlock", block.number);
    }
}
