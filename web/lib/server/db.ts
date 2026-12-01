import "server-only";
import { createClient, type Client, type InValue, type ResultSet, type Transaction } from "@libsql/client";
import { AsyncLocalStorage } from "node:async_hooks";
import { mkdirSync } from "node:fs";
import path from "node:path";

// Ordered, append-only migrations. PRAGMA user_version records how many ran.
const MIGRATIONS: string[] = [
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    github_id INTEGER NOT NULL UNIQUE,
    login TEXT NOT NULL,
    avatar_url TEXT,
    access_token TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE wallet_nonces (
    nonce TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    address TEXT NOT NULL,
    chain_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER
  );
  CREATE TABLE wallet_bindings (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    address TEXT NOT NULL,
    chain_id INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    UNIQUE (user_id, chain_id),
    UNIQUE (address, chain_id)
  );
  CREATE TABLE bounties (
    id TEXT PRIMARY KEY,
    funding_id TEXT NOT NULL UNIQUE,
    chain_id INTEGER NOT NULL,
    repo_id INTEGER NOT NULL,
    repo_full_name TEXT NOT NULL,
    issue_no INTEGER NOT NULL,
    issue_title TEXT NOT NULL,
    title TEXT NOT NULL,
    acceptance_criteria TEXT NOT NULL,
    base_branch TEXT NOT NULL,
    maintainer_github_id INTEGER NOT NULL,
    maintainer_login TEXT NOT NULL,
    developer_github_id INTEGER NOT NULL,
    developer_login TEXT NOT NULL,
    developer_address TEXT NOT NULL,
    reviewer_github_id INTEGER NOT NULL,
    reviewer_login TEXT NOT NULL,
    reviewer_address TEXT NOT NULL,
    total_units TEXT NOT NULL,
    reviewer_bps INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    terms_hash TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('draft','cancelled','funded')),
    funder_address TEXT,
    last_github_sync_at INTEGER,
    last_github_error TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    CHECK (developer_github_id <> reviewer_github_id),
    CHECK (maintainer_github_id <> developer_github_id),
    CHECK (maintainer_github_id <> reviewer_github_id)
  );
  CREATE UNIQUE INDEX bounties_open_issue ON bounties(chain_id, repo_id, issue_no) WHERE status <> 'cancelled';
  CREATE TABLE acceptances (
    bounty_id TEXT NOT NULL REFERENCES bounties(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('developer','reviewer')),
    version INTEGER NOT NULL,
    github_id INTEGER NOT NULL,
    address TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (bounty_id, role, version)
  );
  CREATE TABLE pull_requests (
    bounty_id TEXT PRIMARY KEY REFERENCES bounties(id) ON DELETE CASCADE,
    repo_id INTEGER NOT NULL,
    number INTEGER NOT NULL,
    author_id INTEGER NOT NULL,
    head_sha TEXT NOT NULL,
    base_ref TEXT NOT NULL,
    state TEXT NOT NULL,
    merged_at TEXT,
    merge_commit_sha TEXT,
    html_url TEXT NOT NULL,
    title TEXT NOT NULL,
    synced_at INTEGER NOT NULL,
    UNIQUE (repo_id, number)
  );
  CREATE TABLE reviews (
    id INTEGER PRIMARY KEY,
    bounty_id TEXT NOT NULL REFERENCES bounties(id) ON DELETE CASCADE,
    github_review_id INTEGER NOT NULL UNIQUE,
    reviewer_id INTEGER NOT NULL,
    commit_sha TEXT NOT NULL,
    outcome TEXT NOT NULL CHECK (outcome IN ('APPROVED','CHANGES_REQUESTED')),
    github_state TEXT NOT NULL,
    summary TEXT NOT NULL,
    test_steps TEXT NOT NULL,
    actual_result TEXT NOT NULL,
    expected_result TEXT NOT NULL,
    evidence_hash TEXT NOT NULL,
    html_url TEXT NOT NULL,
    submitted_at TEXT NOT NULL,
    attached_at INTEGER NOT NULL
  );
  CREATE TABLE txs (
    chain_id INTEGER NOT NULL,
    hash TEXT NOT NULL,
    bounty_id TEXT NOT NULL REFERENCES bounties(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('approve','fund','releaseReview','releaseDeveloper','refund')),
    status TEXT NOT NULL CHECK (status IN ('pending','confirmed','failed')),
    error TEXT,
    from_address TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (chain_id, hash)
  );
  CREATE TABLE chain_events (
    chain_id INTEGER NOT NULL,
    tx_hash TEXT NOT NULL,
    log_index INTEGER NOT NULL,
    block_number INTEGER NOT NULL,
    block_hash TEXT NOT NULL,
    event TEXT NOT NULL,
    funding_id TEXT NOT NULL,
    data TEXT NOT NULL,
    PRIMARY KEY (chain_id, tx_hash, log_index)
  );
  CREATE INDEX chain_events_funding ON chain_events(funding_id);
  CREATE TABLE sync_checkpoints (
    chain_id INTEGER NOT NULL,
    contract TEXT NOT NULL,
    block_number INTEGER NOT NULL,
    block_hash TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (chain_id, contract)
  );
  CREATE TABLE activity (
    id INTEGER PRIMARY KEY,
    bounty_id TEXT NOT NULL REFERENCES bounties(id) ON DELETE CASCADE,
    at INTEGER NOT NULL,
    actor TEXT,
    message TEXT NOT NULL,
    ref TEXT
  );
  CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `,
  // v2: pay on CI proof. The test spec is part of the terms; proofs record what CI showed at which commit.
  `
  ALTER TABLE bounties ADD COLUMN payout_mode TEXT NOT NULL DEFAULT 'manual';
  ALTER TABLE bounties ADD COLUMN test_path TEXT;
  ALTER TABLE bounties ADD COLUMN test_name TEXT;
  ALTER TABLE bounties ADD COLUMN expected_failure TEXT;
  ALTER TABLE bounties ADD COLUMN attestor_address TEXT;
  CREATE TABLE proofs (
    id INTEGER PRIMARY KEY,
    bounty_id TEXT NOT NULL REFERENCES bounties(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('repro', 'fix')),
    pr_number INTEGER NOT NULL,
    commit_sha TEXT NOT NULL,
    author_id INTEGER,
    test_file_hash TEXT NOT NULL,
    status TEXT NOT NULL,
    message TEXT,
    report TEXT NOT NULL,
    run_url TEXT,
    evidence_hash TEXT NOT NULL,
    signature TEXT,
    deadline INTEGER,
    relay_tx TEXT,
    relay_error TEXT,
    created_at INTEGER NOT NULL,
    UNIQUE (bounty_id, kind)
  );
  `,
];

// Turso (libSQL over HTTP) when TURSO_DATABASE_URL is set, as on Vercel; a local SQLite file otherwise.
function connect(): Client {
  const url = process.env.TURSO_DATABASE_URL;
  if (url) return createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  // Local development only; the ignore hint keeps Turbopack from tracing the whole project into the server bundle.
  const dir = path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR ?? ".data");
  mkdirSync(dir, { recursive: true });
  const rel = path.relative(process.cwd(), path.join(dir, "bountwin.db"));
  const file = path.isAbsolute(rel) ? "/" + path.join(dir, "bountwin.db") : rel;
  return createClient({ url: "file:" + file.replaceAll("\\", "/") });
}

async function migrate(c: Client) {
  await c.execute("CREATE TABLE IF NOT EXISTS schema_version (v INTEGER NOT NULL)");
  let v = (await c.execute("SELECT v FROM schema_version")).rows[0]?.[0] as number | undefined;
  if (v === undefined) {
    // Local databases from before schema_version kept the count in PRAGMA user_version.
    v = Number((await c.execute("PRAGMA user_version").catch(() => null))?.rows[0]?.[0] ?? 0);
    await c.execute({ sql: "INSERT INTO schema_version (v) VALUES (?)", args: [v] });
  }
  for (let i = v; i < MIGRATIONS.length; i++) {
    const stmts = MIGRATIONS[i].split(";").map((x) => x.trim()).filter(Boolean);
    await c.batch([...stmts, { sql: "UPDATE schema_version SET v = ?", args: [i + 1] }], "write");
  }
  return c;
}

const g = globalThis as unknown as { __bwdb?: Promise<Client> };
const client = () => (g.__bwdb ??= migrate(connect()).catch((e) => { g.__bwdb = undefined; throw e; }));

export const now = () => Math.floor(Date.now() / 1000);

type Row = Record<string, unknown>;
type Arg = string | number | bigint | null;
const txStore = new AsyncLocalStorage<Transaction>();
async function exec(sql: string, args: Arg[]): Promise<ResultSet> {
  return (txStore.getStore() ?? (await client())).execute({ sql, args: args as InValue[] });
}
const rows = (rs: ResultSet) => rs.rows.map((r) => Object.fromEntries(rs.columns.map((c, i) => [c, r[i]])));

export const one = async <T = Row>(sql: string, ...args: Arg[]) => rows(await exec(sql, args))[0] as T | undefined;
export const all = async <T = Row>(sql: string, ...args: Arg[]) => rows(await exec(sql, args)) as T[];
export const run = async (sql: string, ...args: Arg[]) => {
  const rs = await exec(sql, args);
  return { changes: rs.rowsAffected, lastInsertRowid: rs.lastInsertRowid };
};

/** Run fn in one write transaction; one/all/run inside it use the transaction. */
export async function tx<T>(fn: () => Promise<T>): Promise<T> {
  if (txStore.getStore()) return fn();
  const t = await (await client()).transaction("write");
  try {
    const r = await txStore.run(t, fn);
    await t.commit();
    return r;
  } catch (e) {
    await t.rollback().catch(() => {});
    throw e;
  } finally {
    t.close();
  }
}

export function logActivity(bountyId: string, message: string, actor: string | null = null, ref: string | null = null) {
  return run("INSERT INTO activity (bounty_id, at, actor, message, ref) VALUES (?,?,?,?,?)", bountyId, now(), actor, message, ref);
}
