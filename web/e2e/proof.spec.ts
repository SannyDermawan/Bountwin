import { expect, test, type Page } from "@playwright/test";

// Pay on CI proof, end to end through the UI. The reviewer is the reference AI agent (agent/reviewer.mjs),
// which calls a real LLM (API_KEY_GROQ in the root .env), so this test needs network access.
const ORIGIN = { origin: process.env.E2E_BASE_URL ?? "http://localhost:3000" };
const AGENT = process.env.E2E_AGENT_ADDRESS ?? "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65";
const DEV = process.env.E2E_DEVELOPER ?? "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";
const TOTAL = Number(process.env.E2E_TOTAL ?? "100");

async function as(page: Page, label: RegExp) {
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("button", { name: label }).click();
  await expect(page.getByRole("button", { name: "Account" })).toBeVisible();
  await page.waitForTimeout(1500);
}

test("pay on CI proof: the AI agent is paid for reproducing the bug, the developer when the same test passes", async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto("/app");
  await as(page, /Maya/);

  const { number } = await (await page.request.post("/api/dev/fixture", { data: { action: "newIssue", title: "JPY totals drift" }, headers: ORIGIN })).json();
  const draft = await page.request.post("/api/bounties", {
    headers: ORIGIN,
    data: {
      repo: "bountwin-labs/ledger-kit", issueNo: number, title: "JPY invoice totals drift by one yen", acceptanceCriteria: "Totals in zero-decimal currencies round once.",
      baseBranch: "main", developerLogin: "andi-dev", developerAddress: DEV, reviewerLogin: "repro-agent", reviewerAddress: AGENT,
      total: String(TOTAL), reviewerPercent: "20", expiresAt: Math.floor(Date.now() / 1000) + 7 * 86400,
      payoutMode: "proof", testPath: "tests/invoice-jpy.test.js", testName: "JPY total rounds once, not per line", expectedFailure: "999 !== 1000",
    },
  });
  expect(draft.ok()).toBeTruthy();
  const { id } = await draft.json();
  const url = `/app/bounties/${id}`;

  for (const who of [/Andi/, /repro-agent/]) {
    await page.goto(url);
    await as(page, who);
    await page.getByRole("button", { name: "Accept terms v1" }).click();
    await expect(page.getByRole("button", { name: "Accept terms v1" })).toHaveCount(0);
  }

  await page.goto(url);
  await as(page, /Maya/);
  await page.getByRole("button", { name: /Sign and fund/ }).click();
  await expect(page.getByText("Funding: confirmed")).toBeVisible({ timeout: 60_000 });

  // The agent runs as its own process with its own wallet; CI really runs the test it writes.
  await page.getByRole("button", { name: /Run @repro-agent/ }).click();
  await expect(page.getByText(/reviewer payout relayed: 0x/)).toBeVisible({ timeout: 180_000 });
  await page.getByRole("button", { name: /Refresh from GitHub and chain/ }).click();
  const summary = page.getByRole("region", { name: "Summary" });
  await expect(summary).toContainText((TOTAL * 0.2).toFixed(2), { timeout: 30_000 });
  await expect(page.getByRole("region", { name: "CI proof" })).toContainText("999 !== 1000");

  // Developer fixes it, keeping the agent's test; the maintainer merges; the same test passes on the merge commit.
  await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/dev/fixture") && !!r.request().postData()?.includes("openPull")),
    page.getByRole("button", { name: /Open fix PR/ }).click(),
  ]);
  const state = await (await page.request.post("/api/dev/fixture", { data: { action: "state" }, headers: ORIGIN })).json();
  const fixPr = state.pulls.filter((p: { user: { login: string } }) => p.user.login === "andi-dev").at(-1).number;
  await as(page, /Andi/);
  await page.getByLabel("PR number").fill(String(fixPr));
  await page.getByRole("button", { name: /Link PR/ }).click();
  await as(page, /Maya/);
  await page.getByRole("button", { name: /Merge fix PR/ }).click();
  for (let i = 0; i < 20; i++) {
    await page.getByRole("button", { name: /Refresh from GitHub and chain/ }).click();
    if (await page.getByText("Both payouts are settled").isVisible()) break;
    await page.waitForTimeout(2000);
  }
  await expect(page.getByText("Both payouts are settled")).toBeVisible();
  await expect(page.getByRole("region", { name: "CI proof" })).toContainText("passes on");
});
