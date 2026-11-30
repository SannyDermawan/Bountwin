import { spawn } from "node:child_process";
import path from "node:path";
import { body, handle } from "@/lib/server/api";
import { githubMode } from "@/lib/server/github";
import { assertSameOrigin, HttpError } from "@/lib/server/session";

// Local demo convenience: start the reference reviewer agent (agent/reviewer.mjs) as its own process,
// with its own wallet, exactly as you would from a terminal. It talks to this server over HTTP like any client.
const ANVIL_4 = "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a";

export const POST = handle(async (req: Request) => {
  await assertSameOrigin();
  if (githubMode() !== "fixture") throw new HttpError(404, "Not available");
  const { bountyId } = await body<{ bountyId: string }>(req);
  if (!/^bw[a-z0-9]+$/.test(String(bountyId))) throw new HttpError(400, "Unknown bounty");
  const origin = new URL(req.url).origin;
  const script = path.join(process.cwd(), "..", "agent", "reviewer.mjs");
  const log: string[] = [];
  const code = await new Promise<number>((resolve) => {
    const child = spawn(process.execPath, [script, bountyId], {
      env: { ...process.env, BOUNTWIN_URL: origin, AGENT_KEY: process.env.NEXT_PUBLIC_DEMO_KEY_AGENT || ANVIL_4 },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const push = (d: Buffer) => log.push(...String(d).split(/\r?\n/).filter(Boolean));
    child.stdout.on("data", push);
    child.stderr.on("data", push);
    const timer = setTimeout(() => child.kill(), 240_000);
    child.on("exit", (c) => {
      clearTimeout(timer);
      resolve(c ?? 1);
    });
  });
  return { code, log };
});
