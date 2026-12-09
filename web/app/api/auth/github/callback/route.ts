import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createSession, upsertUser } from "@/lib/server/session";
import { fetchRetry } from "@/lib/net";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const jar = await cookies();
  const expected = jar.get("bw_oauth_state")?.value;
  jar.delete("bw_oauth_state");
  const fail = (reason: string) => NextResponse.redirect(new URL(`/app?signin_error=${encodeURIComponent(reason)}`, url));
  if (!expected || url.searchParams.get("state") !== expected) return fail("Sign-in expired or was tampered with. Try again.");
  const code = url.searchParams.get("code");
  if (!code) return fail("GitHub did not return a code");

  const tokenRes = await fetchRetry("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.GITHUB_CLIENT_ID,
      client_secret: process.env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: `${url.origin}/api/auth/github/callback`,
    }),
  });
  const token = (await tokenRes.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!token.access_token) return fail(token.error_description ?? "GitHub sign-in failed");

  const userRes = await fetchRetry("https://api.github.com/user", {
    headers: { Authorization: `Bearer ${token.access_token}`, Accept: "application/vnd.github+json", "User-Agent": "bountwin" },
  });
  if (!userRes.ok) return fail("Could not read your GitHub profile");
  const gh = (await userRes.json()) as { id: number; login: string; avatar_url: string };
  await createSession(await upsertUser(gh, token.access_token));
  return NextResponse.redirect(new URL("/app", url));
}
