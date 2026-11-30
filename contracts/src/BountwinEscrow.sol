// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Permit.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title BountwinEscrow
/// @notice One GitHub issue, two independent payouts. A funder locks `total` of a single immutable
///         ERC-20 and splits it into a reviewer share and a developer share. Each share is released
///         on its own, either by the funder or by a signed attestation from the attestor the funder
///         chose at funding time. Unreleased shares can be refunded to the funder once the bounty expires.
/// @dev Trust boundary: the contract cannot read GitHub. It stores the digest of the evidence that
///      released each share. An attestor can only release a still-locked share, to the recipient
///      stored at funding, before expiry, once. There is no admin and no other withdrawal path.
contract BountwinEscrow is ReentrancyGuard, EIP712 {
    using SafeERC20 for IERC20;

    enum Share {
        None,
        Locked,
        Paid,
        Refunded
    }

    /// @notice What the funder commits to when funding. `attestor` may be zero (manual approvals only).
    struct Terms {
        bytes32 termsHash;
        address developer;
        address reviewer;
        address attestor;
        uint256 total;
        uint16 reviewerBps;
        uint64 expiresAt;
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
        address attestor;
    }

    uint16 public constant BPS = 10_000;
    uint8 public constant KIND_REVIEW = 0;
    uint8 public constant KIND_DEVELOPER = 1;
    /// @dev EIP-712 type of the attestation that releases one share.
    bytes32 public constant RELEASE_TYPEHASH =
        keccak256("Release(bytes32 id,uint8 kind,bytes32 evidenceHash,uint256 deadline)");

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
    event AttestorSet(bytes32 indexed id, address indexed attestor);
    event ReviewReleased(bytes32 indexed id, address indexed reviewer, uint256 amount, bytes32 evidenceHash);
    event DeveloperReleased(bytes32 indexed id, address indexed developer, uint256 amount, bytes32 mergeEvidenceHash);
    event Attested(bytes32 indexed id, uint8 kind, address indexed attestor, address relayer);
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
    error NoAttestor();
    error InvalidKind();
    error AttestationExpired();
    error InvalidAttestation();

    constructor(IERC20 token_) EIP712("BountwinEscrow", "2") {
        if (address(token_) == address(0)) revert ZeroAddress();
        token = token_;
    }

    // ------------------------------------------------------------------ funding

    /// @notice Lock `t.total` units for one bounty after an ERC-20 approval. Terms are fixed from here on.
    function fund(bytes32 id, Terms calldata t) external nonReentrant {
        _fund(id, t);
    }

    /// @notice Same as `fund`, with an EIP-2612 permit so the funder signs once instead of approving first.
    /// @dev A failed permit (for example front-run with the same signature) is ignored: the transfer below
    ///      still needs a sufficient allowance, so nothing moves without the funder's consent.
    function fundWithPermit(bytes32 id, Terms calldata t, uint256 deadline, uint8 v, bytes32 r, bytes32 s)
        external
        nonReentrant
    {
        try IERC20Permit(address(token)).permit(msg.sender, address(this), t.total, deadline, v, r, s) {} catch {}
        _fund(id, t);
    }

    function _fund(bytes32 id, Terms calldata t) private {
        if (id == bytes32(0) || t.termsHash == bytes32(0) || t.total == 0) revert ZeroValue();
        if (_bounties[id].funder != address(0)) revert IdAlreadyUsed();
        if (t.developer == address(0) || t.reviewer == address(0)) revert ZeroAddress();
        if (t.developer == t.reviewer || t.developer == msg.sender || t.reviewer == msg.sender) revert DuplicateRole();
        // An attestor may be the funder, never a recipient: nobody signs their own payout.
        if (t.attestor != address(0) && (t.attestor == t.developer || t.attestor == t.reviewer)) revert DuplicateRole();
        if (t.reviewerBps == 0 || t.reviewerBps >= BPS) revert InvalidBps();
        if (t.expiresAt <= block.timestamp) revert ExpiryInPast();
        if (t.total > type(uint128).max) revert AmountTooLarge();

        uint256 reviewerAmount = (t.total * t.reviewerBps) / BPS; // floor
        uint256 developerAmount = t.total - reviewerAmount;
        if (reviewerAmount == 0 || developerAmount == 0) revert ZeroShare();

        _bounties[id] = Bounty({
            funder: msg.sender,
            developer: t.developer,
            reviewer: t.reviewer,
            expiresAt: t.expiresAt,
            reviewerBps: t.reviewerBps,
            developerShare: Share.Locked,
            reviewerShare: Share.Locked,
            // casting to uint128 is safe: total <= type(uint128).max is checked above and both shares are <= total
            // forge-lint: disable-next-line(unsafe-typecast)
            developerAmount: uint128(developerAmount),
            // forge-lint: disable-next-line(unsafe-typecast)
            reviewerAmount: uint128(reviewerAmount),
            termsHash: t.termsHash,
            attestor: t.attestor
        });

        // Reject fee-on-transfer / rebasing behaviour: the escrow must hold exactly `total`.
        uint256 before = token.balanceOf(address(this));
        token.safeTransferFrom(msg.sender, address(this), t.total);
        if (token.balanceOf(address(this)) - before != t.total) revert TransferMismatch();

        emit Funded(id, msg.sender, t.termsHash, t.developer, t.reviewer, developerAmount, reviewerAmount, t.expiresAt);
        if (t.attestor != address(0)) emit AttestorSet(id, t.attestor);
    }

    // ------------------------------------------------------------------ releases by the funder

    /// @notice Pay the reviewer share. Valid even if the code still needs changes.
    function releaseReview(bytes32 id, bytes32 evidenceHash) external nonReentrant {
        Bounty storage b = _releasable(id, evidenceHash);
        if (msg.sender != b.funder) revert NotFunder();
        _payReviewer(id, b, evidenceHash);
    }

    /// @notice Pay the developer share after the funder confirmed the matching PR was merged.
    function releaseDeveloper(bytes32 id, bytes32 mergeEvidenceHash) external nonReentrant {
        Bounty storage b = _releasable(id, mergeEvidenceHash);
        if (msg.sender != b.funder) revert NotFunder();
        _payDeveloper(id, b, mergeEvidenceHash);
    }

    // ------------------------------------------------------------------ releases by attestation

    /// @notice Release one share with an EIP-712 attestation signed by the bounty's attestor.
    ///         Anyone may submit it (the worker, an agent, a relayer); the money still only goes to the
    ///         recipient stored at funding.
    /// @param kind KIND_REVIEW or KIND_DEVELOPER.
    function releaseWithAttestation(
        bytes32 id,
        uint8 kind,
        bytes32 evidenceHash,
        uint256 deadline,
        bytes calldata signature
    ) external nonReentrant {
        Bounty storage b = _releasable(id, evidenceHash);
        if (b.attestor == address(0)) revert NoAttestor();
        if (kind > KIND_DEVELOPER) revert InvalidKind();
        if (block.timestamp > deadline) revert AttestationExpired();

        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(RELEASE_TYPEHASH, id, kind, evidenceHash, deadline)));
        (address signer, ECDSA.RecoverError err,) = ECDSA.tryRecover(digest, signature);
        if (err != ECDSA.RecoverError.NoError || signer != b.attestor) revert InvalidAttestation();

        if (kind == KIND_REVIEW) _payReviewer(id, b, evidenceHash);
        else _payDeveloper(id, b, evidenceHash);
        emit Attested(id, kind, signer, msg.sender);
    }

    /// @notice EIP-712 digest an attestor signs to release one share (helper for off-chain signers and tests).
    function releaseDigest(bytes32 id, uint8 kind, bytes32 evidenceHash, uint256 deadline)
        external
        view
        returns (bytes32)
    {
        return _hashTypedDataV4(keccak256(abi.encode(RELEASE_TYPEHASH, id, kind, evidenceHash, deadline)));
    }

    // ------------------------------------------------------------------ refunds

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

    // ------------------------------------------------------------------ views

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

    // ------------------------------------------------------------------ internals

    function _payReviewer(bytes32 id, Bounty storage b, bytes32 evidenceHash) private {
        if (b.reviewerShare != Share.Locked) revert ShareNotLocked();
        b.reviewerShare = Share.Paid;
        uint256 amount = b.reviewerAmount;
        token.safeTransfer(b.reviewer, amount);
        emit ReviewReleased(id, b.reviewer, amount, evidenceHash);
    }

    function _payDeveloper(bytes32 id, Bounty storage b, bytes32 evidenceHash) private {
        if (b.developerShare != Share.Locked) revert ShareNotLocked();
        b.developerShare = Share.Paid;
        uint256 amount = b.developerAmount;
        token.safeTransfer(b.developer, amount);
        emit DeveloperReleased(id, b.developer, amount, evidenceHash);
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
        if (block.timestamp >= b.expiresAt) revert Expired();
        if (evidenceHash == bytes32(0)) revert ZeroValue();
    }
}
