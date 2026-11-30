import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { githubMode } from "@/lib/server/github";
import { randomId } from "@/lib/server/session";

export async function GET(req: Request) {
  const url = new URL(req.url);
  if (githubMode() === "fixture") return NextResponse.redirect(new URL("/app?signin=demo", url));
  const state = randomId(24);
  (await cookies()).set("bw_oauth_state", state, { httpOnly: true, sameSite: "lax", secure: url.protocol === "https:", path: "/", maxAge: 600 });
  const auth = new URL("https://github.com/login/oauth/authorize");
  auth.searchParams.set("client_id", process.env.GITHUB_CLIENT_ID!);
  auth.searchParams.set("redirect_uri", `${url.origin}/api/auth/github/callback`);
  auth.searchParams.set("scope", "read:user");
  auth.searchParams.set("state", state);
  return NextResponse.redirect(auth);
}
