import "server-only";
import { createHash } from "node:crypto";
import { one, run } from "./db";

// The fixture GitHub's ledger-kit is a real (tiny) codebase, so CI in the local demo actually runs tests.
// Issue: invoice totals drift with zero-decimal currencies because each line is rounded before summing.

const INVOICE_BUGGY = `// Minor units per currency. JPY and KRW have no minor unit.
export const MINOR_UNITS = { USD: 2, EUR: 2, JPY: 0, KRW: 0 };

export function round(value, digits) {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

/** Total of an invoice in its currency, as shown on the invoice and in the CSV export. */
export function invoiceTotal(lines, currency) {
  const digits = MINOR_UNITS[currency] ?? 2;
  // Each line is rounded before summing, so zero-decimal currencies can drift by a unit.
  return lines.reduce((sum, line) => sum + round(line.qty * line.unitPrice, digits), 0);
}
`;

export const INVOICE_FIXED = `// Minor units per currency. JPY and KRW have no minor unit.
export const MINOR_UNITS = { USD: 2, EUR: 2, JPY: 0, KRW: 0 };

export function round(value, digits) {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

/** Total of an invoice in its currency, as shown on the invoice and in the CSV export. */
export function invoiceTotal(lines, currency) {
  const digits = MINOR_UNITS[currency] ?? 2;
  // Sum the exact amounts, then round once in the invoice currency.
  return round(lines.reduce((sum, line) => sum + line.qty * line.unitPrice, 0), digits);
}
`;

const BASE_FILES: Record<string, string> = {
  "package.json": JSON.stringify({ name: "ledger-kit", private: true, type: "module", scripts: { test: "node --test" } }, null, 2) + "\n",
  "README.md": "# ledger-kit\n\nInvoice and ledger helpers. Run `npm test`.\n",
  "src/invoice.js": INVOICE_BUGGY,
  "tests/invoice.test.js": `import { test } from "node:test";
import assert from "node:assert/strict";
import { invoiceTotal } from "../src/invoice.js";

test("USD totals keep cents", () => {
  assert.strictEqual(invoiceTotal([{ qty: 2, unitPrice: 9.99 }, { qty: 1, unitPrice: 0.02 }], "USD"), 20);
});
`,
};

type Store = { main: string; seq: number; commits: Record<string, Record<string, string>> };

const shaOf = (n: number) => createHash("sha1").update(`ledger-kit:${n}`).digest("hex");

async function load(): Promise<Store> {
  const row = await one<{ value: string }>("SELECT value FROM kv WHERE key = 'fixture_repo'");
  if (row) return JSON.parse(row.value);
  const main = shaOf(1);
  const s: Store = { main, seq: 1, commits: { [main]: BASE_FILES } };
  await save(s);
  return s;
}
async function save(s: Store) {
  await run("INSERT INTO kv (key, value) VALUES ('fixture_repo', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(s));
}

export const mainSha = async () => (await load()).main;
export const filesAt = async (sha: string): Promise<Record<string, string> | null> => (await load()).commits[sha] ?? null;

/** New commit = parent's files plus `changes`. Returns its sha. */
export async function commit(parent: string, changes: Record<string, string>): Promise<string> {
  const s = await load();
  const base = s.commits[parent];
  if (!base) throw new Error(`Unknown fixture commit ${parent}`);
  const sha = shaOf(++s.seq);
  s.commits[sha] = { ...base, ...changes };
  await save(s);
  return sha;
}

/** Merge a PR head into main: the merge commit carries the head's files and becomes main. */
export async function mergeInto(head: string): Promise<string> {
  const s = await load();
  const files = s.commits[head];
  if (!files) throw new Error(`Unknown fixture commit ${head}`);
  const sha = shaOf(++s.seq);
  s.commits[sha] = { ...files };
  s.main = sha;
  await save(s);
  return sha;
}

/** Paths whose content differs between two commits (what a PR "changed"). */
export async function changedFiles(base: string, head: string): Promise<string[]> {
  const a = (await filesAt(base)) ?? {};
  const b = (await filesAt(head)) ?? {};
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((p) => a[p] !== b[p]).sort();
}

/** Reset main to the original buggy codebase (a regression). Used when the demo opens a new issue. */
export async function regressMain(): Promise<string> {
  const s = await load();
  const sha = shaOf(++s.seq);
  s.commits[sha] = { ...BASE_FILES }; // back to the original code: no fix, no tests from earlier demos
  s.main = sha;
  await save(s);
  return sha;
}
