import { expect, test, type Page } from "@playwright/test";

// Defaults are Anvil accounts 2-3; a testnet rehearsal passes its own wallets and a smaller total.
const DEV = process.env.E2E_DEVELOPER ?? "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";
const REV = process.env.E2E_REVIEWER ?? "0x90F79bf6EB2c4f870365E785982E1f101E93b906";
const TOTAL = Number(process.env.E2E_TOTAL ?? "100");
const fmt = (n: number) => n.toFixed(2);

/** Switch persona through the account menu; the local demo wallet is linked by signature. */
async function as(page: Page, label: RegExp) {
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("button", { name: label }).click();
  await expect(page.getByRole("button", { name: "Account" })).toBeVisible();
  await page.waitForTimeout(1500);
}

test("landing shows the hero, the walkthrough and the receipt footer", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Two payouts.");
  await page.getByRole("tab", { name: "Fund" }).click();
  await expect(page.getByRole("tab", { name: "Fund" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Built on", { exact: false }).or(page.getByText("Local demo chain"))).toBeVisible();
});

test("unknown bounty id is a 404", async ({ page }) => {
  const res = await page.goto("/app/bounties/does-not-exist");
  expect(res?.status()).toBe(404);
});

test("main demo: fund, pay reviewer 20% while 80% stays locked, then pay developer", async ({ page }) => {
  await page.goto("/app");
  await as(page, /Maya/);

  const { number } = await (await page.request.post("/api/dev/fixture", { data: { action: "newIssue", title: "E2E rounding bug" }, headers: { origin: process.env.E2E_BASE_URL ?? "http://localhost:3000" } })).json();
  const draft = await page.request.post("/api/bounties", {
    headers: { origin: process.env.E2E_BASE_URL ?? "http://localhost:3000" },
    data: {
      repo: "bountwin-labs/ledger-kit", issueNo: number, title: "E2E bounty", acceptanceCriteria: "Totals match.", baseBranch: "main",
      developerLogin: "andi-dev", developerAddress: DEV, reviewerLogin: "budi-review", reviewerAddress: REV,
      total: String(TOTAL), reviewerPercent: "20", expiresAt: Math.floor(Date.now() / 1000) + 7 * 86400,
    },
  });
  expect(draft.ok()).toBeTruthy();
  const { id } = await draft.json();
  const url = `/app/bounties/${id}`;

  for (const who of [/Andi/, /Budi/]) {
    await page.goto(url);
    await as(page, who);
    await page.getByRole("button", { name: "Accept terms v1" }).click();
    await expect(page.getByRole("region", { name: /Accept terms/ })).toHaveCount(0);
  }

  await page.goto(url);
  await as(page, /Maya/);
  await page.getByRole("button", { name: /Sign and fund/ }).click();
  await expect(page.getByText("Funding: confirmed")).toBeVisible({ timeout: 60_000 });

  const post = (data: object) => page.request.post("/api/dev/fixture", { data: { bountyId: id, ...data }, headers: { origin: process.env.E2E_BASE_URL ?? "http://localhost:3000" } }).then((r) => r.json());
  const authed = (path: string, data: object) => page.request.post(path, { data, headers: { origin: process.env.E2E_BASE_URL ?? "http://localhost:3000" } });
  const { number: pr } = await post({ action: "openPull" });
  await authed("/api/auth/demo", { as: "developer" });
  expect((await authed(`/api/bounties/${id}/pr`, { number: pr })).ok()).toBeTruthy();
  const { reviewId } = await post({ action: "review", outcome: "CHANGES_REQUESTED" });
  await authed("/api/auth/demo", { as: "reviewer" });
  expect((await authed(`/api/bounties/${id}/review`, { reviewId, testSteps: "steps", actualResult: "1000", expectedResult: "999" })).ok()).toBeTruthy();
  await authed("/api/auth/demo", { as: "maintainer" });

  await page.goto(url);
  await page.getByRole("button", { name: /Accept review and pay/ }).click();
  await expect(page.getByText("Review payout: confirmed")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Waiting for the developer to update the PR")).toBeVisible();
  const summary = page.getByRole("region", { name: "Summary" });
  await expect(summary).toContainText(fmt(TOTAL * 0.2));
  await expect(summary).toContainText(fmt(TOTAL * 0.8));

  await post({ action: "pushCommit" });
  await post({ action: "merge" });
  await page.goto(url);
  await page.getByRole("button", { name: /Release developer payout/ }).click();
  await expect(page.getByText("Developer payout: confirmed")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Both payouts are settled")).toBeVisible();

  // Visitor view is read-only and the receipt survives a reload.
  await authed("/api/auth/logout", {});
  await page.goto(url);
  await expect(page.getByText("Both payouts are settled")).toBeVisible();
  await expect(page.getByRole("button", { name: /Release|Accept|fund/i })).toHaveCount(0);
});
