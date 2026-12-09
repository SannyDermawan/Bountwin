/**
 * fetch with retries for network failures only (connection reset, DNS, timeout): HTTP error responses are
 * returned as they are. Flaky links between the server and GitHub, Turso or the RPC should not fail a request.
 */
export async function fetchRetry(input: string | URL, init?: RequestInit, tries = 4): Promise<Response> {
  for (let i = 0; ; i++) {
    try {
      return await fetch(input, init);
    } catch (e) {
      if (i >= tries - 1) throw e;
      await new Promise((r) => setTimeout(r, 500 * 2 ** i));
    }
  }
}
