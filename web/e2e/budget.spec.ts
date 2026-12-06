import { expect, test, type Page } from "@playwright/test";

// Maintainer Budget, end to end on the local chain: deposit, allow the keeper with caps, a bounty funded by the
// keeper from the budget with no signature from the maintainer, then one-click revoke, after which the keeper
// cannot fund the next bounty and the page says why.
const ORIGIN = { origin: process.env.E2E_BASE_URL ?? "http://localhost:3000" };
const AGENT = process.env.E2E_AGENT_ADDRESS ?? "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65";
const DEV = process.env.E2E_DEVELOPER ?? "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";

async function as(page: Page, label: RegExp) {
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("button", { name: label }).click();
  await expect(page.getByRole("button", { name: "Account" })).toBeVisible();
  await page.waitForTimeout(1500);
}

async function budgetBounty(page: Page, title: string) {
  const { number } = await (await page.request.post("/api/dev/fixture", { data: { action: "newIssue", title }, headers: ORIGIN })).json();
  const draft = await page.request.post("/api/bounties", {
    headers: ORIGIN,
    data: {
      repo: "bountwin-labs/ledger-kit", issueNo: number, title, acceptanceCriteria: "Totals in zero-decimal currencies round once.",
      baseBranch: "main", developerLogin: "andi-dev", developerAddress: DEV, reviewerLogin: "repro-agent", reviewerAddress: AGENT,
      total: "2", reviewerPercent: "20", expiresAt: Math.floor(Date.now() / 1000) + 7 * 86400,
      payoutMode: "proof", testPath: "tests/invoice-jpy.test.js", testName: "JPY total rounds once, not per line", expectedFailure: "999 !== 1000",
      fundingSource: "budget",
    },
  });
  expect(draft.ok(), await draft.text()).toBeTruthy();
  const { id } = await draft.json();
  for (const who of [/Andi/, /AI reviewer/]) {
    await page.goto(`/app/bounties/${id}`);
    await as(page, who);
    await page.getByRole("button", { name: "Accept terms v1" }).click();
    await expect(page.getByRole("button", { name: "Accept terms v1" })).toHaveCount(0);
  }
  return id as string;
}

test("budget: the keeper funds a bounty within the caps, and cannot after a one-click revoke", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/app/budget");
  await as(page, /Maya/);

  // 1. Deposit and allow the keeper (20 per 30 days, 5 per bounty).
  await page.getByLabel("Amount to deposit (tUSD8)").fill("10");
  await page.getByRole("button", { name: "Deposit", exact: true }).click();
  await expect(page.getByText("Deposit: confirmed")).toBeVisible({ timeout: 60_000 });
  const keeper = page.getByRole("region", { name: "Keeper permission" });
  if (await keeper.getByRole("button", { name: "Allow keeper" }).isVisible()) {
    await keeper.getByRole("button", { name: "Allow keeper" }).click();
  } else {
    await keeper.getByRole("button", { name: "Change the limits" }).click();
    await keeper.getByRole("button", { name: "Save new limits" }).click();
  }
  await expect(page.getByText(/Permission( update)?: confirmed/)).toBeVisible({ timeout: 60_000 });
  await expect(keeper.getByText("Active")).toBeVisible();

  // 2. A bounty that funds from the budget: the keeper locks it as soon as both contributors accept.
  const id = await budgetBounty(page, "Budget-funded bounty");
  await as(page, /Maya/);
  for (let i = 0; i < 20 && !(await page.getByText("Funded from the maintainer's budget", { exact: true }).isVisible()); i++) {
    await page.getByRole("button", { name: /Refresh from GitHub and chain/ }).click();
    await page.waitForTimeout(1500);
  }
  await expect(page.getByText("Funded from the maintainer's budget", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Summary" })).toContainText("Locked in escrow");
  await expect(page.getByRole("button", { name: /Sign and fund/ })).toHaveCount(0); // no signature from the maintainer
  await expect(page.getByRole("region", { name: "Receipts" })).toContainText("Money locked in escrow");

  // 3. The budget page shows the spend and the funding in its history.
  await page.goto("/app/budget");
  await expect(page.getByRole("region", { name: "Budget history" })).toContainText("Keeper funded", { timeout: 30_000 });
  await expect(page.getByRole("region", { name: "Keeper permission" })).toContainText("Spent this period");

  // 4. One-click revoke; the keeper can no longer fund, and the next bounty says why.
  await page.getByRole("button", { name: "Revoke keeper" }).click();
  await expect(page.getByText("Revoke: confirmed")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("region", { name: "Keeper permission" }).getByText("Revoked")).toBeVisible();
  await expect(page.getByRole("region", { name: "Budget history" })).toContainText("Keeper permission revoked", { timeout: 30_000 });

  const second = await budgetBounty(page, "After the revoke");
  await as(page, /Maya/);
  await page.goto(`/app/bounties/${second}`);
  await expect(page.getByText("The budget session was revoked. Create a new session to fund from the budget again.", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("region", { name: "Summary" })).toContainText("Both people accepted");
  expect(id).not.toBe(second);
});
