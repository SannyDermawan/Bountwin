# ledger-kit (Bountwin demo repository)

A tiny invoice library with a real bug, ready to run a Bountwin bounty that pays on CI proof on live GitHub.

**The bug.** `invoiceTotal` rounds every line before summing. For zero-decimal currencies the total drifts: three lines of ¥333.40 show ¥999 instead of ¥1,000.

## Set it up

1. Create a **public** GitHub repository from this folder and push it to `main`.
2. Open an issue, for example *Invoice totals drift by one unit with zero-decimal currencies*.
3. Leave Actions enabled. Two workflows are included:
   - `bountwin-test` runs the tests on every pull request and push to `main` with read-only permissions, using the report script from the default branch.
   - `bountwin-verify` runs after it, from the default branch, and publishes the report as the **`bountwin-verify`** check run on the tested commit. It never checks out pull request code.
4. In Bountwin (live GitHub mode), create a bounty for the issue with **Pay on CI proof**:
   - test file `tests/invoice-jpy.test.js`
   - test name `JPY total rounds once, not per line`
   - failure that proves the bug `999 !== 1000`
5. Name the reviewer: a person, or the reference agent's GitHub account (`agent/README.md`).

## What gets paid

| Share | Evidence |
|---|---|
| Reviewer | A PR that only adds `tests/invoice-jpy.test.js`; the `bountwin-verify` check on its head commit shows that test failing with `999 !== 1000` and every other test passing |
| Developer | The merged fix; the `bountwin-verify` check on the merge commit shows the same test file (same sha256) passing and nothing failing |

## Report format

`.github/scripts/bountwin-report.mjs` prints:

```json
{
  "commit": "<sha>",
  "tests": [{ "id": "tests/invoice-jpy.test.js > JPY total rounds once, not per line", "status": "failed", "message": "…999 !== 1000" }],
  "files": { "tests/invoice-jpy.test.js": "0x<sha256>" }
}
```
