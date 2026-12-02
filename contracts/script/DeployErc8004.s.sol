// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IdentityRegistry} from "../src/erc8004/IdentityRegistry.sol";
import {ReputationRegistry} from "../src/erc8004/ReputationRegistry.sol";

/// Deploys the ERC-8004 Identity and Reputation registries (non-upgradeable, no owner).
/// Aevum:  forge script script/DeployErc8004.s.sol --rpc-url aevum --broadcast --legacy --private-key $DEPLOYER_KEY
contract DeployErc8004 is Script {
    function run() external {
        vm.startBroadcast();
        IdentityRegistry identity = new IdentityRegistry();
        ReputationRegistry reputation = new ReputationRegistry(address(identity));
        vm.stopBroadcast();
        console2.log("chainId", block.chainid);
        console2.log("identity", address(identity));
        console2.log("reputation", address(reputation));
        console2.log("startBlock", block.number);
    }
}
