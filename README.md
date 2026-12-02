<div align="center">
  <img src="docs/readme/icon.svg" alt="Bountwin" width="84">
  <h1>Bountwin</h1>
  <p><strong>One GitHub issue. Two payouts.</strong></p>
  <p>Fund an issue once in a tUSD8 escrow on QDay Aevum. An accepted review pays the reviewer, a merged fix pays the developer, and each share unlocks on its own.</p>
  <p>
    <a href="https://bountwin.vercel.app"><strong>Live app</strong></a>
    &nbsp;|&nbsp;
    <a href="https://explorer-test.qday.info/address/0x4Bca0f1deb795f84CA23F475F3ffE39677a75716"><strong>Escrow on Aevum</strong></a>
    &nbsp;|&nbsp;
    <a href="#on-chain-proof"><strong>On-chain proof</strong></a>
    &nbsp;|&nbsp;
    <a href="contracts/src/BountwinEscrow.sol"><strong>Contract</strong></a>
    &nbsp;|&nbsp;
    <a href="#try-it-in-two-minutes"><strong>Try it</strong></a>
    &nbsp;|&nbsp;
    <a href="docs/TECHNICAL.md"><strong>Technical notes</strong></a>
  </p>
  <p>
    <img alt="Solidity 0.8.28" src="https://img.shields.io/badge/Solidity_0.8.28-363636?style=for-the-badge&logo=solidity&logoColor=white">
    <img alt="Foundry 26 tests" src="https://img.shields.io/badge/Foundry_26_tests-F2682D?style=for-the-badge">
    <img alt="AI reviewer agent" src="https://img.shields.io/badge/AI_agent-Groq-1E1E1E?style=for-the-badge">
    <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js_16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white">
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white">
    <img alt="viem" src="https://img.shields.io/badge/viem-1E1E1E?style=for-the-badge">
    <img alt="QDay Aevum 44005" src="https://img.shields.io/badge/QDay_Aevum-44005-0B0B0B?style=for-the-badge">
    <img alt="tUSD8" src="https://img.shields.io/badge/Payout-tUSD8-2B7A5F?style=for-the-badge">
    <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge"></a>
  </p>
</div>

<img src="docs/readme/landing.jpg" alt="Bountwin landing page: One issue. Two payouts." width="100%">

<img src="docs/readme/demo.gif" alt="Walkthrough in the real app screens: sign in and link a wallet, create a bounty, both contributors accept, fund the escrow, pay the reviewer, merge and pay the developer" width="100%">

| Live on QDay Aevum | Tested | Pays people and AI agents on proof |
|---|---|---|
| [`BountwinEscrow`](https://explorer-test.qday.info/address/0x4Bca0f1deb795f84CA23F475F3ffE39677a75716?tab=contract), source verified, holds the official tUSD8; one bounty settled end to end with an AI reviewer agent ([proof](#on-chain-proof)) | 26 Foundry tests (fuzzed invariant, attestation replay, wrong signer, permit front-run), unit tests, and Playwright E2E that runs the real agent | Whoever proves the bug with a failing test is paid before the fix exists; the developer when the same test passes after the merge |

Open-source bounties pay one person for "the fix". The review that found the bug, or proved the fix works, is unpaid, so reviewers stop showing up. Bountwin splits one bounty into two shares held by a single escrow contract. The maintainer funds it once, GitHub supplies the evidence, and the maintainer signs each payout from their own wallet. Every bounty gets a public page anyone can open.

| Deployment | |
|---|---|
| Network | QDay Aevum Testnet · chain `44005` · gas `tQDAY` |
| Escrow | [`0x4Bca0f1deb795f84CA23F475F3ffE39677a75716`](https://explorer-test.qday.info/address/0x4Bca0f1deb795f84CA23F475F3ffE39677a75716?tab=contract) · source verified |
| Deploy transaction | [`0x3a1a747f…bfd37ba6`](https://explorer-test.qday.info/tx/0x3a1a747fdab7ba24167b0d04f90be7c8959c38d84d7dd8a3a3da1778bfd37ba6) · block `4553570` |
| Payout token | tUSD8, 6 decimals, [`0x4565…3483`](https://explorer-test.qday.info/address/0x456569838f1d43009A91ebA4263147Afd7233483) |
| Compiler | Solidity `0.8.28`, EVM `shanghai` (Aevum), optimizer 200 runs, OpenZeppelin 5.1. [`scripts/check-shanghai.sh`](scripts/check-shanghai.sh) rejects Cancun-only opcodes before every deploy |
| Deployed by | [`0x04B6…f476`](https://explorer-test.qday.info/address/0x04B6283d4f4c626a65C1507feeBCED4af8c5f476) |
| RPC · explorer | `https://rpc-test.qday.info` · https://explorer-test.qday.info |
| Source at deploy | [`2a94c89`](https://github.com/SannyDermawan/Bountwin/tree/2a94c89cad02936cbf7753b11c6a843fe68b9d32/contracts/src/BountwinEscrow.sol), the exact commit that was deployed and verified |
| Record | [`deployments/aevum.json`](deployments/aevum.json) |

---

## The problem

- **Reviews are unpaid work.** Bounty platforms pay for the merged fix. The reviewer who reproduced the bug or tested the fix gets nothing.
- **Paying both by hand is messy.** Two transfers, two people to trust, and no shared record of who was owed what.
- **Escrow apps cannot read GitHub.** A contract has no idea whether a PR merged or a review is still valid, so naive designs either trust a server or move money on the wrong signal.

## The solution

| Problem | How Bountwin handles it |
|---|---|
| Two people, one bounty | The total is split at funding (default 20% reviewer, 80% developer) and both recipients are fixed in the escrow |
| Paying for a review | The maintainer can accept a review, even one that requests changes, and release only the reviewer share |
| Is the evidence real | Before any payout the server re-reads GitHub: PR author, repository, base branch, issue link, review commit, merge. A failed check names the field and nothing is signed |
| Who moves money | Only the funder, from their own wallet, once per share, before expiry. A merge on its own moves nothing |
| Money stuck forever | At or after expiry anyone can call `refundExpired`, and unpaid shares go back to the funder only |
| Can I trust the page | Balances are read from the contract, not the database. Every payout links to its transaction |

## How it works

1. **Sign in and prove the wallet.** GitHub OAuth, then a one-time signed message (domain, chain, nonce, expiry) links the wallet.
2. **Create the bounty.** Repo, issue, base branch, acceptance criteria, both contributors and their wallets, total, split and expiry. Drafts are free and versioned.
3. **Both contributors accept** the exact terms version. Any edit resets both acceptances.
4. **Fund.** Approve tUSD8, then `fund()` stores both recipients, amounts, expiry and the terms hash.
5. **Pay the review.** The reviewer attaches a GitHub review with test steps. After a fresh check the maintainer signs `releaseReview`.
6. **Pay the fix.** When GitHub reports the matching PR merged, the maintainer signs `releaseDeveloper`. The bounty page stays public as the receipt.

```mermaid
flowchart LR
  D[Draft] -->|both accept| R[Ready]
  R -->|fund| F[Funded]
  F -->|releaseReview| P1[Reviewer paid]
  F -->|releaseDeveloper| P2[Developer paid]
  P1 --> S[Settled]
  P2 --> S
  F -->|expiry, anyone| X[Unpaid shares refunded to funder]
```

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js app] -- signs txs --> W[(MetaMask)]
  end
  UI -- REST, HttpOnly session --> API[Route handlers]
  API -- OAuth + REST checks --> GH[(GitHub)]
  API -- libSQL, versioned migrations --> DB[(Turso / SQLite file)]
  API -- readContract, getLogs, receipts --> RPC[(QDay Aevum RPC)]
  W -- fund / release / refund --> ESC[BountwinEscrow]
  ESC -- SafeERC20 --> TOK[tUSD8]
  RPC --- ESC
```

- **Contract** decides balances and recipients. **GitHub** supplies the evidence. **The maintainer's wallet** authorises each payout.
- The server never holds keys or funds. It checks GitHub, prepares the call (funding ID, terms hash, evidence hash) and records the transaction as Pending.
- An indexer reads the escrow's events from the deploy block with a checkpoint and rewinds on reorgs (block-hash check, 12 blocks). Receipts turn Pending into Paid, so the UI never shows a payout the chain has not confirmed.
- Balances on every bounty page are read from the contract (`getBounty`, `totals`), not from the database.

## QDay integration

| Platform piece | How Bountwin uses it |
|---|---|
| Aevum testnet (44005) | One chain manifest drives the RPC, the wallet's switch or add-network prompt, explorer links and the footer. Expiry uses the latest block time, the same clock the contract uses |
| tUSD8 (6 decimals) | The escrow's immutable payout token. Amounts are integers end to end (`bigint`), and the deploy script checks the token's bytecode and `decimals() == 6` before deploying |
| Explorer | Contract source verified; every transaction and address in the app links to it |
| Faucet | Linked from the wallet menu when gas or tUSD8 runs low |
| Shanghai EVM | Contracts compile with `evm_version = "shanghai"`; a bytecode check blocks Cancun-only opcodes (`MCOPY`, `TSTORE`, `TLOAD`) |
| 1,000-block log limit | The indexer reads escrow events in 1,000-block chunks from the deploy block, so it keeps working however far behind it starts |
| HTTPS only | No WebSocket subscriptions; the app polls over HTTPS and reconciles receipts |
| Legacy transactions | Deploys use `--legacy`, matching QDay's own faucet and tooling |

## Contract interface

```solidity
fund(bytes32 id, bytes32 termsHash, address developer, address reviewer, uint256 total, uint16 reviewerBps, uint64 expiresAt)
releaseReview(bytes32 id, bytes32 evidenceHash)            // funder only, once, before expiry
releaseDeveloper(bytes32 id, bytes32 mergeEvidenceHash)    // funder only, once, before expiry
refundExpired(bytes32 id)                                  // anyone, at or after expiry, unpaid shares to the funder
getBounty(bytes32 id) / totals(bytes32 id)                 // views
// events: Funded, ReviewReleased, DeveloperReleased, Refunded
```

## Pay on CI proof, with an AI reviewer agent

A bounty can pay on **evidence instead of opinion**. The maintainer fixes a test spec in the terms (file, test name, the failure that proves the bug) and an **attestor** address.

| Share | Released when |
|---|---|
| Reviewer (a person or an AI agent) | Its PR adds only the agreed test, and CI on that commit shows exactly that test failing with the agreed failure. Paid **before any fix exists** |
| Developer | The fix is merged, and CI on the merge commit runs the **same test file** (same sha256) and it passes with nothing else failing |

The attestor signs an EIP-712 `Release(id, kind, evidenceHash, deadline)`; anyone can submit it with `releaseWithAttestation`, and the escrow checks the signature against the attestor fixed at funding (never a recipient), pays only the stored address, once, before expiry. Funding is one EIP-2612 permit signature plus one transaction.

The reference agent ([`agent/`](agent/README.md)) has its own GitHub identity and wallet: it accepts the terms, waits for funding, asks an LLM (Groq) for the reproduction test, opens the PR, retries on CI feedback and gets paid. CI runs for real: GitHub Actions in [`examples/demo-repo`](examples/demo-repo/README.md), or a permission-sandboxed `node --test` in the local demo.

## On-chain proof

One real bounty, end to end, on **real GitHub and QDay Aevum**, with three separate GitHub accounts and three wallets. The reviewer is the AI agent. The whole run took about 3.5 minutes.

| | Link |
|---|---|
| The issue | [SannyDermawan/ledger-kit#1](https://github.com/SannyDermawan/ledger-kit/issues/1): invoice totals drift by one unit with zero-decimal currencies |
| The bounty | [bountwin.vercel.app/app/bounties/bwn5ytilkj](https://bountwin.vercel.app/app/bounties/bwn5ytilkj): 1.00 tUSD8, pays on CI proof |
| The AI agent's reproduction | [PR #2](https://github.com/SannyDermawan/ledger-kit/pull/2) by [@saypot-lab](https://github.com/saypot-lab), from its fork. GitHub Actions [`bountwin-verify`](https://github.com/SannyDermawan/ledger-kit/runs/143202437000): the test fails with `999 !== 1000` |
| The developer's fix | [PR #3](https://github.com/SannyDermawan/ledger-kit/pull/3) by [@sipmento782-maker](https://github.com/sipmento782-maker), keeping the agent's test byte for byte. [`bountwin-verify`](https://github.com/SannyDermawan/ledger-kit/runs/143203280049) on merge commit `f00f87b`: the same test passes |

| Step | Transaction | Block |
|---|---|---|
| `fundWithPermit` 1.00 tUSD8 (one signature) | [`0x5fec506f…6a9564a5`](https://explorer-test.qday.info/tx/0x5fec506f7afb860b52be491cf3aafcee425d04fdf49e242fb149606b6a9564a5) | 4654555 |
| Agent's reproduction attested: 0.20 to the agent, 0.80 stays locked | [`0xe45e5b6e…16acb27a`](https://explorer-test.qday.info/tx/0xe45e5b6e12908215f5d06533ce909daba16acb27a3bdeb9134d3b63e12155575) | 4654620 |
| Merged fix attested (same test passes): 0.80 to the developer | [`0x1b246a11…f811109f`](https://explorer-test.qday.info/tx/0x1b246a116b519cc76fe335cd661118925d056c634a09c368c4dca8f7f811109f) | 4654732 |

Every receipt has `status 1`; the escrow holds 0.00 for this bounty. Nobody approved a payout by hand: the maintainer only funded, approved the fork PRs' CI runs (GitHub asks for that on first-time contributors) and merged. Reproduce it with [`web/scripts/live-flow.mjs`](web/scripts/live-flow.mjs).

| The settled bounty on Aevum | Its CI proof |
|---|---|
| <img src="docs/readme/bounty.jpg" alt="Public bounty page on QDay Aevum: 1.00 tUSD8 funded, the AI agent reviewer and the developer both paid" width="100%"> | <img src="docs/readme/proof.jpg" alt="CI proof: bug reproduced with 999 !== 1000, then the same test file passing on the merge commit" width="100%"> |
| Read from the escrow: total, each share, who did what and the receipts. | Each share's evidence: PR, commit, CI result, the sha256 of the test file (identical in both), the evidence hash and the payout transaction. |

An earlier rehearsal ran the same flow on Aevum with Bountwin's built-in GitHub ([`0x567483fa…`](https://explorer-test.qday.info/tx/0x567483fa8fd3dbab02176d9550f7a16146bee0e9637a642287c95871e8c934e4), [`0x6dba0660…`](https://explorer-test.qday.info/tx/0x6dba0660cdbf6a517076f7482f06750f7f74dd256cd9b0f947554612d7d56d97), [`0x9f03700c…`](https://explorer-test.qday.info/tx/0x9f03700c5264a0074d515201759bc1745054075e17365663a2b57a52ba9d73c7)); it is shown on the site as a testnet rehearsal. Earlier deployments (manual-approval v1) are kept in [`deployments/`](deployments/).

## Safety, trust and controls

The contract **cannot read GitHub**. GitHub supplies the evidence, CI decides whether it holds, an attestor fixed at funding signs it, and the escrow pays only the recipients stored at funding. Invariant per bounty, fuzz-tested: `funded = developerPaid + reviewerPaid + locked + refunded`.

| Threat | Where it can happen | Held on-chain by | Held off-chain by | Proven by |
|---|---|---|---|---|
| Prompt injection in an issue or comment | Anyone can write a public issue the agent reads | Nothing to hold: the escrow never sees text | The agent wraps every GitHub text in `<untrusted_*>` blocks the system prompt marks as data, strips control and bidi characters, caps the size and never puts keys or `.env` files in the prompt ([`agent/lib/prompt.mjs`](agent/lib/prompt.mjs)); a validator refuses any answer that is not exactly one file at the agreed test path or that uses processes, network, `process.env`, file writes or `eval` ([`agent/lib/guard.mjs`](agent/lib/guard.mjs)); the server accepts a reproduction PR only if it adds that one test file; CI, not the agent, decides | [`web/lib/agent-guard.test.ts`](web/lib/agent-guard.test.ts) (hostile issue fixture), [`web/e2e/safety.spec.ts`](web/e2e/safety.spec.ts) (real LLM reads a hostile issue and is still only paid for the agreed test) |
| An agent changes production code | A reproduction PR that also edits `src/` | The developer share needs the same test file (same sha256) passing on the merge commit | [`proofs.ts`](web/lib/server/proofs.ts) refuses any diff other than `test_path` ([`proof-rules.ts`](web/lib/proof-rules.ts)) | [`web/lib/proof-rules.test.ts`](web/lib/proof-rules.test.ts), [`web/e2e/safety.spec.ts`](web/e2e/safety.spec.ts) |
| The attestor key leaks | The server that signs CI results | The attestor can never be a recipient; it can only release a still-locked share, to the address stored at funding, once, before the bounty expires, before the signature's own deadline | Attestor key is server-only, never `NEXT_PUBLIC_*`; the relayer key is separate and only pays gas | `test_attestorCannotBeARecipientButCanBeTheFunder`, `test_attestationRejections`, `test_attestationStopsAtBountyExpiry`, `test_eachShareOnlyOnce` |
| Replayed attestation | Anyone who saw a signature | EIP-712 over `(id, kind, evidenceHash, deadline)` with the escrow as verifying contract; a share is paid once | | `test_attestationRejections` (wrong signer, swapped evidence, wrong share, replay, expired deadline) |
| The maintainer runs off with the money | After funding | No admin and no withdrawal path: money leaves only to the stored recipients, or back to the funder after expiry | | `test_onlyFunderReleases`, `test_partialRefundAfterReviewPaid`, `test_noReleaseAtOrAfterExpiry` |
| Weird tokens (fee-on-transfer, rebasing) | Funding | The escrow checks its balance change (`TransferMismatch`) | | `test_rejectsFeeOnTransferToken` |
| Fake GitHub evidence | A forged PR, review or CI result | Only the hash of the evidence is stored | The server re-reads GitHub itself: author, repository, base branch, issue reference, commit, and the `bountwin-verify` check run created by the `github-actions` app on that exact commit | Code: [`proofs.ts`](web/lib/server/proofs.ts), [`ci.ts`](web/lib/server/ci.ts); exercised by [`web/e2e/proof.spec.ts`](web/e2e/proof.spec.ts) and the [real run](#on-chain-proof) |
| Chain reorganisation | Indexer and receipts | | The indexer rewinds 12 blocks when a checkpoint's block hash changes; Pending becomes Paid only after a receipt | Code: [`indexer.ts`](web/lib/server/indexer.ts) (no dedicated automated test) |
| Privacy | On-chain data | Only evidence hashes and addresses are stored, no personal data | | |

## Try it in two minutes

Requirements: Node 24+ and Foundry.

```bash
git clone --recursive https://github.com/SannyDermawan/Bountwin && cd Bountwin
cd web && npm ci && cd ..
./scripts/dev-local.sh      # Anvil + mock tUSD8 + escrow + fixture GitHub, then http://localhost:3000
```

In the app, open the account menu and sign in as **Maya** (maintainer), **Andi** (developer) or **Budi** (reviewer). Each one gets a local wallet. Create a bounty as Maya, accept it as Andi and Budi, fund it as Maya, then use the dashed **Simulated GitHub** panel on the bounty page to open a PR, review, push a commit or merge. Things worth trying: a PR to the wrong branch, a review that goes stale after a new commit, and a release after expiry. Each one is rejected with the reason.

To run the same flow against the deployed Aevum escrow with your own testnet wallets, see [rehearse on Aevum](docs/TECHNICAL.md#rehearse-on-aevum-from-localhost).

## Tests

| Suite | Command | Result |
|---|---|---|
| Contract, 1024 fuzz runs | `cd contracts && forge test` | 26 passed |
| Unit: money, split, terms hash incl. proof spec | `cd web && npm test` | 7 passed |
| E2E: landing, 404, manual three-role flow, pay-on-proof flow with the real AI agent | `cd web && npm run e2e` | 4 passed |
| The same flow on real GitHub and QDay Aevum | `node web/scripts/live-flow.mjs`, see [proof](#on-chain-proof) | settled, 3 receipts |

Contract tests cover funding validation, attestation releases (wrong signer, swapped evidence, wrong share, replay, expired deadline, bounty expiry, attestor as recipient), permit funding and a front-run permit, payouts in either order, rounding, expiry with partial refund, authorization, one-time payment, isolation between bounties, fee-on-transfer rejection and events. Gas (Foundry, median of successful calls): `fund` 184,748 · `fundWithPermit` 190,360 · `releaseWithAttestation` about 80,000 · `releaseReview` 69,987 · `releaseDeveloper` 67,264 · `refundExpired` 47,333.

## Environment

Copy [`web/.env.example`](web/.env.example). Variables starting with `NEXT_PUBLIC_` reach the browser; the rest stay on the server.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_CHAIN` | `aevum` (default) or `local` for the Anvil demo |
| `NEXT_PUBLIC_ESCROW_ADDRESS` · `NEXT_PUBLIC_ESCROW_START_BLOCK` | Deployed escrow and the block the indexer starts from (`0x4Bca…5716`, `4553570` on Aevum) |
| `NEXT_PUBLIC_RPC_URL` | Optional RPC override, defaults to `https://rpc-test.qday.info` |
| `NEXT_PUBLIC_REPO_URL` | Source link in the footer |
| `GITHUB_MODE` | `live` (OAuth App) or `fixture` (built-in GitHub with demo personas) |
| `GITHUB_CLIENT_ID` · `GITHUB_CLIENT_SECRET` | GitHub OAuth App, callback `https://<host>/api/auth/github/callback` |
| `GITHUB_TOKEN` | Optional, raises the GitHub rate limit for sync |
| `TURSO_DATABASE_URL` · `TURSO_AUTH_TOKEN` | Hosted database (Turso). Unset locally |
| `DATA_DIR` | Directory for the local SQLite file when Turso is not set |
| `NEXT_PUBLIC_TOKEN_ADDRESS` · `NEXT_PUBLIC_DEMO_WALLETS` | Local chain only: mock tUSD8 and the built-in demo wallets |

## API

Public reads need no session. Writes need the session cookie and a same-origin request; role, wallet and repository permission are checked again on the server.

```http
GET    /api/bounties                       list with each share and its status
GET    /api/bounties/:id                   public view, synced from GitHub and the chain
POST   /api/bounties                       create a draft
PATCH  /api/bounties/:id                   edit a draft { ...draft, version }       409 if it changed meanwhile
POST   /api/bounties/:id/accept            { version }
POST   /api/bounties/:id/fund              { version } -> { fundingId, termsHash, developer, reviewer, total, reviewerBps, expiresAt }
POST   /api/bounties/:id/pr                { number }  -> 400 with field: repo | author | branch | issue | state
POST   /api/bounties/:id/review            { reviewId, testSteps, actualResult, expectedResult }
POST   /api/bounties/:id/release           { kind: "review" | "developer" } -> { evidenceHash }
POST   /api/bounties/:id/tx                { kind, hash }   recorded as Pending until the receipt confirms
```

```bash
curl -s https://<host>/api/bounties/bwmzdk0da8 | jq '.totals'
# { "funded": "1000000", "paid": "1000000", "locked": "0", "refunded": "0" }   (6 decimals: 1.00 tUSD8)
```

## Under the hood

| Part | What it is |
|---|---|
| [`contracts/`](contracts/) | `BountwinEscrow.sol`: one immutable ERC-20, SafeERC20, reentrancy guard, four functions |
| [`web/lib/server/`](web/lib/server/) | GitHub OAuth and checks, wallet binding, versioned drafts, release preparation, event indexer with reorg rewind |
| [`web/components/`](web/components/) | Explore, My work, create wizard, bounty page with role-specific actions; Pending becomes Paid only after the receipt |
| [`scripts/`](scripts/) | Local demo, Aevum deploy with preflight checks, Aevum rehearsal |

Data model, money rules and the full setup notes are in [docs/TECHNICAL.md](docs/TECHNICAL.md).

## Constraints and roadmap

**Known constraints**

- One maintainer, one developer and one reviewer per bounty; public repositories only.
- The contract trusts the funder's judgement of GitHub evidence by design. It cannot read GitHub, so it stores the hash of what the funder approved.
- GitHub sync runs on page view and on demand; webhooks are not wired yet.
- The testnet faucet hands out a few tUSD8 a day, so the on-chain proof uses a 1.00 tUSD8 bounty.

**Roadmap**

- Multiple reviewers per bounty, each with their own share.
- GitHub App attestation so the evidence is signed by GitHub-side code, not only checked by the server.
- Scoped session keys and spend caps for maintainers who fund many bounties.
- A small protocol fee on settled payouts, then mainnet tUSD8 when QDay launches.

## License

MIT. Third-party licenses are listed in [NOTICE.md](NOTICE.md). Built for the [Aevum Builder Challenge #1](https://dorahacks.io/hackathon/qday/detail) on QDay.
