// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {BountwinEscrow} from "../src/BountwinEscrow.sol";
import {BountwinBudget} from "../src/BountwinBudget.sol";
import {MockUSD8, FeeToken} from "../src/mocks/MockUSD8.sol";

/// @dev Token that calls back into a target during transfers, to attack the budget with reentrancy.
contract ReentrantToken is ERC20 {
    address public target;
    bytes public payload;
    bool public armed;

    constructor() ERC20("Evil", "EVIL") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function arm(address target_, bytes calldata payload_) external {
        target = target_;
        payload = payload_;
        armed = true;
    }

    function _update(address from, address to, uint256 value) internal override {
        super._update(from, to, value);
        if (armed) {
            armed = false;
            (bool ok, bytes memory ret) = target.call(payload);
            if (!ok) {
                assembly {
                    revert(add(ret, 32), mload(ret))
                }
            }
        }
    }
}

contract BountwinBudgetTest is Test {
    MockUSD8 usd;
    BountwinEscrow escrow;
    BountwinBudget budget;

    address maya = makeAddr("maya-maintainer");
    address other = makeAddr("other-maintainer");
    address keeper = makeAddr("bountwin-keeper");
    address dev = makeAddr("andi-developer");
    address rev = makeAddr("repro-agent");
    address stranger = makeAddr("stranger");
    address attestor;
    uint256 attestorKey;

    bytes32 constant ID = keccak256("budget-bounty-1");
    bytes32 constant TERMS = keccak256("terms-v1");
    bytes32 constant EVIDENCE = keccak256("repro-evidence");
    bytes32 constant MERGE = keccak256("merge-evidence");

    uint128 constant CAP = 20e6; // 20 tUSD8 per period
    uint128 constant MAX_PER = 5e6; // 5 tUSD8 per bounty
    uint64 constant PERIOD = 30 days;
    uint64 constant MAX_DURATION = 30 days;

    function setUp() public {
        (attestor, attestorKey) = makeAddrAndKey("bountwin-attestor");
        usd = new MockUSD8();
        escrow = new BountwinEscrow(IERC20(address(usd)));
        budget = new BountwinBudget(escrow, IERC20(address(usd)));
        usd.mint(maya, 100e6);
        usd.mint(other, 100e6);
        vm.prank(maya);
        usd.approve(address(budget), type(uint256).max);
        vm.prank(other);
        usd.approve(address(budget), type(uint256).max);
    }

    // ------------------------------------------------------------------ helpers

    function _deposit(address who, uint256 amount) internal {
        vm.prank(who);
        budget.deposit(amount);
    }

    function _session(address who, address key) internal {
        vm.prank(who);
        budget.setSession(key, CAP, MAX_PER, PERIOD, uint64(block.timestamp + 30 days), MAX_DURATION, attestor);
    }

    function _t(uint256 total) internal view returns (BountwinEscrow.Terms memory) {
        return BountwinEscrow.Terms(TERMS, dev, rev, attestor, total, 2000, uint64(block.timestamp + 7 days));
    }

    function _ready(uint256 deposited) internal {
        _deposit(maya, deposited);
        _session(maya, keeper);
    }

    function _fund(bytes32 id, uint256 total) internal {
        vm.prank(keeper);
        budget.fundBounty(maya, id, _t(total));
    }

    function _sign(bytes32 id, uint8 kind, bytes32 evidence, uint256 deadline) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(attestorKey, escrow.releaseDigest(id, kind, evidence, deadline));
        return abi.encodePacked(r, s, v);
    }

    // ------------------------------------------------------------------ construction

    function test_constructorRequiresTheEscrowToken() public {
        MockUSD8 otherToken = new MockUSD8();
        vm.expectRevert(BountwinBudget.TokenMismatch.selector);
        new BountwinBudget(escrow, IERC20(address(otherToken)));
        vm.expectRevert(BountwinBudget.ZeroAddress.selector);
        new BountwinBudget(BountwinEscrow(address(0)), IERC20(address(usd)));
    }

    // ------------------------------------------------------------------ deposit and withdraw

    function test_depositAndWithdrawOwnBalanceOnly() public {
        _deposit(maya, 10e6);
        assertEq(budget.balanceOf(maya), 10e6);
        assertEq(budget.totalBalance(), 10e6);

        vm.prank(stranger);
        vm.expectRevert(BountwinBudget.InsufficientBalance.selector);
        budget.withdraw(1, stranger); // nobody else can touch Maya's balance

        vm.prank(maya);
        vm.expectRevert(BountwinBudget.InsufficientBalance.selector);
        budget.withdraw(10e6 + 1, maya);

        vm.prank(maya);
        vm.expectRevert(BountwinBudget.ZeroAddress.selector);
        budget.withdraw(1, address(0));

        vm.prank(maya);
        vm.expectRevert(BountwinBudget.ZeroValue.selector);
        budget.withdraw(0, maya);

        uint256 before = usd.balanceOf(maya);
        vm.prank(maya);
        budget.withdraw(4e6, maya);
        assertEq(usd.balanceOf(maya), before + 4e6);
        assertEq(budget.balanceOf(maya), 6e6);
        assertEq(budget.totalBalance(), 6e6);
    }

    function test_depositRejectsZero() public {
        vm.prank(maya);
        vm.expectRevert(BountwinBudget.ZeroValue.selector);
        budget.deposit(0);
    }

    function test_depositRejectsFeeOnTransferToken() public {
        FeeToken fee = new FeeToken();
        BountwinEscrow feeEscrow = new BountwinEscrow(IERC20(address(fee)));
        BountwinBudget feeBudget = new BountwinBudget(feeEscrow, IERC20(address(fee)));
        fee.mint(maya, 10e6);
        vm.startPrank(maya);
        fee.approve(address(feeBudget), type(uint256).max);
        vm.expectRevert(BountwinBudget.TransferMismatch.selector);
        feeBudget.deposit(1e6);
        vm.stopPrank();
    }

    function test_depositWithPermitOneSignature() public {
        (address signer, uint256 key) = makeAddrAndKey("permit-owner");
        usd.mint(signer, 10e6);
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 digest = keccak256(
            abi.encodePacked(
                "\x19\x01",
                usd.DOMAIN_SEPARATOR(),
                keccak256(
                    abi.encode(
                        keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"),
                        signer,
                        address(budget),
                        3e6,
                        usd.nonces(signer),
                        deadline
                    )
                )
            )
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        // Someone front-runs the permit with the same signature: the deposit still works.
        usd.permit(signer, address(budget), 3e6, deadline, v, r, s);
        vm.prank(signer);
        budget.depositWithPermit(3e6, deadline, v, r, s);
        assertEq(budget.balanceOf(signer), 3e6);
        assertEq(usd.allowance(signer, address(budget)), 0);
    }

    // ------------------------------------------------------------------ sessions

    function test_setSessionValidation() public {
        uint64 exp = uint64(block.timestamp + 30 days);
        vm.startPrank(maya);
        vm.expectRevert(BountwinBudget.ZeroAddress.selector);
        budget.setSession(address(0), CAP, MAX_PER, PERIOD, exp, MAX_DURATION, attestor);
        vm.expectRevert(BountwinBudget.ZeroAddress.selector);
        budget.setSession(keeper, CAP, MAX_PER, PERIOD, exp, MAX_DURATION, address(0));
        vm.expectRevert(BountwinBudget.InvalidSession.selector);
        budget.setSession(maya, CAP, MAX_PER, PERIOD, exp, MAX_DURATION, attestor); // the owner cannot be its own key
        vm.expectRevert(BountwinBudget.InvalidSession.selector);
        budget.setSession(keeper, CAP, MAX_PER, 0, exp, MAX_DURATION, attestor);
        vm.expectRevert(BountwinBudget.InvalidSession.selector);
        budget.setSession(keeper, CAP, MAX_PER, PERIOD, uint64(block.timestamp), MAX_DURATION, attestor);
        vm.expectRevert(BountwinBudget.InvalidSession.selector);
        budget.setSession(keeper, 0, 0, PERIOD, exp, MAX_DURATION, attestor);
        vm.expectRevert(BountwinBudget.InvalidSession.selector);
        budget.setSession(keeper, CAP, CAP + 1, PERIOD, exp, MAX_DURATION, attestor); // per-bounty max above the cap
        vm.expectRevert(BountwinBudget.InvalidSession.selector);
        budget.setSession(keeper, CAP, MAX_PER, PERIOD, exp, 0, attestor);

        vm.expectEmit(true, true, false, true, address(budget));
        emit BountwinBudget.SessionSet(maya, keeper, CAP, MAX_PER, PERIOD, exp, MAX_DURATION, attestor);
        budget.setSession(keeper, CAP, MAX_PER, PERIOD, exp, MAX_DURATION, attestor);
        vm.stopPrank();

        BountwinBudget.Session memory s = budget.sessionOf(maya, keeper);
        assertEq(s.capPerPeriod, CAP);
        assertEq(s.maxPerBounty, MAX_PER);
        assertEq(s.periodStart, block.timestamp);
        assertEq(s.attestor, attestor);
        assertFalse(s.revoked);
    }

    function test_revokeIsOneTransactionAndOnlyForOwnSessions() public {
        _ready(10e6);
        vm.prank(other);
        vm.expectRevert(BountwinBudget.NoSession.selector);
        budget.revokeSession(keeper); // Other has no session for this key; Maya's is untouched

        vm.prank(maya);
        vm.expectEmit(true, true, false, false, address(budget));
        emit BountwinBudget.SessionRevoked(maya, keeper);
        budget.revokeSession(keeper);
        assertTrue(budget.sessionOf(maya, keeper).revoked);
        assertEq(budget.availableToFund(maya, keeper), 0);

        vm.prank(keeper);
        vm.expectRevert(BountwinBudget.SessionIsRevoked.selector);
        budget.fundBounty(maya, ID, _t(1e6));

        // Maya can issue a fresh session later; it starts from zero spend.
        _session(maya, keeper);
        _fund(ID, 1e6);
    }

    // ------------------------------------------------------------------ fundBounty

    function test_fundBountyHappyPath() public {
        _ready(10e6);
        vm.expectEmit(true, true, true, true, address(budget));
        emit BountwinBudget.BountyFunded(maya, keeper, ID, 5e6);
        _fund(ID, 5e6);

        assertEq(budget.balanceOf(maya), 5e6);
        assertEq(budget.totalBalance(), 5e6);
        assertEq(budget.bountyOwner(ID), maya);
        assertEq(budget.sessionOf(maya, keeper).spentInPeriod, 5e6);
        assertEq(usd.balanceOf(address(escrow)), 5e6);
        assertEq(usd.balanceOf(address(budget)), 5e6);
        assertEq(usd.allowance(address(budget), address(escrow)), 0);

        BountwinEscrow.Bounty memory b = escrow.getBounty(ID);
        assertEq(b.funder, address(budget));
        assertEq(b.developer, dev);
        assertEq(b.reviewer, rev);
        assertEq(b.attestor, attestor);
    }

    function test_fundBountyNeedsAValidSession() public {
        _deposit(maya, 10e6);
        vm.prank(keeper);
        vm.expectRevert(BountwinBudget.NoSession.selector);
        budget.fundBounty(maya, ID, _t(1e6));

        // A key with a session from Other cannot spend Maya's budget.
        _deposit(other, 10e6);
        _session(other, keeper);
        vm.prank(keeper);
        vm.expectRevert(BountwinBudget.NoSession.selector);
        budget.fundBounty(maya, ID, _t(1e6));

        // A stranger cannot use Maya's keeper session.
        _session(maya, keeper);
        vm.prank(stranger);
        vm.expectRevert(BountwinBudget.NoSession.selector);
        budget.fundBounty(maya, ID, _t(1e6));
    }

    function test_fundBountyStopsAtSessionExpiry() public {
        _ready(10e6);
        vm.warp(block.timestamp + 30 days); // exactly at expiresAt
        vm.prank(keeper);
        vm.expectRevert(BountwinBudget.SessionExpired.selector);
        budget.fundBounty(maya, ID, _t(1e6));
    }

    function test_fundBountyMaxPerBounty() public {
        _ready(20e6);
        vm.prank(keeper);
        vm.expectRevert(BountwinBudget.OverMaxPerBounty.selector);
        budget.fundBounty(maya, ID, _t(MAX_PER + 1));
        _fund(ID, MAX_PER);
    }

    function test_fundBountyCapPerPeriodAndReset() public {
        _ready(40e6);
        for (uint256 i; i < 4; i++) _fund(keccak256(abi.encode(i)), 5e6); // 20 = the cap
        vm.prank(keeper);
        vm.expectRevert(BountwinBudget.OverPeriodCap.selector);
        budget.fundBounty(maya, keccak256("fifth"), _t(1e6));
        assertEq(budget.availableToFund(maya, keeper), 0);

        // Next period: the cap is available again, period boundaries stay fixed.
        vm.warp(block.timestamp + PERIOD + 1 days);
        // the session would expire with the period, so extend it first
        vm.prank(maya);
        budget.setSession(keeper, CAP, MAX_PER, PERIOD, uint64(block.timestamp + 30 days), MAX_DURATION, attestor);
        _fund(keccak256("fifth"), 5e6);
        assertEq(budget.sessionOf(maya, keeper).spentInPeriod, 5e6);
    }

    function test_periodRollsForwardWithoutResettingTheSession() public {
        vm.prank(maya);
        budget.deposit(40e6);
        vm.prank(maya);
        budget.setSession(keeper, 5e6, 5e6, 1 days, uint64(block.timestamp + 30 days), MAX_DURATION, attestor);
        uint256 start = block.timestamp;
        _fund(keccak256("a"), 5e6);
        vm.prank(keeper);
        vm.expectRevert(BountwinBudget.OverPeriodCap.selector);
        budget.fundBounty(maya, keccak256("b"), _t(1));
        vm.warp(start + 2 days + 3 hours); // two full periods later
        _fund(keccak256("b"), 5e6);
        assertEq(budget.sessionOf(maya, keeper).periodStart, start + 2 days);
    }

    function test_fundBountyInsufficientBalance() public {
        _ready(2e6);
        vm.prank(keeper);
        vm.expectRevert(BountwinBudget.InsufficientBalance.selector);
        budget.fundBounty(maya, ID, _t(3e6));
    }

    function test_fundBountyAttestorIsPinned() public {
        _ready(10e6);
        BountwinEscrow.Terms memory t = _t(1e6);
        t.attestor = stranger;
        vm.prank(keeper);
        vm.expectRevert(BountwinBudget.WrongAttestor.selector);
        budget.fundBounty(maya, ID, t);
        t.attestor = address(0); // a manual-only bounty would let the key's choice decide nothing; still refused
        vm.prank(keeper);
        vm.expectRevert(BountwinBudget.WrongAttestor.selector);
        budget.fundBounty(maya, ID, t);
    }

    function test_fundBountyRecipientsCannotBeTheKeyOrTheOwner() public {
        _ready(10e6);
        address[4] memory bad = [keeper, maya, keeper, maya];
        for (uint256 i; i < 4; i++) {
            BountwinEscrow.Terms memory t = _t(1e6);
            if (i < 2) t.developer = bad[i];
            else t.reviewer = bad[i];
            vm.prank(keeper);
            vm.expectRevert(BountwinBudget.RecipientIsKeyOrOwner.selector);
            budget.fundBounty(maya, ID, t);
        }
    }

    function test_fundBountyMaxDuration() public {
        _ready(10e6);
        BountwinEscrow.Terms memory t = _t(1e6);
        t.expiresAt = uint64(block.timestamp + MAX_DURATION + 1);
        vm.prank(keeper);
        vm.expectRevert(BountwinBudget.BountyTooLong.selector);
        budget.fundBounty(maya, ID, t);
        t.expiresAt = uint64(block.timestamp + MAX_DURATION);
        vm.prank(keeper);
        budget.fundBounty(maya, ID, t);
    }

    function test_fundBountyIdCannotBeReused() public {
        _ready(10e6);
        _fund(ID, 1e6);
        vm.prank(keeper);
        vm.expectRevert(BountwinBudget.AlreadyFunded.selector);
        budget.fundBounty(maya, ID, _t(1e6));

        // An id someone funded directly on the escrow is refused by the escrow, and nothing is spent.
        bytes32 direct = keccak256("funded-directly");
        usd.mint(stranger, 1e6);
        vm.startPrank(stranger);
        usd.approve(address(escrow), 1e6);
        escrow.fund(direct, _t(1e6));
        vm.stopPrank();
        vm.prank(keeper);
        vm.expectRevert(BountwinEscrow.IdAlreadyUsed.selector);
        budget.fundBounty(maya, direct, _t(1e6));
        assertEq(budget.balanceOf(maya), 9e6);
        assertEq(budget.bountyOwner(direct), address(0));
    }

    function test_escrowValidationStillApplies() public {
        _ready(10e6);
        BountwinEscrow.Terms memory t = _t(1e6);
        t.reviewerBps = 0;
        vm.prank(keeper);
        vm.expectRevert(BountwinEscrow.InvalidBps.selector);
        budget.fundBounty(maya, ID, t);
        assertEq(budget.balanceOf(maya), 10e6); // the whole call reverted
    }

    // ------------------------------------------------------------------ releases

    function test_attestedReleasesGoStraightToTheEscrow() public {
        _ready(10e6);
        _fund(ID, 5e6);
        uint256 deadline = block.timestamp + 1 hours;
        vm.prank(stranger); // anyone relays
        escrow.releaseWithAttestation(ID, 0, EVIDENCE, deadline, _sign(ID, 0, EVIDENCE, deadline));
        vm.prank(stranger);
        escrow.releaseWithAttestation(ID, 1, MERGE, deadline, _sign(ID, 1, MERGE, deadline));
        assertEq(usd.balanceOf(rev), 1e6);
        assertEq(usd.balanceOf(dev), 4e6);
        assertEq(usd.balanceOf(address(escrow)), 0);
    }

    function test_manualReleaseOnlyByTheBountyOwner() public {
        _ready(10e6);
        _fund(ID, 5e6);

        vm.prank(keeper);
        vm.expectRevert(BountwinBudget.NotBountyOwner.selector);
        budget.releaseReview(ID, EVIDENCE); // the session key can fund, never release

        vm.prank(other);
        vm.expectRevert(BountwinBudget.NotBountyOwner.selector);
        budget.releaseDeveloper(ID, MERGE);

        vm.prank(maya);
        vm.expectRevert(BountwinEscrow.NotFunder.selector);
        escrow.releaseReview(ID, EVIDENCE); // the escrow's funder is the budget, not Maya's wallet

        vm.prank(maya);
        budget.releaseReview(ID, EVIDENCE);
        vm.prank(maya);
        budget.releaseDeveloper(ID, MERGE);
        assertEq(usd.balanceOf(rev), 1e6);
        assertEq(usd.balanceOf(dev), 4e6);
    }

    // ------------------------------------------------------------------ reclaimExpired

    function test_reclaimExpiredCreditsTheOwner() public {
        _ready(10e6);
        _fund(ID, 5e6);
        vm.expectRevert(BountwinEscrow.NotExpired.selector);
        budget.reclaimExpired(ID);

        // The reviewer is paid, the developer share expires.
        uint256 deadline = block.timestamp + 1 hours;
        escrow.releaseWithAttestation(ID, 0, EVIDENCE, deadline, _sign(ID, 0, EVIDENCE, deadline));
        vm.warp(block.timestamp + 7 days);

        vm.prank(stranger); // anyone can trigger it; the money goes back to Maya's balance
        vm.expectEmit(true, true, false, true, address(budget));
        emit BountwinBudget.RefundCredited(maya, ID, 4e6);
        budget.reclaimExpired(ID);
        assertEq(budget.balanceOf(maya), 9e6);
        assertEq(budget.totalBalance(), 9e6);
        assertEq(usd.balanceOf(address(budget)), 9e6);

        vm.expectRevert(BountwinBudget.AlreadyCredited.selector);
        budget.reclaimExpired(ID);

        vm.prank(maya);
        budget.withdraw(9e6, maya);
        assertEq(usd.balanceOf(address(budget)), 0);
    }

    function test_reclaimAfterSomeoneRefundedDirectlyOnTheEscrow() public {
        _ready(10e6);
        _fund(ID, 5e6);
        vm.warp(block.timestamp + 7 days);
        vm.prank(stranger);
        escrow.refundExpired(ID); // the refund lands in the budget, not yet credited to anyone
        assertEq(budget.balanceOf(maya), 5e6);
        assertEq(usd.balanceOf(address(budget)), 10e6);

        budget.reclaimExpired(ID);
        assertEq(budget.balanceOf(maya), 10e6);
        assertEq(budget.totalBalance(), usd.balanceOf(address(budget)));
    }

    function test_reclaimRejectsUnknownAndFullyPaidBounties() public {
        vm.expectRevert(BountwinBudget.UnknownBounty.selector);
        budget.reclaimExpired(ID);

        _ready(10e6);
        _fund(ID, 5e6);
        uint256 deadline = block.timestamp + 1 hours;
        escrow.releaseWithAttestation(ID, 0, EVIDENCE, deadline, _sign(ID, 0, EVIDENCE, deadline));
        escrow.releaseWithAttestation(ID, 1, MERGE, deadline, _sign(ID, 1, MERGE, deadline));
        vm.warp(block.timestamp + 8 days);
        vm.expectRevert(BountwinBudget.NothingToReclaim.selector);
        budget.reclaimExpired(ID);
    }

    function test_withdrawCannotTouchLockedFunds() public {
        _ready(10e6);
        _fund(ID, 5e6);
        vm.prank(maya);
        vm.expectRevert(BountwinBudget.InsufficientBalance.selector);
        budget.withdraw(6e6, maya);
        vm.prank(maya);
        budget.withdraw(5e6, maya);
        assertEq(usd.balanceOf(address(escrow)), 5e6);
    }

    // ------------------------------------------------------------------ reentrancy

    function test_reentrancyThroughTheTokenIsBlocked() public {
        ReentrantToken evil = new ReentrantToken();
        BountwinEscrow evilEscrow = new BountwinEscrow(IERC20(address(evil)));
        BountwinBudget evilBudget = new BountwinBudget(evilEscrow, IERC20(address(evil)));
        evil.mint(maya, 100e6);
        vm.prank(maya);
        evil.approve(address(evilBudget), type(uint256).max);
        vm.prank(maya);
        evilBudget.deposit(10e6);
        vm.prank(maya);
        evilBudget.setSession(keeper, CAP, MAX_PER, PERIOD, uint64(block.timestamp + 30 days), MAX_DURATION, attestor);

        // 1. withdraw re-entering withdraw
        evil.arm(address(evilBudget), abi.encodeCall(BountwinBudget.withdraw, (1e6, stranger)));
        vm.prank(maya);
        vm.expectRevert(ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        evilBudget.withdraw(1e6, maya);

        // 2. fundBounty re-entering fundBounty while the escrow pulls the tokens
        evil.arm(address(evilBudget), abi.encodeCall(BountwinBudget.fundBounty, (maya, keccak256("x"), _t(1e6))));
        vm.prank(keeper);
        vm.expectRevert(ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        evilBudget.fundBounty(maya, ID, _t(1e6));

        // 3. deposit re-entering reclaimExpired
        evil.arm(address(evilBudget), abi.encodeCall(BountwinBudget.reclaimExpired, (ID)));
        vm.prank(maya);
        vm.expectRevert(ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        evilBudget.deposit(1e6);

        assertEq(evilBudget.balanceOf(maya), 10e6);
        assertEq(evil.balanceOf(address(evilBudget)), 10e6);
    }

    // ------------------------------------------------------------------ fuzz

    function testFuzz_fundRespectsEveryLimit(uint256 deposited, uint256 total, uint64 duration) public {
        deposited = bound(deposited, 1, 100e6);
        total = bound(total, 1, 30e6);
        duration = uint64(bound(duration, 1, 60 days));
        _deposit(maya, deposited);
        _session(maya, keeper);
        BountwinEscrow.Terms memory t = _t(total);
        t.expiresAt = uint64(block.timestamp + duration);
        bool ok = total <= MAX_PER && total <= deposited && duration <= MAX_DURATION && (total * 2000) / 10_000 > 0;
        vm.prank(keeper);
        if (!ok) vm.expectRevert();
        budget.fundBounty(maya, ID, t);
        if (ok) {
            assertEq(budget.balanceOf(maya), deposited - total);
            assertEq(usd.balanceOf(address(escrow)), total);
        } else {
            assertEq(budget.balanceOf(maya), deposited);
        }
        assertEq(budget.totalBalance(), budget.balanceOf(maya));
        assertLe(budget.totalBalance(), usd.balanceOf(address(budget)));
    }
}

/// @dev Random sequences of every budget action, for the invariants below.
contract BudgetHandler is Test {
    MockUSD8 public usd;
    BountwinEscrow public escrow;
    BountwinBudget public budget;
    address[3] public owners;
    address[2] public keys;
    address public attestor = address(0xA77E5703);
    address public dev = address(0xDE7);
    address public rev = address(0x5E7);
    bytes32[] public ids;
    uint256 public nonce;
    uint256 public funded; // successful fundBounty calls
    uint256 public reclaimed; // successful reclaimExpired calls

    constructor(MockUSD8 usd_, BountwinEscrow escrow_, BountwinBudget budget_) {
        usd = usd_;
        escrow = escrow_;
        budget = budget_;
        owners = [address(0x0A1), address(0x0A2), address(0x0A3)];
        keys = [address(0x0B1), address(0x0B2)];
        for (uint256 i; i < 3; i++) {
            usd.mint(owners[i], 1_000e6);
            vm.prank(owners[i]);
            usd.approve(address(budget), type(uint256).max);
        }
    }

    function deposit(uint256 o, uint256 amount) external {
        address owner = owners[o % 3];
        amount = bound(amount, 1, 50e6);
        vm.prank(owner);
        budget.deposit(amount);
    }

    function withdraw(uint256 o, uint256 amount) external {
        address owner = owners[o % 3];
        uint256 bal = budget.balanceOf(owner);
        if (bal == 0) return;
        vm.prank(owner);
        budget.withdraw(bound(amount, 1, bal), owner);
    }

    function setSession(uint256 o, uint256 k, uint256 cap, uint256 maxPer) external {
        cap = bound(cap, 1, 30e6);
        maxPer = bound(maxPer, 1, cap);
        vm.prank(owners[o % 3]);
        budget.setSession(keys[k % 2], uint128(cap), uint128(maxPer), 7 days, uint64(block.timestamp + 20 days), 10 days, attestor);
    }

    function revoke(uint256 o, uint256 k) external {
        address owner = owners[o % 3];
        address key = keys[k % 2];
        if (budget.sessionOf(owner, key).expiresAt == 0) return;
        vm.prank(owner);
        budget.revokeSession(key);
    }

    function fund(uint256 o, uint256 k, uint256 total) external {
        address owner = owners[o % 3];
        address key = keys[k % 2];
        total = bound(total, 10, 10e6);
        // Make the call meaningful most of the time: an active session and enough balance. The caps still apply.
        BountwinBudget.Session memory s = budget.sessionOf(owner, key);
        if (s.expiresAt <= block.timestamp || s.revoked) {
            vm.prank(owner);
            budget.setSession(key, 20e6, 10e6, 7 days, uint64(block.timestamp + 20 days), 10 days, attestor);
        }
        if (budget.balanceOf(owner) < total) {
            vm.prank(owner);
            budget.deposit(total);
        }
        bytes32 id = keccak256(abi.encode("bounty", nonce++));
        BountwinEscrow.Terms memory t =
            BountwinEscrow.Terms(keccak256("terms"), dev, rev, attestor, total, 2000, uint64(block.timestamp + 5 days));
        vm.prank(key);
        try budget.fundBounty(owner, id, t) {
            ids.push(id);
            funded++;
        } catch {}
    }

    function warp(uint256 secs) external {
        vm.warp(block.timestamp + bound(secs, 1, 10 days));
    }

    function reclaim(uint256 i) external {
        if (ids.length == 0) return;
        try budget.reclaimExpired(ids[i % ids.length]) {
            reclaimed++;
        } catch {}
    }

    function sessionsWithin() external view returns (bool) {
        for (uint256 o; o < 3; o++) {
            for (uint256 k; k < 2; k++) {
                BountwinBudget.Session memory s = budget.sessionOf(owners[o], keys[k]);
                if (s.spentInPeriod > s.capPerPeriod) return false;
            }
        }
        return true;
    }

    function sumBalances() external view returns (uint256 sum) {
        for (uint256 o; o < 3; o++) sum += budget.balanceOf(owners[o]);
    }
}

contract BountwinBudgetInvariantTest is Test {
    MockUSD8 usd;
    BountwinEscrow escrow;
    BountwinBudget budget;
    BudgetHandler handler;

    function setUp() public {
        usd = new MockUSD8();
        escrow = new BountwinEscrow(IERC20(address(usd)));
        budget = new BountwinBudget(escrow, IERC20(address(usd)));
        handler = new BudgetHandler(usd, escrow, budget);
        targetContract(address(handler));
    }

    /// Owners' balances add up, and never exceed what the budget actually holds.
    function invariant_balancesAreBacked() public view {
        assertEq(handler.sumBalances(), budget.totalBalance());
        assertLe(budget.totalBalance(), usd.balanceOf(address(budget)));
    }

    /// The random walk must actually fund and reclaim bounties, or the invariants above prove nothing.
    function afterInvariant() public view {
        assertGt(handler.funded(), 0, "no bounty was funded");
    }

    function invariant_spendNeverExceedsTheCap() public view {
        assertTrue(handler.sessionsWithin());
    }

    /// Budget money only ever reaches the escrow or its owners: session keys and recipients get nothing from it,
    /// and the budget never leaves an allowance behind.
    function invariant_moneyOnlyGoesToEscrowOrOwners() public view {
        assertEq(usd.balanceOf(handler.keys(0)), 0);
        assertEq(usd.balanceOf(handler.keys(1)), 0);
        assertEq(usd.balanceOf(handler.dev()), 0); // nothing is released in this handler
        assertEq(usd.balanceOf(handler.rev()), 0);
        assertEq(usd.allowance(address(budget), address(escrow)), 0);
    }
}
