import "server-only";
import { DatabaseSync } from "node:sqlite";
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

function open() {
  const dir = process.env.DATA_DIR ?? path.join(process.cwd(), ".data");
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, "bountwin.db"));
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  const current = (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
  for (let i = current; i < MIGRATIONS.length; i++) {
    db.exec("BEGIN");
    try {
      db.exec(MIGRATIONS[i]);
      db.exec(`PRAGMA user_version = ${i + 1}`);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  return db;
}

const g = globalThis as unknown as { __bwdb?: DatabaseSync };
export const db: DatabaseSync = g.__bwdb ?? (g.__bwdb = open());

export const now = () => Math.floor(Date.now() / 1000);

type Row = Record<string, unknown>;
// node:sqlite rows have a null prototype; React and JSON helpers expect plain objects.
const plain = (r: unknown) => (r ? { ...(r as object) } : undefined);
export const one = <T = Row>(sql: string, ...args: (string | number | bigint | null)[]) =>
  plain(db.prepare(sql).get(...args)) as T | undefined;
export const all = <T = Row>(sql: string, ...args: (string | number | bigint | null)[]) =>
  db.prepare(sql).all(...args).map(plain) as T[];
export const run = (sql: string, ...args: (string | number | bigint | null)[]) => db.prepare(sql).run(...args);

export function tx<T>(fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const r = fn();
    db.exec("COMMIT");
    return r;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export function logActivity(bountyId: string, message: string, actor: string | null = null, ref: string | null = null) {
  run("INSERT INTO activity (bounty_id, at, actor, message, ref) VALUES (?,?,?,?,?)", bountyId, now(), actor, message, ref);
}
