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
  API -- SQLite + migrations --> DB[(bountwin.db)]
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

- The contract **cannot read GitHub**. It stores the digest of the evidence the funder approved (`evidenceHash`, `mergeEvidenceHash`).
- Only the funder can release; each share can be paid once, only to the stored address, only while `block.timestamp < expiresAt`.
- At or after expiry **anyone** can call `refundExpired`; unpaid shares always go back to the funder. Evidence not approved before expiry does not block the refund (the UI warns 48 h ahead).
- Invariant per bounty: `funded = developerPaid + reviewerPaid + locked + refunded` (fuzz-tested).

### Money rules

Integers with 6 decimals and `bigint` end to end. `reviewerAmount = floor(total × reviewerBps / 10000)`, `developerAmount = total − reviewerAmount`. Rejected: zero values, excess precision, zero address, duplicate roles, reused IDs, a zero share, past expiry. The funding ID and terms hash are identical in the preview, the contract call and the database (`web/lib/terms.ts`).

## Contract interface

```solidity
fund(bytes32 id, bytes32 termsHash, address developer, address reviewer, uint256 total, uint16 reviewerBps, uint64 expiresAt)
releaseReview(bytes32 id, bytes32 evidenceHash)            // funder only, once, before expiry
releaseDeveloper(bytes32 id, bytes32 mergeEvidenceHash)    // funder only, once, before expiry
refundExpired(bytes32 id)                                  // anyone, at/after expiry, to funder
getBounty(bytes32 id) / totals(bytes32 id)                 // views
events: Funded, ReviewReleased, DeveloperReleased, Refunded (indexed by id)
```

## Run it locally (localhost demo)

Requirements: Node 24+, Foundry.

```bash
git clone --recursive https://github.com/SannyDermawan/Bountwin && cd Bountwin
cd web && npm ci && cd ..
./scripts/dev-local.sh          # starts Anvil, deploys MockUSD8 + escrow, writes web/.env.local, runs next dev
```

Open http://localhost:3000. In the app use the account menu to sign in as **Maya (maintainer)**, **Andi (developer)** or **Budi (reviewer)**; each persona gets a local Anvil wallet and links it by signature. On a funded bounty, the dashed **Simulated GitHub** panel stands in for github.com (open PR, review, push commit, dismiss, merge).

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

`./scripts/rehearse-aevum.sh` runs the app against the deployed Aevum escrow and the real tUSD8, with fixture GitHub and the three testnet wallets from the root `.env` (`DEPLOYER_KEY`, `DEVELOPER_KEY`, `REVIEWER_KEY`) as Maya, Andi and Budi. The proof above came from:

```bash
./scripts/rehearse-aevum.sh &                                   # app on http://localhost:3000, Aevum mode
cd web && E2E_DEVELOPER=0x… E2E_REVIEWER=0x… E2E_TOTAL=1 npx playwright test -g "main demo"
```

The rehearsal inlines those testnet keys into the browser bundle, so it is for localhost only; a hosted deploy uses MetaMask and GitHub OAuth.

## Environment variables

See [`web/.env.example`](../web/.env.example). Public (`NEXT_PUBLIC_*`): `CHAIN`, `RPC_URL`, `ESCROW_ADDRESS`, `ESCROW_START_BLOCK`, `TOKEN_ADDRESS` (local only), `DEMO_WALLETS` (local only), `REPO_URL`. Server only: `GITHUB_MODE`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_TOKEN`, `DATA_DIR`. Secrets and access tokens never reach the browser.

## API

Public: `GET /api/bounties`, `GET /api/bounties/:id` (syncs GitHub + chain, returns the public view).
Protected (session cookie + same-origin check; role, wallet and repo permission re-checked server-side):

```http
POST   /api/bounties                     create draft
PATCH  /api/bounties/:id                 update draft  { ...draft, version }   -> 409 if someone else changed it
DELETE /api/bounties/:id                 cancel draft
POST   /api/bounties/:id/accept          { version }
POST   /api/bounties/:id/fund            { version }      -> { fundingId, termsHash, developer, reviewer, total, reviewerBps, expiresAt }
POST   /api/bounties/:id/pr              { number }       -> 400 with field: repo | author | branch | issue | state
POST   /api/bounties/:id/review          { reviewId, testSteps, actualResult, expectedResult }
POST   /api/bounties/:id/release         { kind: "review" | "developer" } -> { evidenceHash }   (fresh GitHub sync first)
POST   /api/bounties/:id/tx              { kind, hash }   records Pending; receipts reconcile on sync
POST   /api/wallet/challenge | /api/wallet/verify
```

Data model (SQLite, `web/lib/server/db.ts`, versioned migrations, unique constraints): `users(github_id)`, `wallet_bindings(user, address, chain)`, `bounties(id, repo_id, issue_no, base_branch, roles, version, terms_hash, total_units, reviewer_bps, expires_at)`, `acceptances(bounty, role, version)`, `pull_requests(repo_id, number, author_id, head_sha, merged_at)`, `reviews(github_review_id, commit_sha, outcome)`, `chain_events(chain, tx_hash, log_index, block_hash)`, `sync_checkpoints`, `txs`, `activity`.

