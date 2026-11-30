# Bountwin

**One GitHub issue. Two payouts.** A maintainer funds an issue once in a stablecoin escrow on the QDay Aevum testnet and splits it in two: an accepted review pays the **reviewer**, a merged and confirmed fix pays the **developer**. Each share unlocks on its own.

Built for [Aevum Builder Challenge #1](https://dorahacks.io/hackathon/qday/detail) (stablecoin payments on Aevum with tUSD8).

| | |
|---|---|
| Network | QDay Aevum Testnet · chain `44005` (`0xABE5`) · gas `tQDAY` |
| Payout token | tUSD8 (6 decimals) `0x456569838f1d43009A91ebA4263147Afd7233483` |
| Escrow | [`0xB4D2bE0A2c9a9Aac63830341562E0e4c71F55414`](https://explorer-test.qday.info/address/0xB4D2bE0A2c9a9Aac63830341562E0e4c71F55414) · start block `4547770` · [`deployments/aevum.json`](deployments/aevum.json) |
| Explorer | https://explorer-test.qday.info |

## On-chain proof (QDay Aevum)

One bounty of **1.00 tUSD8** (reviewer 20%, developer 80%) run through the app end to end on Aevum: three separate wallets, fund, reviewer paid while the developer share stayed locked, then the developer paid after the merge. Every receipt has `status 1`.

| Step | Transaction | Block |
|---|---|---|
| Deploy `BountwinEscrow` | [`0xe34f7890…29287181`](https://explorer-test.qday.info/tx/0xe34f78904dbb4756d3b68a54b1a51d66f20a082b5e3e287fcafdf44f29287181) | 4547770 |
| `fund` 1.00 tUSD8 | [`0x7596c5c8…4c069708`](https://explorer-test.qday.info/tx/0x7596c5c8d20414673417780c8b666a2c81f6fe1fc11f9ba622c677214c069708) | 4548002 |
| `releaseReview` 0.20 to the reviewer | [`0x7ca17c6b…3712c93d`](https://explorer-test.qday.info/tx/0x7ca17c6bdba19b06da547becc20f5d9d7060d128cc4fc0c1b24694c93712c93d) | 4548009 |
| `releaseDeveloper` 0.80 to the developer | [`0xa4c0c2d3…5e01ffdd`](https://explorer-test.qday.info/tx/0xa4c0c2d3e8bbf65b4ee341ceb8a4528c650df9fb31eab1209837b6375e01ffdd) | 4548016 |

Balances after the run, read from tUSD8: reviewer `0xA20E…f5Cb` 0.20, developer `0xF95E…1346` 0.80, escrow 0.00. Funded 1.00 = paid 1.00 + locked 0 + refunded 0. (The faucet hands out a few tUSD8 per day, which is why the testnet bounty is 1.00 rather than the 100 used in the local demo.)

## The problem

Open-source bounties pay one person for "the fix". The review that found the bug, or proved the fix works, is unpaid, and reviewers stop showing up. Bountwin pays both, independently: a useful review can be paid **even if the code still needs changes**, while the developer's share stays locked until the PR is merged.

## How it works

1. **Set up** – the maintainer signs in with GitHub, connects a wallet and proves control with a one-time signed nonce (domain, chain, expiry).
2. **Agree and fund** – the maintainer drafts the bounty (repo, issue, base branch, acceptance criteria, both contributors' GitHub accounts and wallets, total, reviewer %, UTC expiry). Both contributors accept the exact terms version; any edit resets both. The maintainer approves the allowance and calls `fund`.
3. **Submit and review** – the developer links an open PR (author, repo, base branch and issue reference are checked). The reviewer attaches a GitHub review (Approve / Request changes) with test steps, actual and expected results.
4. **Pay the review** – after a fresh GitHub check (not dismissed, not stale), the maintainer signs `releaseReview`.
5. **Pay the developer** – when GitHub reports the matching PR merged, the maintainer signs `releaseDeveloper`. The merge alone never moves money.
6. **Share the proof** – `/app/bounties/[id]` is public and read-only: who was paid, review and code status, remaining balance, links to issue, PR and transactions.

Example state after the review: *Budi · Review accepted · 20 tUSD8 paid. Andi · Changes requested · 80 tUSD8 locked. Next action: Waiting for the developer to update the PR.*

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

See [`web/.env.example`](web/.env.example). Public (`NEXT_PUBLIC_*`): `CHAIN`, `RPC_URL`, `ESCROW_ADDRESS`, `ESCROW_START_BLOCK`, `TOKEN_ADDRESS` (local only), `DEMO_WALLETS` (local only), `REPO_URL`. Server only: `GITHUB_MODE`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_TOKEN`, `DATA_DIR`. Secrets and access tokens never reach the browser.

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

## Tests (actual results)

| Suite | Command | Result |
|---|---|---|
| Contract (Foundry 1.5.1, 1024 fuzz runs) | `cd contracts && forge test` | **17 passed**, 0 failed |
| Unit (money, split, terms hash) | `cd web && npm test` | **6 passed** |
| Typecheck / lint | `npm run typecheck && npm run lint` | clean |
| E2E (Playwright, against the local stack) | `cd web && npm run e2e` | **3 passed**: landing, 404, full three-role flow (fund 100 → review paid 20 with 80 locked → developer paid 80, visitor read-only after reload) |
| Production build | `cd web && npm run build` | success |

Contract tests cover funding validation, independent payouts in either order, rounding, expiry (no release at/after expiry, partial refund 20 paid / 80 refunded / 0 locked), authorization, one-time payment, isolation between bounties, fee-on-transfer rejection, events, and the fuzzed invariant.

Manually verified in the browser on Anvil: the main demo flow, wrong-branch PR rejected with the field named, stale review (new commit) rejected before payout, release after expiry rejected, refund triggered by a non-funder, duplicate issue rejected, >6 decimals rejected, stale terms version rejected, 360 px layout, reduced motion.

Gas (Foundry report, median): `fund` 179,755 · `releaseReview` 69,945 · `releaseDeveloper` 72,000 · `refundExpired` 47,333.

## Known constraints and roadmap

- MVP pairs one maintainer, one developer and one reviewer per bounty; public repositories only; no platform fee, arbitration or marketplace.
- The contract trusts the funder's judgement of GitHub evidence by design; a future version could add an attestation from a GitHub App or agent-signed evidence.
- GitHub webhooks are optional; manual and on-view sync are implemented.
- Roadmap: multi-reviewer splits, scoped session keys for maintainers, mainnet tUSD8 at QDay launch.

## Credits

Next.js, React, Tailwind CSS, viem, motion, lucide-react, OpenZeppelin Contracts, Foundry (forge-std), Vitest, Playwright, Geist font. QDay Aevum testnet and tUSD8 by QDay. MIT license.
