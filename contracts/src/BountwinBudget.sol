// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Permit.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {BountwinEscrow} from "./BountwinEscrow.sol";

/// @title BountwinBudget
/// @notice A maintainer deposits a budget once, then gives a session key (for example the Bountwin keeper)
///         a scoped permission to fund Bountwin escrow bounties on their behalf, without a signature per
///         bounty. The permission is capped per period and per bounty, expires, pins the attestor, can only
///         fund the Bountwin escrow, and is revoked in one transaction.
/// @dev One shared contract for all maintainers. No owner, no admin key, no upgrade path. Budget money
///      leaves only to the escrow (when a session funds a bounty) or to its owner (withdraw). The escrow
///      records this contract as the bounty's funder, so manual releases go through `releaseReview` /
///      `releaseDeveloper` here (owner only) and expired refunds come back here, credited by
///      `reclaimExpired`. Attestation releases go straight to the escrow, unchanged.
contract BountwinBudget is ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice What a session key may do with one owner's budget.
    struct Session {
        uint128 capPerPeriod; // max total funded per period
        uint128 maxPerBounty; // max t.total per bounty
        uint128 spentInPeriod; // funded so far in the current period
        uint64 periodSeconds; // length of a period, > 0
        uint64 periodStart; // start of the current period
        uint64 expiresAt; // the session is invalid at and after this time
        uint64 maxBountyDuration; // t.expiresAt must be <= block.timestamp + maxBountyDuration
        address attestor; // t.attestor must equal this (non-zero)
        bool revoked;
    }

    BountwinEscrow public immutable escrow;
    IERC20 public immutable token;

    /// @notice Deposited and not committed to a bounty, per owner.
    mapping(address owner => uint256) public balanceOf;
    /// @notice Sum of all `balanceOf` (always <= the token balance of this contract).
    uint256 public totalBalance;
    mapping(address owner => mapping(address key => Session)) public sessions;
    /// @notice Bounties this contract funded, and whose budget paid for them.
    mapping(bytes32 id => address owner) public bountyOwner;
    /// @notice True once an expired bounty's refund has been credited back to its owner's balance.
    mapping(bytes32 id => bool) public refundCredited;

    event Deposited(address indexed owner, uint256 amount);
    event Withdrawn(address indexed owner, address indexed to, uint256 amount);
    event SessionSet(
        address indexed owner,
        address indexed key,
        uint128 capPerPeriod,
        uint128 maxPerBounty,
        uint64 periodSeconds,
        uint64 expiresAt,
        uint64 maxBountyDuration,
        address attestor
    );
    event SessionRevoked(address indexed owner, address indexed key);
    event BountyFunded(address indexed owner, address indexed key, bytes32 indexed id, uint256 total);
    event ReleasedByOwner(address indexed owner, bytes32 indexed id, uint8 kind);
    event RefundCredited(address indexed owner, bytes32 indexed id, uint256 amount);

    error ZeroAddress();
    error ZeroValue();
    error TokenMismatch();
    error TransferMismatch();
    error InsufficientBalance();
    error InvalidSession();
    error NoSession();
    error SessionIsRevoked();
    error SessionExpired();
    error OverMaxPerBounty();
    error OverPeriodCap();
    error WrongAttestor();
    error RecipientIsKeyOrOwner();
    error BountyTooLong();
    error AlreadyFunded();
    error NotBountyOwner();
    error UnknownBounty();
    error AlreadyCredited();
    error NothingToReclaim();
    error AllowanceLeft();

    constructor(BountwinEscrow escrow_, IERC20 token_) {
        if (address(escrow_) == address(0) || address(token_) == address(0)) revert ZeroAddress();
        if (address(escrow_.token()) != address(token_)) revert TokenMismatch();
        escrow = escrow_;
        token = token_;
    }

    // ------------------------------------------------------------------ owner: money

    /// @notice Add `amount` to the caller's budget after an ERC-20 approval.
    function deposit(uint256 amount) external nonReentrant {
        _deposit(amount);
    }

    /// @notice Same as `deposit`, with an EIP-2612 permit (tUSD8 supports it). A failed permit, for example
    ///         front-run with the same signature, is ignored: the transfer still needs the allowance.
    function depositWithPermit(uint256 amount, uint256 deadline, uint8 v, bytes32 r, bytes32 s) external nonReentrant {
        try IERC20Permit(address(token)).permit(msg.sender, address(this), amount, deadline, v, r, s) {} catch {}
        _deposit(amount);
    }

    function _deposit(uint256 amount) private {
        if (amount == 0) revert ZeroValue();
        uint256 before = token.balanceOf(address(this));
        token.safeTransferFrom(msg.sender, address(this), amount);
        // Fee-on-transfer and rebasing tokens would break the accounting.
        if (token.balanceOf(address(this)) - before != amount) revert TransferMismatch();
        balanceOf[msg.sender] += amount;
        totalBalance += amount;
        emit Deposited(msg.sender, amount);
    }

    /// @notice Take money out of the caller's own budget. Money already locked in an escrow bounty is not part of it.
    function withdraw(uint256 amount, address to) external nonReentrant {
        if (to == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroValue();
        if (amount > balanceOf[msg.sender]) revert InsufficientBalance();
        balanceOf[msg.sender] -= amount;
        totalBalance -= amount;
        token.safeTransfer(to, amount);
        emit Withdrawn(msg.sender, to, amount);
    }

    // ------------------------------------------------------------------ owner: sessions

    /// @notice Create or replace the caller's session for `key`. Replacing resets the spend of the period.
    function setSession(
        address key,
        uint128 capPerPeriod,
        uint128 maxPerBounty,
        uint64 periodSeconds,
        uint64 expiresAt,
        uint64 maxBountyDuration,
        address attestor
    ) external {
        if (key == address(0) || attestor == address(0)) revert ZeroAddress();
        if (
            key == msg.sender || periodSeconds == 0 || capPerPeriod == 0 || maxPerBounty == 0
                || maxPerBounty > capPerPeriod || maxBountyDuration == 0 || expiresAt <= block.timestamp
        ) revert InvalidSession();
        sessions[msg.sender][key] = Session({
            capPerPeriod: capPerPeriod,
            maxPerBounty: maxPerBounty,
            spentInPeriod: 0,
            periodSeconds: periodSeconds,
            periodStart: uint64(block.timestamp),
            expiresAt: expiresAt,
            maxBountyDuration: maxBountyDuration,
            attestor: attestor,
            revoked: false
        });
        emit SessionSet(msg.sender, key, capPerPeriod, maxPerBounty, periodSeconds, expiresAt, maxBountyDuration, attestor);
    }

    /// @notice Revoke the caller's session for `key`, effective immediately.
    function revokeSession(address key) external {
        Session storage s = sessions[msg.sender][key];
        if (s.expiresAt == 0) revert NoSession();
        s.revoked = true;
        emit SessionRevoked(msg.sender, key);
    }

    // ------------------------------------------------------------------ owner: releases (this contract is the funder)

    /// @notice Pay the reviewer share of a bounty this budget funded. Only the budget's owner, never a session key.
    function releaseReview(bytes32 id, bytes32 evidenceHash) external nonReentrant {
        if (bountyOwner[id] != msg.sender) revert NotBountyOwner();
        escrow.releaseReview(id, evidenceHash);
        emit ReleasedByOwner(msg.sender, id, 0);
    }

    /// @notice Pay the developer share of a bounty this budget funded. Only the budget's owner, never a session key.
    function releaseDeveloper(bytes32 id, bytes32 mergeEvidenceHash) external nonReentrant {
        if (bountyOwner[id] != msg.sender) revert NotBountyOwner();
        escrow.releaseDeveloper(id, mergeEvidenceHash);
        emit ReleasedByOwner(msg.sender, id, 1);
    }

    // ------------------------------------------------------------------ session key: funding

    /// @notice Fund one escrow bounty from `owner`'s budget. Called by a session key of that owner.
    function fundBounty(address owner, bytes32 id, BountwinEscrow.Terms calldata t) external nonReentrant {
        Session storage s = sessions[owner][msg.sender];
        if (s.expiresAt == 0) revert NoSession();
        if (s.revoked) revert SessionIsRevoked();
        if (block.timestamp >= s.expiresAt) revert SessionExpired();
        if (block.timestamp >= uint256(s.periodStart) + s.periodSeconds) {
            // Move to the period that contains now, keeping period boundaries fixed.
            uint256 elapsed = (block.timestamp - s.periodStart) / s.periodSeconds * s.periodSeconds;
            // forge-lint: disable-next-line(unsafe-typecast)
            s.periodStart = uint64(s.periodStart + elapsed);
            s.spentInPeriod = 0;
        }
        if (t.total > s.maxPerBounty) revert OverMaxPerBounty();
        if (uint256(s.spentInPeriod) + t.total > s.capPerPeriod) revert OverPeriodCap();
        if (t.total > balanceOf[owner]) revert InsufficientBalance();
        if (t.attestor != s.attestor) revert WrongAttestor();
        if (t.developer == msg.sender || t.reviewer == msg.sender || t.developer == owner || t.reviewer == owner) {
            revert RecipientIsKeyOrOwner();
        }
        if (t.expiresAt > block.timestamp + s.maxBountyDuration) revert BountyTooLong();
        if (bountyOwner[id] != address(0)) revert AlreadyFunded();

        balanceOf[owner] -= t.total;
        totalBalance -= t.total;
        // casting is safe: t.total <= maxPerBounty, a uint128
        // forge-lint: disable-next-line(unsafe-typecast)
        s.spentInPeriod += uint128(t.total);
        bountyOwner[id] = owner;

        token.forceApprove(address(escrow), t.total);
        escrow.fund(id, t);
        if (token.allowance(address(this), address(escrow)) != 0) revert AllowanceLeft();
        emit BountyFunded(owner, msg.sender, id, t.total);
    }

    // ------------------------------------------------------------------ anyone: refunds

    /// @notice After a bounty this budget funded expires, return its unpaid shares to the owner's balance.
    ///         Works whether or not someone already called `refundExpired` on the escrow directly.
    function reclaimExpired(bytes32 id) external nonReentrant {
        address owner = bountyOwner[id];
        if (owner == address(0)) revert UnknownBounty();
        if (refundCredited[id]) revert AlreadyCredited();
        BountwinEscrow.Bounty memory b = escrow.getBounty(id);
        if (b.reviewerShare == BountwinEscrow.Share.Locked || b.developerShare == BountwinEscrow.Share.Locked) {
            escrow.refundExpired(id); // reverts NotExpired before expiry; the refund comes to this contract
        }
        (,,, uint256 refunded) = escrow.totals(id);
        if (refunded == 0) revert NothingToReclaim();
        refundCredited[id] = true;
        balanceOf[owner] += refunded;
        totalBalance += refunded;
        emit RefundCredited(owner, id, refunded);
    }

    // ------------------------------------------------------------------ views

    function sessionOf(address owner, address key) external view returns (Session memory) {
        return sessions[owner][key];
    }

    /// @notice What `key` can still fund for `owner` right now (0 if the session is missing, revoked or expired).
    function availableToFund(address owner, address key) external view returns (uint256) {
        Session memory s = sessions[owner][key];
        if (s.expiresAt == 0 || s.revoked || block.timestamp >= s.expiresAt) return 0;
        uint256 spent = block.timestamp >= uint256(s.periodStart) + s.periodSeconds ? 0 : s.spentInPeriod;
        uint256 left = s.capPerPeriod - spent;
        if (left > s.maxPerBounty) left = s.maxPerBounty;
        return left < balanceOf[owner] ? left : balanceOf[owner];
    }
}
