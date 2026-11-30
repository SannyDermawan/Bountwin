import "server-only";
import { NextResponse } from "next/server";
import { GitHubError } from "./github";
import { HttpError } from "./session";
import { AmountError } from "../money";

const json = (data: unknown, init?: ResponseInit) =>
  new NextResponse(JSON.stringify(data, (_, v) => (typeof v === "bigint" ? v.toString() : v)), {
    ...init,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...init?.headers },
  });

/** Wrap a route handler: typed errors become clear JSON responses with a field hint. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<unknown>) {
  return async (...args: A) => {
    try {
      const out = await fn(...args);
      return out instanceof Response ? out : json(out ?? { ok: true });
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, field: e.field }, { status: e.status });
      if (e instanceof AmountError) return json({ error: e.message, field: "amount" }, { status: 400 });
      if (e instanceof GitHubError)
        return json(
          { error: e.message, rateLimitedUntil: e.rateLimitedUntil, source: "github" },
          { status: e.rateLimitedUntil ? 429 : e.status === 404 ? 404 : 502 },
        );
      console.error(e);
      return json({ error: "Something went wrong on the server. Try again." }, { status: 500 });
    }
  };
}

export async function body<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "Request body must be JSON");
  }
}
