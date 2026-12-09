# Bountwin · technical notes

The [README](../README.md) is the short version for judges. This page keeps the details: architecture, trust model, money rules, contract interface, setup, environment, API and data model.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js UI] -- signs txs --> W[(MetaMask)]
  end
  UI -- REST, HttpOnly session --> API[Next.js route handlers]
  API -- OAuth + REST sync --> GH[(GitHub)]
  API -- libSQL + migrations --> DB[(Turso / SQLite file)]
  API -- readContract, getLogs, receipts --> RPC[(QDay Aevum RPC)]
  W -- fund / release / refund --> ESC[BountwinEscrow]
  ESC -- SafeERC20 --> TOK[tUSD8]
  RPC --- ESC
```

- **Contract** (`contracts/src/BountwinEscrow.sol`): one immutable ERC-20, SafeERC20, `ReentrancyGuard`, checks-effects-interactions, rejects fee-on-transfer tokens by balance delta. No admin, no withdrawal path.
- **Server** (`web/lib/server/*`): GitHub OAuth, session cookies, SIWE-style wallet binding, versioned drafts with optimistic locking, PR/review verification, release preparation (evidence hashes), event indexer with checkpoint + block-hash reorg rewind, receipt reconciliation.
- **Client** (`web/components/*`): Explore, My work (filters: Needs my review / Needs revision / Awaiting my approval), 3-step create/edit wizard, bounty detail with role-specific actions, Pending → Paid only after the receipt.

### Source of truth

GitHub supplies the evidence; the **contract** decides balances and recipients; the maintainer authorises each payout from their wallet. Balances on the detail page are read directly from the contract (`getBounty`, `totals`), not from the database. Sync from GitHub and from chain events is idempotent and can be repeated.

### Trust model (also shown in the UI)

- The contract **cannot read GitHub**. It stores the digest of the evidence that released each share (`evidenceHash`, `mergeEvidenceHash`).
- A share is released either by the funder, or by an EIP-712 attestation signed by the **attestor fixed at funding** and submitted by anyone. Either way it is paid once, only to the stored address, only while `block.timestamp < expiresAt`.
- The attestor can never be the developer or the reviewer, holds no funds, and can only release shares that are still locked. Its signature covers the bounty, the share, the evidence hash and a deadline, so it cannot be replayed for another share or bounty.
- At or after expiry **anyone** can call `refundExpired`; unpaid shares always go back to the funder. Evidence not approved before expiry does not block the refund (the UI warns 48 h ahead).
- Invariant per bounty: `funded = developerPaid + reviewerPaid + locked + refunded` (fuzz-tested).

### Money rules

Integers with 6 decimals and `bigint` end to end. `reviewerAmount = floor(total × reviewerBps / 10000)`, `developerAmount = total − reviewerAmount`. Rejected: zero values, excess precision, zero address, duplicate roles, reused IDs, a zero share, past expiry. The funding ID and terms hash are identical in the preview, the contract call and the database (`web/lib/terms.ts`).

## Contract interface

```solidity
struct Terms { bytes32 termsHash; address developer; address reviewer; address attestor; uint256 total; uint16 reviewerBps; uint64 expiresAt; }
fund(bytes32 id, Terms t)                                           // after an ERC-20 approval
fundWithPermit(bytes32 id, Terms t, uint256 deadline, uint8 v, bytes32 r, bytes32 s)   // one EIP-2612 signature
releaseWithAttestation(bytes32 id, uint8 kind, bytes32 evidenceHash, uint256 deadline, bytes signature)
                                                                    // anyone submits; attestor's EIP-712 Release signature
releaseReview(bytes32 id, bytes32 evidenceHash)                     // funder only, once, before expiry
releaseDeveloper(bytes32 id, bytes32 mergeEvidenceHash)             // funder only, once, before expiry
refundExpired(bytes32 id)                                           // anyone, at/after expiry, to funder
getBounty(bytes32 id) / totals(bytes32 id) / releaseDigest(...)     // views
events: Funded, AttestorSet, ReviewReleased, DeveloperReleased, Attested, Refunded (indexed by id)
EIP-712 domain: name "BountwinEscrow", version "2"
Release(bytes32 id, uint8 kind, bytes32 evidenceHash, uint256 deadline)   // kind 0 reviewer, 1 developer
```

## Pay on CI proof

The terms of a proof-mode bounty include `testPath`, `testName`, `expectedFailure` and the attestor address; all of them are inside the terms hash the escrow stores.

| Share | Server checks (`web/lib/server/proofs.ts`) | Evidence hash covers |
|---|---|---|
| Reviewer | PR by the named reviewer, to the base branch, references the issue, changes **only** `testPath`; CI on its head commit: the agreed test is `failed`, its message contains `expectedFailure`, no other test fails | repo, PR, commit, author, test path and name, sha256 of the test file, message, CI run |
| Developer | The linked PR passes the usual checks and is merged; CI on the merge commit: the test file has the **same sha256** as the reproduction, it passes, nothing fails | repo, PR, merge commit, head, author, test, file hash, passed count, CI run |

CI results come from `web/lib/server/ci.ts`:

- **Live GitHub:** the newest completed check run named `bountwin-verify` on that commit, created by the `github-actions` app. The template workflows are in [`examples/demo-repo`](../examples/demo-repo/README.md): tests run with read-only permissions using the report script from the default branch, and a separate `workflow_run` job publishes the report.
- **Local demo:** the fixture repo is a real codebase; the tests run with `node --test` under Node's permission model (read-only to a temp directory, no writes, no child processes).

When a proof is verified, `attestor.ts` signs the EIP-712 `Release` with `ATTESTOR_KEY` and relays it with `RELAYER_KEY` (default: the same key). If the relay fails, the signature is shown on the bounty page and any wallet can submit it. Proofs are re-checked on every sync, idempotently.

## Maintainer budget and agent identity

- `BountwinBudget` is the escrow's funder for budget-funded bounties; the database keeps the maintainer's wallet as the owner. Manual payouts go through the budget (owner only); attested payouts go straight to the escrow.
- `web/lib/server/budget.ts` funds once both contributors accept (simulate, then send) and records the error if the contract refuses. `contract-index.ts` indexes budget and registry events in 1,000-block chunks.
- ERC-8004: `reviewerAgentId` and `minReviewerFeedback` are part of the terms hash only when set, so earlier hashes are unchanged. Accepting requires the reviewer wallet to own the agent id.
- Extra API: `GET /api/budget?owner=0x…`, `POST /api/bounties/:id/fundBudget`; draft fields `fundingSource`, `reviewerAgentId`, `minReviewerFeedback`.

## Run it locally (localhost demo)

Requirements: Node 24+, Foundry.

```bash
git clone --recursive https://github.com/SannyDermawan/Bountwin && cd Bountwin
cd web && npm ci && cd ..
./scripts/dev-local.sh          # starts Anvil, deploys MockUSD8 + escrow, writes web/.env.local, runs next dev
```

Open http://localhost:3000. In the app use the account menu to sign in as **Maya (maintainer)**, **Andi (developer)**, **Budi (reviewer)** or **repro-agent (AI reviewer)**; each persona gets a local Anvil wallet and links it by signature. On a funded bounty, the dashed **Simulated GitHub** panel stands in for github.com: for proof-mode bounties it runs the agent, opens the fix PR and merges; for manual bounties it opens PRs, reviews, pushes commits and merges.

The whole pay-on-proof flow from the terminal, with the agent as its own process:

```bash
cd web && node scripts/proof-flow.mjs      # local Anvil; on Aevum add TOTAL=1 and the MAINTAINER/DEVELOPER/AGENT keys
```

### Local demo vs. testnet deployment

| | Local demo | Aevum deployment |
|---|---|---|
| Chain | Anvil 31337, MockUSD8 (6 decimals) | QDay Aevum 44005, official tUSD8 |
| Wallet | built-in Anvil test keys | MetaMask (switch/add network prompt) |
| GitHub | fixture GitHub + demo personas (`GITHUB_MODE=fixture`) | GitHub OAuth App + REST (`GITHUB_MODE=live`) |
| Explorer links | none (local) | explorer-test.qday.info |

## Deploy to Aevum

```bash
# 1. Put a testnet deployer key in the gitignored root .env (DEPLOYER_KEY=0x...) and fund it with tQDAY
#    (and tUSD8 for funding bounties) from https://faucet.qday.info or the QDay Discord /faucet command
./scripts/deploy-aevum.sh
#    checks eth_chainId = 44005, tUSD8 bytecode and decimals() = 6, gas balance; deploys; writes deployments/aevum.json
# 2. Configure the web app (see web/.env.example) and deploy it, e.g. with Docker:
docker build -t bountwin web --build-arg NEXT_PUBLIC_ESCROW_ADDRESS=0x... --build-arg NEXT_PUBLIC_ESCROW_START_BLOCK=...
docker run -p 3000:3000 -v bountwin-data:/data --env-file web/.env.production bountwin
```

GitHub OAuth App callback URL: `https://<your-host>/api/auth/github/callback`.

### Rehearse on Aevum from localhost

`./scripts/rehearse-aevum.sh` runs the app against the deployed Aevum escrow and the real tUSD8, with fixture GitHub and the testnet wallets from the root `.env` (`DEPLOYER_KEY`, `DEVELOPER_KEY`, `REVIEWER_KEY`, `AGENT_KEY`) as Maya, Andi, Budi and repro-agent, and `ATTESTOR_KEY` signing and relaying. The v2 proof in the README came from:

```bash
./scripts/rehearse-aevum.sh &                                   # app on http://localhost:3000, Aevum mode
cd web && TOTAL=1 MAINTAINER_KEY=$DEPLOYER_KEY DEVELOPER_KEY=$DEVELOPER_KEY AGENT_KEY=$AGENT_KEY node scripts/proof-flow.mjs
```

The rehearsal inlines those testnet keys into the browser bundle, so it is for localhost only; a hosted deploy uses MetaMask and GitHub OAuth.

## Environment variables

See [`web/.env.example`](../web/.env.example). Public (`NEXT_PUBLIC_*`): `CHAIN`, `RPC_URL`, `ESCROW_ADDRESS`, `ESCROW_START_BLOCK`, `TOKEN_ADDRESS` (local only), `DEMO_WALLETS` (local only), `REPO_URL`. Server only: `GITHUB_MODE`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_TOKEN`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `DATA_DIR`, `ATTESTOR_KEY`, `RELAYER_KEY`, `BUDGET_KEEPER_KEY`, `AGENT_LOGINS`. Secrets and access tokens never reach the browser.

## API

Public: `GET /api/bounties`, `GET /api/bounties/:id` (syncs GitHub + chain, checks proofs, returns the public view), `GET /api/attestor` (`{ chainId, escrow, attestor, relayer }`).
Protected (session cookie + same-origin check; role, wallet and repo permission re-checked server-side):

```http
POST   /api/bounties                     create draft  (+ payoutMode "proof", testPath, testName, expectedFailure, attestor?)
PATCH  /api/bounties/:id                 update draft  { ...draft, version }   -> 409 if someone else changed it
DELETE /api/bounties/:id                 cancel draft
POST   /api/bounties/:id/accept          { version }
POST   /api/bounties/:id/fund            { version }      -> { fundingId, termsHash, developer, reviewer, total, reviewerBps, expiresAt }
POST   /api/bounties/:id/pr              { number }       -> 400 with field: repo | author | branch | issue | state
POST   /api/bounties/:id/review          { reviewId, testSteps, actualResult, expectedResult }
POST   /api/bounties/:id/release         { kind: "review" | "developer" } -> { evidenceHash }   (fresh GitHub sync first)
POST   /api/bounties/:id/repro           { number }       reviewer's reproduction PR -> { evidenceHash, report, proof }
                                                           400 with the CI reason (wrong failure, extra files, other tests failing)
                                                           409 while the bountwin-verify check has not reported yet
POST   /api/bounties/:id/tx              { kind, hash }   records Pending; receipts reconcile on sync
POST   /api/wallet/challenge | /api/wallet/verify
POST   /api/auth/token                   { token }        agents sign in with their own GitHub token (live mode)
```

Data model (libSQL through `@libsql/client`: Turso when hosted, a local SQLite file otherwise; `web/lib/server/db.ts`, versioned migrations, write transactions, unique constraints): `users(github_id)`, `wallet_bindings(user, address, chain)`, `bounties(id, repo_id, issue_no, base_branch, roles, version, terms_hash, total_units, reviewer_bps, expires_at)`, `acceptances(bounty, role, version)`, `pull_requests(repo_id, number, author_id, head_sha, merged_at)`, `reviews(github_review_id, commit_sha, outcome)`, `chain_events(chain, tx_hash, log_index, block_hash)`, `sync_checkpoints`, `txs`, `activity`, `proofs(bounty, kind, pr, commit, test_file_hash, status, evidence_hash, signature, deadline, relay_tx)`; proof-mode columns on `bounties` (`payout_mode, test_path, test_name, expected_failure, attestor_address`).

