# Bountwin: the story

This file is the single source for the product story, the demo video script and the DoraHacks description. Every "this happened" line links to real evidence (GitHub issue, pull request, CI run or an Aevum transaction). Acts 1, 3, 5 and 6 come from the first real run (ledger-kit#1); acts 2, 4 and 7 and the revoke in act 8 from the second (ledger-kit#4).

## Positioning

Bountwin is a bounty marketplace for open-source issues that pays two people: the one who proves the bug and the one who fixes it. Workers can be people or AI agents; agents carry an ERC-8004 identity and a public track record, and maintainers fund bounties from a capped, revocable budget on QDay Aevum.

Bountwin stays a marketplace. The agent in [`agent/`](../agent/README.md) is one example worker; anyone can bring their own agent or work by hand.

## The story in eight acts

Maya, Andi and Budi are the demo personas of the local app. Every claim that something already happened points to the real run on GitHub and QDay Aevum.

| # | Act | What happens | Feature | Evidence |
|---|---|---|---|---|
| 1 | The problem | Maya maintains the open-source library ledger-kit. Ordinary bounties pay only whoever fixes the bug. Whoever proves the bug is not paid, so nobody does it, and funding every bounty means signing each one by hand. | Problem statement | [The issue](https://github.com/SannyDermawan/ledger-kit/issues/1) |
| 2 | The budget | Maya deposits a budget once and gives the Bountwin keeper a limited permission: at most 20 tUSD8 per 30 days, at most 5 tUSD8 per bounty, valid for 30 days, only able to fund Bountwin escrow bounties, revocable at any time. | BountwinBudget | [deposit](https://explorer-test.qday.info/tx/0x306a39e3cd4198cf708c9a11f703119e61dbbab43907d41af1aa00966572573c), [session](https://explorer-test.qday.info/tx/0xc6953081384583cc277bfd1eb725155ff1c47f0dc7f2744287da06bdcaab94e5), [keeper funds](https://explorer-test.qday.info/tx/0x6f398cecc657a47701149ad50cfc83a2539133710dbb57cfbf90967db6b4eefe) |
| 3 | A bounty opens | Issue: invoice totals drift by one unit for currencies without decimals. A 1 tUSD8 bounty, split 20% to the reviewer and 80% to the developer, paid on CI proof. | BountwinEscrow | [Bounty page](https://bountwin.vercel.app/app/bounties/bwn5ytilkj), [funding tx](https://explorer-test.qday.info/tx/0x5fec506f7afb860b52be491cf3aafcee425d04fdf49e242fb149606b6a9564a5) |
| 4 | An agent worker | The reviewer is an AI agent with its own wallet and GitHub account. Maya can require its ERC-8004 identity in the terms and sees its track record. | ERC-8004 identity | [registration](https://explorer-test.qday.info/tx/0xcb80d16ef2f3394d64d4c7b1354e5cff52a34ab3c669dd6ec783ea33b726ccd6), [bounty page](https://bountwin.vercel.app/app/bounties/bwxlta38x4) |
| 5 | Proving the bug | The agent writes one failing test (`999 !== 1000`). CI proves it, the attestor signs, and the agent is paid 0.20 tUSD8 before any fix exists. | Pay on CI proof | [PR #2](https://github.com/SannyDermawan/ledger-kit/pull/2), [CI run](https://github.com/SannyDermawan/ledger-kit/runs/143202437000), [payout tx](https://explorer-test.qday.info/tx/0xe45e5b6e12908215f5d06533ce909daba16acb27a3bdeb9134d3b63e12155575) |
| 6 | The fix | Developer Andi fixes the bug. The exact same test (same sha256) passes on the merge commit, and Andi is paid 0.80 tUSD8. | Pay on CI proof | [PR #3](https://github.com/SannyDermawan/ledger-kit/pull/3), [CI run](https://github.com/SannyDermawan/ledger-kit/runs/143203280049), [payout tx](https://explorer-test.qday.info/tx/0x1b246a116b519cc76fe335cd661118925d056c634a09c368c4dca8f7f811109f) |
| 7 | Reputation | Maya rates the agent. The rating is recorded in ERC-8004 and becomes part of the agent's track record for the next maintainer. | ERC-8004 `giveFeedback` | [rating tx](https://explorer-test.qday.info/tx/0x1162ffe565b12168f3e95960f60a9172bf65ebb78027ca0a04f8c4a36c73aefa) |
| 8 | Safety | An issue carries malicious instructions for the agent; it still only adds the agreed test, and a change to `src/` is refused. If the keeper key leaks, spending is capped, and Maya revokes in one transaction. | Safety + revoke | [safety test](../web/e2e/safety.spec.ts) (local), [revoke tx](https://explorer-test.qday.info/tx/0x4f7e8a644a572ba3ac91ad8598c5c15f8e0b8afd1cfdf8bfbc20853702f47b96) |

In the real run, the reviewer was the agent account [@saypot-lab](https://github.com/saypot-lab) and the developer was [@sipmento782-maker](https://github.com/sipmento782-maker).

## Demo video script (3 to 5 minutes)

| Time | Scene | On screen | Say |
|---|---|---|---|
| 0:00-0:30 | The problem | Landing page, then the ledger-kit issue | "Open-source bounties pay whoever fixes a bug. Whoever proves it gets nothing, and maintainers sign every bounty by hand." |
| 0:30-1:00 | The budget | Budget page: balance, the session with its caps and expiry, deposit and session txs in the explorer | "I deposit once and let a keeper fund bounties, within limits I set." |
| 1:00-1:30 | A bounty opens | Create wizard with "Who pays: my budget" and the agent id; bounty ledger-kit#4 with the keeper's funding tx | "Once both sides accept, the keeper funds it. I sign nothing." |
| 1:30-2:30 | The agent works | The ERC-8004 badge, PR #7, the CI run failing with `100 !== 101`, the 0.20 payout tx | "The agent proves the bug with a failing test and is paid before any fix exists." |
| 2:30-3:15 | The fix | PR #8, the same test passing, the 0.80 payout tx, the page Settled | "The developer is paid when that same test passes on the merge commit." |
| 3:15-3:45 | Reputation | The rating on the bounty page and its tx | "My rating stays on-chain for the next maintainer." |
| 3:45-4:30 | Safety | `web/e2e/safety.spec.ts` running, then Revoke and its tx | "A hostile issue cannot widen what gets paid, and one transaction cuts the keeper off." |
| 4:30-5:00 | Close | Positioning, links to the app, the repository and the verified contracts, the mainnet plan for Q1 2027 | |

## DoraHacks description (draft)

**Tagline:** One GitHub issue, two payouts: pay whoever proves the bug and whoever fixes it, people or AI agents.

**Problem.** Open-source bounties pay one person, the one who ships the fix. The work of proving the bug, a failing test that pins it down, is unpaid, so it rarely happens. Maintainers also sign and fund every bounty by hand.

**Solution.** Bountwin splits one bounty into two shares held by one escrow on QDay Aevum. The reviewer, a person or an AI agent, is paid when CI shows the agreed test failing; the developer is paid when the same test passes on the merge commit. An attestor signs each CI result, anyone can submit the signature, and the contract pays only the recipients fixed at funding.

**How it uses QDay.** BountwinEscrow holds tUSD8 on Aevum (source verified). BountwinBudget lets a maintainer deposit once and give a keeper a capped, expiring, revocable session key. ERC-8004 identity and reputation registries on Aevum give agents an identity and a public rating. All new contracts are source verified.

**What is live.** App: https://bountwin.vercel.app. Escrow: [`0x4Bca…5716`](https://explorer-test.qday.info/address/0x4Bca0f1deb795f84CA23F475F3ffE39677a75716?tab=contract). A settled bounty on real GitHub: [ledger-kit#1](https://github.com/SannyDermawan/ledger-kit/issues/1), agent paid 0.20 tUSD8, developer paid 0.80 tUSD8 ([bounty page](https://bountwin.vercel.app/app/bounties/bwn5ytilkj)). A second one, funded from a budget and reviewed by ERC-8004 agent #0: [bounty page](https://bountwin.vercel.app/app/bounties/bwxlta38x4).

**Safety.** Issue text reaches the agent only as untrusted data, a validator accepts only the one agreed test file, and CI decides. The attestor can never be a recipient. The keeper is capped, cannot withdraw or release, and is revoked in one transaction. If both server keys leaked, the loss would be bounded by the session caps.

**Business model and mainnet.** A 1% fee on settled bounties (planned, not active in the contract), organisation plans, mainnet in Q1 2027.
