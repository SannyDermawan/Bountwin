// Captures the README images from a running app (default http://localhost:3000).
// Usage: node scripts/readme-shots.mjs [bountyId]   → writes ../docs/readme/*.png and demo frames
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = path.resolve(process.cwd(), "../docs/readme");
const FRAMES = path.join(OUT, "frames");
const bountyId = process.argv[2];
mkdirSync(FRAMES, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: "dark" });
// hide the Next.js dev badge in captures
await ctx.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
  const s = document.createElement("style");
  s.textContent = "nextjs-portal{display:none!important}";
  document.head.appendChild(s);
}));
const page = await ctx.newPage();
const wait = (ms) => page.waitForTimeout(ms);

// 1. Landing hero
await page.goto(BASE, { waitUntil: "networkidle" });
await wait(2500);
await page.screenshot({ path: path.join(OUT, "landing.png") });

// 2. Walkthrough frames: each chapter of the scroll demo, stage only
const tabs = page.getByRole("tablist", { name: "Walkthrough steps" }).getByRole("tab");
await page.locator("#demo").scrollIntoViewIfNeeded();
let n = 0;
for (let i = 0; i < 6; i++) {
  await tabs.nth(i).click();
  await wait(1400);
  const stage = page.locator("#demo .lg\\:block .sticky").first();
  for (let f = 0; f < 18; f++) {
    await stage.screenshot({ path: path.join(FRAMES, `${String(n++).padStart(3, "0")}.png`), scale: "css" });
    await wait(330);
  }
}

// 3. Explore and a real bounty page
await page.goto(`${BASE}/app`, { waitUntil: "networkidle" });
await wait(1500);
await page.screenshot({ path: path.join(OUT, "explore.png") });
if (bountyId) {
  await page.goto(`${BASE}/app/bounties/${bountyId}`, { waitUntil: "networkidle" });
  await wait(2500);
  await page.screenshot({ path: path.join(OUT, "bounty.png"), fullPage: false });
  const proof = page.getByRole("region", { name: "CI proof" });
  if (await proof.count()) {
    await proof.scrollIntoViewIfNeeded();
    await wait(600);
    await proof.screenshot({ path: path.join(OUT, "proof.png") });
  }
}

await browser.close();
console.log(`frames: ${n}`);
