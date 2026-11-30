// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {BountwinEscrow} from "../src/BountwinEscrow.sol";
import {MockUSD8, FeeToken} from "../src/mocks/MockUSD8.sol";

contract BountwinEscrowTest is Test {
    BountwinEscrow escrow;
    MockUSD8 usd;

    address funder = makeAddr("maintainer");
    address dev = makeAddr("andi-developer");
    address rev = makeAddr("budi-reviewer");
    address stranger = makeAddr("stranger");

    bytes32 constant ID = keccak256("bounty-1");
    bytes32 constant TERMS = keccak256("terms-v1");
    bytes32 constant EVIDENCE = keccak256("review-evidence");
    bytes32 constant MERGE = keccak256("merge-evidence");
    uint256 constant HUNDRED = 100e6;

    function setUp() public {
        usd = new MockUSD8();
        escrow = new BountwinEscrow(IERC20(address(usd)));
        usd.mint(funder, 1_000e6);
        vm.prank(funder);
        usd.approve(address(escrow), type(uint256).max);
    }

    function _fund(bytes32 id, uint256 total, uint16 bps) internal {
        vm.prank(funder);
        escrow.fund(id, _t(TERMS, dev, rev, total, bps, uint64(block.timestamp + 7 days)));
    }

    /// @dev Manual-approval terms (no attestor), matching the v1 call shape.
    function _t(bytes32 terms, address d, address r, uint256 total, uint16 bps, uint64 exp)
        internal
        pure
        returns (BountwinEscrow.Terms memory)
    {
        return BountwinEscrow.Terms(terms, d, r, address(0), total, bps, exp);
    }

    function _assertInvariant(bytes32 id) internal view {
        (uint256 funded, uint256 paid, uint256 locked, uint256 refunded) = escrow.totals(id);
        assertEq(funded, paid + locked + refunded, "funded = paid + locked + refunded");
    }

    // ---- Main demo: fund 100 -> review 20 paid -> 80 locked -> merge -> developer 80 paid
    function test_demoFlow() public {
        _fund(ID, HUNDRED, 2000);
        assertEq(usd.balanceOf(address(escrow)), HUNDRED);

        vm.prank(funder);
        escrow.releaseReview(ID, EVIDENCE);
        assertEq(usd.balanceOf(rev), 20e6);
        (, uint256 paid, uint256 locked,) = escrow.totals(ID);
        assertEq(paid, 20e6);
        assertEq(locked, 80e6);
        _assertInvariant(ID);

        vm.prank(funder);
        escrow.releaseDeveloper(ID, MERGE);
        assertEq(usd.balanceOf(dev), 80e6);
        assertEq(usd.balanceOf(address(escrow)), 0);
        _assertInvariant(ID);
    }

    function test_developerCanBePaidBeforeReview() public {
        _fund(ID, HUNDRED, 2000);
        vm.prank(funder);
        escrow.releaseDeveloper(ID, MERGE);
        assertEq(usd.balanceOf(dev), 80e6);
        BountwinEscrow.Bounty memory b = escrow.getBounty(ID);
        assertEq(uint8(b.reviewerShare), uint8(BountwinEscrow.Share.Locked));
    }

    function test_emitsEvents() public {
        vm.expectEmit(true, true, false, true);
        emit BountwinEscrow.Funded(ID, funder, TERMS, dev, rev, 80e6, 20e6, uint64(block.timestamp + 7 days));
        _fund(ID, HUNDRED, 2000);

        vm.expectEmit(true, true, false, true);
        emit BountwinEscrow.ReviewReleased(ID, rev, 20e6, EVIDENCE);
        vm.prank(funder);
        escrow.releaseReview(ID, EVIDENCE);
    }

    // ---- Rounding: reviewer gets floor, developer gets remainder
    function test_roundingFloorsReviewer() public {
        _fund(ID, 1_000_001, 3333); // 333_300.333 -> 333_300
        BountwinEscrow.Bounty memory b = escrow.getBounty(ID);
        assertEq(b.reviewerAmount, 333_300);
        assertEq(b.developerAmount, 666_701);
    }

    function test_revertsWhenAShareRoundsToZero() public {
        vm.prank(funder);
        vm.expectRevert(BountwinEscrow.ZeroShare.selector);
        escrow.fund(ID, _t(TERMS, dev, rev, 1, 2000, uint64(block.timestamp + 1 days)));
    }

    // ---- Validation
    function test_fundValidation() public {
        uint64 exp = uint64(block.timestamp + 1 days);
        vm.startPrank(funder);
        vm.expectRevert(BountwinEscrow.ZeroValue.selector);
        escrow.fund(ID, _t(TERMS, dev, rev, 0, 2000, exp));
        vm.expectRevert(BountwinEscrow.ZeroValue.selector);
        escrow.fund(bytes32(0), _t(TERMS, dev, rev, HUNDRED, 2000, exp));
        vm.expectRevert(BountwinEscrow.ZeroValue.selector);
        escrow.fund(ID, _t(bytes32(0), dev, rev, HUNDRED, 2000, exp));
        vm.expectRevert(BountwinEscrow.ZeroAddress.selector);
        escrow.fund(ID, _t(TERMS, address(0), rev, HUNDRED, 2000, exp));
        vm.expectRevert(BountwinEscrow.DuplicateRole.selector);
        escrow.fund(ID, _t(TERMS, dev, dev, HUNDRED, 2000, exp));
        vm.expectRevert(BountwinEscrow.DuplicateRole.selector);
        escrow.fund(ID, _t(TERMS, funder, rev, HUNDRED, 2000, exp));
        vm.expectRevert(BountwinEscrow.InvalidBps.selector);
        escrow.fund(ID, _t(TERMS, dev, rev, HUNDRED, 0, exp));
        vm.expectRevert(BountwinEscrow.InvalidBps.selector);
        escrow.fund(ID, _t(TERMS, dev, rev, HUNDRED, 10_000, exp));
        vm.expectRevert(BountwinEscrow.ExpiryInPast.selector);
        escrow.fund(ID, _t(TERMS, dev, rev, HUNDRED, 2000, uint64(block.timestamp)));
        vm.stopPrank();
    }

    function test_idCannotBeReused() public {
        _fund(ID, HUNDRED, 2000);
        vm.expectRevert(BountwinEscrow.IdAlreadyUsed.selector);
        _fund(ID, HUNDRED, 2000);
    }

    function test_rejectsFeeOnTransferToken() public {
        FeeToken fee = new FeeToken();
        BountwinEscrow e = new BountwinEscrow(IERC20(address(fee)));
        fee.mint(funder, HUNDRED);
        vm.startPrank(funder);
        fee.approve(address(e), HUNDRED);
        vm.expectRevert(BountwinEscrow.TransferMismatch.selector);
        e.fund(ID, _t(TERMS, dev, rev, HUNDRED, 2000, uint64(block.timestamp + 1 days)));
        vm.stopPrank();
    }

    // ---- Authorization
    function test_onlyFunderReleases() public {
        _fund(ID, HUNDRED, 2000);
        address[3] memory others = [dev, rev, stranger];
        for (uint256 i; i < 3; i++) {
            vm.startPrank(others[i]);
            vm.expectRevert(BountwinEscrow.NotFunder.selector);
            escrow.releaseReview(ID, EVIDENCE);
            vm.expectRevert(BountwinEscrow.NotFunder.selector);
            escrow.releaseDeveloper(ID, MERGE);
            vm.stopPrank();
        }
    }

    function test_eachShareOnlyOnce() public {
        _fund(ID, HUNDRED, 2000);
        vm.startPrank(funder);
        escrow.releaseReview(ID, EVIDENCE);
        vm.expectRevert(BountwinEscrow.ShareNotLocked.selector);
        escrow.releaseReview(ID, EVIDENCE);
        escrow.releaseDeveloper(ID, MERGE);
        vm.expectRevert(BountwinEscrow.ShareNotLocked.selector);
        escrow.releaseDeveloper(ID, MERGE);
        vm.stopPrank();
    }

    function test_releaseRequiresEvidence() public {
        _fund(ID, HUNDRED, 2000);
        vm.prank(funder);
        vm.expectRevert(BountwinEscrow.ZeroValue.selector);
        escrow.releaseReview(ID, bytes32(0));
    }

    function test_unknownBounty() public {
        vm.prank(funder);
        vm.expectRevert(BountwinEscrow.UnknownBounty.selector);
        escrow.releaseReview(ID, EVIDENCE);
        vm.expectRevert(BountwinEscrow.UnknownBounty.selector);
        escrow.refundExpired(ID);
    }

    // ---- Expiry
    function test_partialRefundAfterReviewPaid() public {
        _fund(ID, HUNDRED, 2000);
        vm.prank(funder);
        escrow.releaseReview(ID, EVIDENCE);

        vm.expectRevert(BountwinEscrow.NotExpired.selector);
        escrow.refundExpired(ID);

        vm.warp(block.timestamp + 7 days); // timestamp == expiresAt
        uint256 before = usd.balanceOf(funder);
        vm.prank(stranger); // anyone may trigger, funds always go to funder
        escrow.refundExpired(ID);
        assertEq(usd.balanceOf(funder) - before, 80e6);
        assertEq(usd.balanceOf(stranger), 0);

        (uint256 funded, uint256 paid, uint256 locked, uint256 refunded) = escrow.totals(ID);
        assertEq(funded, 100e6);
        assertEq(paid, 20e6);
        assertEq(refunded, 80e6);
        assertEq(locked, 0);

        vm.expectRevert(BountwinEscrow.NothingToRefund.selector);
        escrow.refundExpired(ID);
    }

    function test_noReleaseAtOrAfterExpiry() public {
        _fund(ID, HUNDRED, 2000);
        vm.warp(block.timestamp + 7 days);
        vm.startPrank(funder);
        vm.expectRevert(BountwinEscrow.Expired.selector);
        escrow.releaseReview(ID, EVIDENCE);
        vm.expectRevert(BountwinEscrow.Expired.selector);
        escrow.releaseDeveloper(ID, MERGE);
        vm.stopPrank();
    }

    function test_nothingToRefundWhenFullyPaid() public {
        _fund(ID, HUNDRED, 2000);
        vm.startPrank(funder);
        escrow.releaseReview(ID, EVIDENCE);
        escrow.releaseDeveloper(ID, MERGE);
        vm.stopPrank();
        vm.warp(block.timestamp + 8 days);
        vm.expectRevert(BountwinEscrow.NothingToRefund.selector);
        escrow.refundExpired(ID);
    }

    // ---- Isolation between bounties
    function test_bountiesAreIsolated() public {
        bytes32 id2 = keccak256("bounty-2");
        _fund(ID, HUNDRED, 2000);
        _fund(id2, 50e6, 5000);
        vm.prank(funder);
        escrow.releaseDeveloper(ID, MERGE);

        (,, uint256 locked2,) = escrow.totals(id2);
        assertEq(locked2, 50e6);
        assertEq(usd.balanceOf(address(escrow)), 20e6 + 50e6);

        vm.warp(block.timestamp + 7 days);
        escrow.refundExpired(id2);
        (,, uint256 locked1,) = escrow.totals(ID);
        assertEq(locked1, 20e6, "refunding bounty 2 must not touch bounty 1");
        _assertInvariant(ID);
        _assertInvariant(id2);
    }

    // ---- Attestations: a signed proof from the bounty's attestor releases one share
    function _fundAttested(uint256 attKey) internal returns (address att) {
        att = vm.addr(attKey);
        vm.prank(funder);
        escrow.fund(ID, BountwinEscrow.Terms(TERMS, dev, rev, att, HUNDRED, 2000, uint64(block.timestamp + 7 days)));
    }

    function _sign(uint256 key, bytes32 id, uint8 kind, bytes32 ev, uint256 deadline) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, escrow.releaseDigest(id, kind, ev, deadline));
        return abi.encodePacked(r, s, v);
    }

    function test_attestedFlowPaysReviewerBeforeTheFix() public {
        uint256 attKey = 0xA77E57;
        address att = _fundAttested(attKey);
        uint256 dl = block.timestamp + 1 hours;

        // anyone can relay the attestation; the reviewer is paid while the developer share stays locked
        bytes memory reviewProof = _sign(attKey, ID, 0, EVIDENCE, dl);
        bytes memory mergeProof = _sign(attKey, ID, 1, MERGE, dl);
        vm.expectEmit(true, true, false, true);
        emit BountwinEscrow.Attested(ID, 0, att, stranger);
        vm.prank(stranger);
        escrow.releaseWithAttestation(ID, 0, EVIDENCE, dl, reviewProof);
        assertEq(usd.balanceOf(rev), 20e6);
        assertEq(usd.balanceOf(stranger), 0);
        (, uint256 paid, uint256 locked,) = escrow.totals(ID);
        assertEq(paid, 20e6);
        assertEq(locked, 80e6);

        vm.prank(rev); // the worker itself can submit its own proof too
        escrow.releaseWithAttestation(ID, 1, MERGE, dl, mergeProof);
        assertEq(usd.balanceOf(dev), 80e6);
        assertEq(usd.balanceOf(address(escrow)), 0);
        _assertInvariant(ID);
    }

    function test_attestationRejections() public {
        uint256 attKey = 0xA77E57;
        _fundAttested(attKey);
        uint256 dl = block.timestamp + 1 hours;
        bytes memory good = _sign(attKey, ID, 0, EVIDENCE, dl);
        bytes memory wrongSigner = _sign(0xBAD, ID, 0, EVIDENCE, dl);
        bytes memory kind2 = _sign(attKey, ID, 2, EVIDENCE, dl);
        bytes memory zeroEv = _sign(attKey, ID, 0, bytes32(0), dl);
        bytes memory late = _sign(attKey, ID, 1, MERGE, dl);

        vm.expectRevert(BountwinEscrow.InvalidAttestation.selector); // wrong signer
        escrow.releaseWithAttestation(ID, 0, EVIDENCE, dl, wrongSigner);
        vm.expectRevert(BountwinEscrow.InvalidAttestation.selector); // evidence swapped after signing
        escrow.releaseWithAttestation(ID, 0, MERGE, dl, good);
        vm.expectRevert(BountwinEscrow.InvalidAttestation.selector); // review proof used for the developer share
        escrow.releaseWithAttestation(ID, 1, EVIDENCE, dl, good);
        vm.expectRevert(BountwinEscrow.InvalidAttestation.selector); // garbage signature
        escrow.releaseWithAttestation(ID, 0, EVIDENCE, dl, hex"1234");
        vm.expectRevert(BountwinEscrow.InvalidKind.selector);
        escrow.releaseWithAttestation(ID, 2, EVIDENCE, dl, kind2);
        vm.expectRevert(BountwinEscrow.ZeroValue.selector);
        escrow.releaseWithAttestation(ID, 0, bytes32(0), dl, zeroEv);

        escrow.releaseWithAttestation(ID, 0, EVIDENCE, dl, good);
        vm.expectRevert(BountwinEscrow.ShareNotLocked.selector); // replay
        escrow.releaseWithAttestation(ID, 0, EVIDENCE, dl, good);

        vm.warp(dl + 1);
        vm.expectRevert(BountwinEscrow.AttestationExpired.selector);
        escrow.releaseWithAttestation(ID, 1, MERGE, dl, late);
    }

    function test_attestationStopsAtBountyExpiry() public {
        uint256 attKey = 0xA77E57;
        _fundAttested(attKey);
        uint256 dl = block.timestamp + 30 days;
        bytes memory sig = _sign(attKey, ID, 1, MERGE, dl);
        vm.warp(block.timestamp + 7 days);
        vm.expectRevert(BountwinEscrow.Expired.selector);
        escrow.releaseWithAttestation(ID, 1, MERGE, dl, sig);
        escrow.refundExpired(ID); // the locked total still only goes back to the funder
        assertEq(usd.balanceOf(funder), 1_000e6);
    }

    function test_noAttestorMeansManualOnly() public {
        _fund(ID, HUNDRED, 2000);
        uint256 dl = block.timestamp + 1 hours;
        bytes memory sig = _sign(0xA77E57, ID, 0, EVIDENCE, dl);
        vm.expectRevert(BountwinEscrow.NoAttestor.selector);
        escrow.releaseWithAttestation(ID, 0, EVIDENCE, dl, sig);
    }

    function test_attestorCannotBeARecipientButCanBeTheFunder() public {
        uint64 exp = uint64(block.timestamp + 1 days);
        vm.startPrank(funder);
        vm.expectRevert(BountwinEscrow.DuplicateRole.selector);
        escrow.fund(ID, BountwinEscrow.Terms(TERMS, dev, rev, rev, HUNDRED, 2000, exp));
        vm.expectRevert(BountwinEscrow.DuplicateRole.selector);
        escrow.fund(ID, BountwinEscrow.Terms(TERMS, dev, rev, dev, HUNDRED, 2000, exp));
        escrow.fund(ID, BountwinEscrow.Terms(TERMS, dev, rev, funder, HUNDRED, 2000, exp));
        vm.stopPrank();
        assertEq(escrow.getBounty(ID).attestor, funder);
    }

    function test_funderCanStillReleaseManuallyWithAnAttestor() public {
        _fundAttested(0xA77E57);
        vm.prank(funder);
        escrow.releaseReview(ID, EVIDENCE);
        assertEq(usd.balanceOf(rev), 20e6);
    }

    // ---- Permit funding: one signature instead of approve + fund
    function _permitSig(uint256 key, address owner, uint256 value, uint256 deadline)
        internal
        view
        returns (uint8 v, bytes32 r, bytes32 s)
    {
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"),
                owner,
                address(escrow),
                value,
                usd.nonces(owner),
                deadline
            )
        );
        (v, r, s) = vm.sign(key, keccak256(abi.encodePacked("\x19\x01", usd.DOMAIN_SEPARATOR(), structHash)));
    }

    function test_fundWithPermit() public {
        (address owner, uint256 key) = makeAddrAndKey("permit-funder");
        usd.mint(owner, HUNDRED);
        uint256 dl = block.timestamp + 1 hours;
        (uint8 v, bytes32 r, bytes32 s) = _permitSig(key, owner, HUNDRED, dl);
        vm.prank(owner);
        escrow.fundWithPermit(ID, _t(TERMS, dev, rev, HUNDRED, 2000, uint64(block.timestamp + 1 days)), dl, v, r, s);
        assertEq(usd.balanceOf(address(escrow)), HUNDRED);
        assertEq(usd.allowance(owner, address(escrow)), 0);
        assertEq(escrow.getBounty(ID).funder, owner);
    }

    function test_fundWithPermitSurvivesAFrontRunPermit() public {
        (address owner, uint256 key) = makeAddrAndKey("permit-funder");
        usd.mint(owner, HUNDRED);
        uint256 dl = block.timestamp + 1 hours;
        (uint8 v, bytes32 r, bytes32 s) = _permitSig(key, owner, HUNDRED, dl);
        usd.permit(owner, address(escrow), HUNDRED, dl, v, r, s); // someone submits the permit first
        vm.prank(owner);
        escrow.fundWithPermit(ID, _t(TERMS, dev, rev, HUNDRED, 2000, uint64(block.timestamp + 1 days)), dl, v, r, s);
        assertEq(usd.balanceOf(address(escrow)), HUNDRED);
    }

    function test_badPermitWithoutAllowanceFails() public {
        (address owner,) = makeAddrAndKey("permit-funder");
        usd.mint(owner, HUNDRED);
        vm.prank(owner);
        vm.expectRevert(); // permit ignored, transferFrom has no allowance
        escrow.fundWithPermit(ID, _t(TERMS, dev, rev, HUNDRED, 2000, uint64(block.timestamp + 1 days)), 0, 27, bytes32(0), bytes32(0));
    }

    // ---- Fuzz: split math + invariant across any sequence
    function testFuzz_splitAndInvariant(uint96 total, uint16 bps, uint8 ops) public {
        bps = uint16(bound(bps, 1, 9_999));
        total = uint96(bound(total, 10_000, 1_000e6));
        uint256 r = (uint256(total) * bps) / 10_000;
        vm.assume(r > 0 && total - r > 0);
        _fund(ID, total, bps);

        BountwinEscrow.Bounty memory b = escrow.getBounty(ID);
        assertEq(b.reviewerAmount, r);
        assertEq(uint256(b.developerAmount) + b.reviewerAmount, total);

        if (ops & 1 != 0) {
            vm.prank(funder);
            escrow.releaseReview(ID, EVIDENCE);
        }
        if (ops & 2 != 0) {
            vm.prank(funder);
            escrow.releaseDeveloper(ID, MERGE);
        }
        _assertInvariant(ID);
        if (ops & 3 != 3) {
            vm.warp(block.timestamp + 7 days);
            escrow.refundExpired(ID);
            _assertInvariant(ID);
            (,, uint256 locked,) = escrow.totals(ID);
            assertEq(locked, 0);
        }
        assertEq(usd.balanceOf(address(escrow)), 0);
    }
}
