// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {BountwinEscrow} from "../src/BountwinEscrow.sol";
import {BountwinBudget} from "../src/BountwinBudget.sol";

/// Deploys BountwinBudget next to an EXISTING escrow. It never deploys or changes the escrow.
/// Aevum:  ESCROW_ADDRESS=0x4Bca...5716 TOKEN_ADDRESS=0x4565...3483 forge script script/DeployBudget.s.sol \
///           --rpc-url aevum --broadcast --legacy --private-key $DEPLOYER_KEY
/// Local:  ESCROW_ADDRESS=<anvil escrow> forge script script/DeployBudget.s.sol --rpc-url local --broadcast --private-key <anvil key 0>
contract DeployBudget is Script {
    function run() external {
        BountwinEscrow escrow = BountwinEscrow(vm.envAddress("ESCROW_ADDRESS"));
        require(address(escrow).code.length > 0, "escrow has no code");
        address token = address(escrow.token());
        address expected = vm.envOr("TOKEN_ADDRESS", token);
        require(token == expected, "escrow token is not TOKEN_ADDRESS");
        require(IERC20Metadata(token).decimals() == 6, "token decimals != 6");

        vm.startBroadcast();
        BountwinBudget budget = new BountwinBudget(escrow, IERC20(token));
        vm.stopBroadcast();

        console2.log("chainId", block.chainid);
        console2.log("escrow", address(escrow));
        console2.log("token", token);
        console2.log("budget", address(budget));
        console2.log("startBlock", block.number);
    }
}
