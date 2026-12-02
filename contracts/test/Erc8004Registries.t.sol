// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC721Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {IdentityRegistry} from "../src/erc8004/IdentityRegistry.sol";
import {ReputationRegistry} from "../src/erc8004/ReputationRegistry.sol";

contract Erc8004RegistriesTest is Test {
    IdentityRegistry identity;
    ReputationRegistry reputation;
    address agentWallet = makeAddr("repro-agent-wallet");
    address operator = makeAddr("agent-operator");
    address maya = makeAddr("maya-maintainer");
    address other = makeAddr("other-maintainer");
    string constant URI = "data:application/json;base64,eyJ0eXBlIjoicmVnaXN0cmF0aW9uLXYxIn0=";
    bytes32 constant EVIDENCE = keccak256("repro-evidence");

    function setUp() public {
        identity = new IdentityRegistry();
        reputation = new ReputationRegistry(address(identity));
    }

    function _register() internal returns (uint256 id) {
        vm.prank(agentWallet);
        id = identity.register(URI);
    }

    function test_registerMintsAnAgentWithItsUri() public {
        vm.expectEmit(true, true, false, true, address(identity));
        emit IdentityRegistry.Registered(0, URI, agentWallet);
        uint256 id = _register();
        assertEq(id, 0);
        assertEq(identity.ownerOf(id), agentWallet);
        assertEq(identity.tokenURI(id), URI);
        assertEq(identity.getAgentWallet(id), agentWallet);
        vm.prank(other);
        assertEq(identity.register(), 1); // ids count up, anyone can register
    }

    function test_onlyTheOwnerOrAnOperatorChangesTheUri() public {
        uint256 id = _register();
        vm.prank(maya);
        vm.expectRevert("Not authorized");
        identity.setAgentURI(id, "ipfs://x");
        vm.prank(agentWallet);
        identity.setApprovalForAll(operator, true);
        vm.prank(operator);
        identity.setAgentURI(id, "ipfs://x");
        assertEq(identity.tokenURI(id), "ipfs://x");
    }

    function test_transferClearsTheVerifiedWallet() public {
        uint256 id = _register();
        vm.prank(agentWallet);
        identity.transferFrom(agentWallet, other, id);
        assertEq(identity.ownerOf(id), other);
        assertEq(identity.getAgentWallet(id), address(0));
    }

    function test_maintainerFeedbackIsRecordedAndReadable() public {
        uint256 id = _register();
        vm.expectEmit(true, true, false, true, address(reputation));
        emit ReputationRegistry.NewFeedback(id, maya, 1, 90, 0, "bountwin-review", "bountwin-review", "bountwin:44005:bwabc", "", "", EVIDENCE);
        vm.prank(maya);
        reputation.giveFeedback(id, 90, 0, "bountwin-review", "bountwin:44005:bwabc", "", "", EVIDENCE);

        assertEq(reputation.getLastIndex(id, maya), 1);
        (int128 value, uint8 dec, string memory tag1, string memory tag2, bool revoked) = reputation.readFeedback(id, maya, 1);
        assertEq(value, 90);
        assertEq(dec, 0);
        assertEq(tag1, "bountwin-review");
        assertEq(tag2, "bountwin:44005:bwabc");
        assertFalse(revoked);
        assertEq(reputation.getClients(id).length, 1);
    }

    function test_noSelfFeedbackFromTheOwnerOrOperators() public {
        uint256 id = _register();
        vm.prank(agentWallet);
        vm.expectRevert("Self-feedback not allowed");
        reputation.giveFeedback(id, 100, 0, "bountwin-review", "", "", "", bytes32(0));

        vm.prank(agentWallet);
        identity.setApprovalForAll(operator, true);
        vm.prank(operator);
        vm.expectRevert("Self-feedback not allowed");
        reputation.giveFeedback(id, 100, 0, "bountwin-review", "", "", "", bytes32(0));
    }

    function test_feedbackForAnUnknownAgentReverts() public {
        vm.prank(maya);
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721NonexistentToken.selector, 7));
        reputation.giveFeedback(7, 100, 0, "bountwin-review", "", "", "", bytes32(0));
    }

    function test_valueBounds() public {
        uint256 id = _register();
        vm.startPrank(maya);
        vm.expectRevert("too many decimals");
        reputation.giveFeedback(id, 1, 19, "t", "", "", "", bytes32(0));
        vm.expectRevert("value too large");
        reputation.giveFeedback(id, 1e38 + 1, 0, "t", "", "", "", bytes32(0));
        vm.stopPrank();
    }

    function test_revokeAndSummary() public {
        uint256 id = _register();
        vm.prank(maya);
        reputation.giveFeedback(id, 80, 0, "bountwin-review", "", "", "", bytes32(0));
        vm.prank(maya);
        reputation.giveFeedback(id, 100, 0, "bountwin-review", "", "", "", bytes32(0));
        vm.prank(other);
        reputation.giveFeedback(id, 60, 0, "other-tag", "", "", "", bytes32(0));

        address[] memory clients = new address[](2);
        clients[0] = maya;
        clients[1] = other;
        (uint64 count, int128 avg,) = reputation.getSummary(id, clients, "bountwin-review", "");
        assertEq(count, 2);
        assertEq(avg, 90);

        vm.prank(maya);
        reputation.revokeFeedback(id, 1);
        (count, avg,) = reputation.getSummary(id, clients, "bountwin-review", "");
        assertEq(count, 1);
        assertEq(avg, 100);

        vm.prank(maya);
        vm.expectRevert("Already revoked");
        reputation.revokeFeedback(id, 1);
        vm.prank(maya);
        vm.expectRevert("index out of bounds");
        reputation.revokeFeedback(id, 3);
        vm.expectRevert("index out of bounds");
        reputation.readFeedback(id, maya, 3);
    }

    function test_registriesHaveNoOwner() public view {
        // Nothing to call: no owner(), no upgrade, no admin. The identity registry is fixed at deploy.
        assertEq(reputation.getIdentityRegistry(), address(identity));
        assertEq(identity.getVersion(), "2.0.0-bountwin");
    }
}
