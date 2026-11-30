// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title BountwinEscrow
/// @notice One GitHub issue, two independent payouts. A funder locks `total` of a single
///         immutable ERC-20 and later releases the reviewer share and the developer share
///         separately. Unreleased shares can be refunded to the funder once the bounty expires.
/// @dev Trust boundary: the contract cannot read GitHub. It only stores the digest of the
///      evidence the funder approved. There is no admin and no withdrawal path other than
///      release-to-stored-recipient and refund-to-funder.
contract BountwinEscrow is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Share {
        None,
        Locked,
        Paid,
        Refunded
    }

    struct Bounty {
        address funder;
        address developer;
        address reviewer;
        uint64 expiresAt;
        uint16 reviewerBps;
        Share developerShare;
        Share reviewerShare;
        uint128 developerAmount;
        uint128 reviewerAmount;
        bytes32 termsHash;
    }

    uint16 public constant BPS = 10_000;

    IERC20 public immutable token;

    mapping(bytes32 id => Bounty) private _bounties;

    event Funded(
        bytes32 indexed id,
        address indexed funder,
        bytes32 termsHash,
        address developer,
        address reviewer,
        uint256 developerAmount,
        uint256 reviewerAmount,
        uint64 expiresAt
    );
    event ReviewReleased(bytes32 indexed id, address indexed reviewer, uint256 amount, bytes32 evidenceHash);
    event DeveloperReleased(bytes32 indexed id, address indexed developer, uint256 amount, bytes32 mergeEvidenceHash);
    event Refunded(bytes32 indexed id, address indexed funder, uint256 amount);

    error IdAlreadyUsed();
    error ZeroValue();
    error ZeroAddress();
    error DuplicateRole();
    error InvalidBps();
    error ZeroShare();
    error ExpiryInPast();
    error AmountTooLarge();
    error TransferMismatch();
    error UnknownBounty();
    error NotFunder();
    error Expired();
    error NotExpired();
    error ShareNotLocked();
    error NothingToRefund();

    constructor(IERC20 token_) {
        if (address(token_) == address(0)) revert ZeroAddress();
        token = token_;
    }

    /// @notice Lock `total` units for one bounty. Terms are fixed from this point on.
    function fund(
        bytes32 id,
        bytes32 termsHash,
        address developer,
        address reviewer,
        uint256 total,
        uint16 reviewerBps,
        uint64 expiresAt
    ) external nonReentrant {
        if (id == bytes32(0) || termsHash == bytes32(0) || total == 0) revert ZeroValue();
        if (_bounties[id].funder != address(0)) revert IdAlreadyUsed();
        if (developer == address(0) || reviewer == address(0)) revert ZeroAddress();
        if (developer == reviewer || developer == msg.sender || reviewer == msg.sender) revert DuplicateRole();
        if (reviewerBps == 0 || reviewerBps >= BPS) revert InvalidBps();
        if (expiresAt <= block.timestamp) revert ExpiryInPast();
        if (total > type(uint128).max) revert AmountTooLarge();

        uint256 reviewerAmount = (total * reviewerBps) / BPS; // floor
        uint256 developerAmount = total - reviewerAmount;
        if (reviewerAmount == 0 || developerAmount == 0) revert ZeroShare();

        _bounties[id] = Bounty({
            funder: msg.sender,
            developer: developer,
            reviewer: reviewer,
            expiresAt: expiresAt,
            reviewerBps: reviewerBps,
            developerShare: Share.Locked,
            reviewerShare: Share.Locked,
            // casting to uint128 is safe: total <= type(uint128).max is checked above and both shares are <= total
            // forge-lint: disable-next-line(unsafe-typecast)
            developerAmount: uint128(developerAmount),
            // forge-lint: disable-next-line(unsafe-typecast)
            reviewerAmount: uint128(reviewerAmount),
            termsHash: termsHash
        });

        // Reject fee-on-transfer / rebasing behaviour: the escrow must hold exactly `total`.
        uint256 before = token.balanceOf(address(this));
        token.safeTransferFrom(msg.sender, address(this), total);
        if (token.balanceOf(address(this)) - before != total) revert TransferMismatch();

        emit Funded(id, msg.sender, termsHash, developer, reviewer, developerAmount, reviewerAmount, expiresAt);
    }

    /// @notice Pay the reviewer share. Valid even if the code still needs changes.
    function releaseReview(bytes32 id, bytes32 evidenceHash) external nonReentrant {
        Bounty storage b = _releasable(id, evidenceHash);
        if (b.reviewerShare != Share.Locked) revert ShareNotLocked();
        b.reviewerShare = Share.Paid;
        uint256 amount = b.reviewerAmount;
        token.safeTransfer(b.reviewer, amount);
        emit ReviewReleased(id, b.reviewer, amount, evidenceHash);
    }

    /// @notice Pay the developer share after the funder confirmed the matching PR was merged.
    function releaseDeveloper(bytes32 id, bytes32 mergeEvidenceHash) external nonReentrant {
        Bounty storage b = _releasable(id, mergeEvidenceHash);
        if (b.developerShare != Share.Locked) revert ShareNotLocked();
        b.developerShare = Share.Paid;
        uint256 amount = b.developerAmount;
        token.safeTransfer(b.developer, amount);
        emit DeveloperReleased(id, b.developer, amount, mergeEvidenceHash);
    }

    /// @notice After expiry anyone may return every still-locked share to the funder.
    function refundExpired(bytes32 id) external nonReentrant {
        Bounty storage b = _bounties[id];
        if (b.funder == address(0)) revert UnknownBounty();
        if (block.timestamp < b.expiresAt) revert NotExpired();

        uint256 amount;
        if (b.reviewerShare == Share.Locked) {
            b.reviewerShare = Share.Refunded;
            amount += b.reviewerAmount;
        }
        if (b.developerShare == Share.Locked) {
            b.developerShare = Share.Refunded;
            amount += b.developerAmount;
        }
        if (amount == 0) revert NothingToRefund();

        token.safeTransfer(b.funder, amount);
        emit Refunded(id, b.funder, amount);
    }

    function getBounty(bytes32 id) external view returns (Bounty memory) {
        return _bounties[id];
    }

    /// @notice funded = developerPaid + reviewerPaid + locked + refunded, per bounty.
    function totals(bytes32 id)
        external
        view
        returns (uint256 funded, uint256 paid, uint256 locked, uint256 refunded)
    {
        Bounty storage b = _bounties[id];
        funded = uint256(b.developerAmount) + b.reviewerAmount;
        (paid, locked, refunded) = _bucket(b.reviewerShare, b.reviewerAmount, paid, locked, refunded);
        (paid, locked, refunded) = _bucket(b.developerShare, b.developerAmount, paid, locked, refunded);
    }

    function _bucket(Share s, uint256 amount, uint256 paid, uint256 locked, uint256 refunded)
        private
        pure
        returns (uint256, uint256, uint256)
    {
        if (s == Share.Paid) paid += amount;
        else if (s == Share.Locked) locked += amount;
        else if (s == Share.Refunded) refunded += amount;
        return (paid, locked, refunded);
    }

    function _releasable(bytes32 id, bytes32 evidenceHash) private view returns (Bounty storage b) {
        b = _bounties[id];
        if (b.funder == address(0)) revert UnknownBounty();
        if (msg.sender != b.funder) revert NotFunder();
        if (block.timestamp >= b.expiresAt) revert Expired();
        if (evidenceHash == bytes32(0)) revert ZeroValue();
    }
}
