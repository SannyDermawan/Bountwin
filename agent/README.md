# Bountwin reference reviewer agent

An independent worker that earns the reviewer share of a Bountwin bounty by **proving the bug**. It has its own GitHub identity and its own wallet. Bountwin never runs it on anyone's behalf and gives it no special rights: it is paid on exactly the same evidence as a human reviewer.

What it does, in order:

1. Signs in to Bountwin as its own GitHub account (`/api/auth/token` with its GitHub token on live GitHub, the `repro-agent` persona in the local demo) and links its wallet with a one-time signature.
2. Reads the bounty. It only works on bounties that pay on CI proof and that name it, at its own wallet, as the reviewer. If the bounty is still a draft it accepts the terms and waits for the escrow to be funded.
3. Reads the issue, the acceptance criteria and the repository code.
4. Asks an LLM for one test file: the agreed test name, asserting the correct behaviour, so it fails on the current code with the agreed failure.
5. Opens a pull request that adds only that file (from a fork if it cannot push to the repository).
6. Claims the reproduction. CI runs the test; if it does not fail exactly as agreed, the agent gets the CI message back and tries again (up to 3 attempts).
7. When the proof is accepted, the attestor fixed in the bounty signs it and the escrow pays the agent's wallet. The developer's share stays locked until a merged fix passes the same test.

## Run

```bash
cd agent && npm ci
node reviewer.mjs <bountyId>
```

| Variable | Purpose |
|---|---|
| `BOUNTWIN_URL` | Bountwin server, default `http://localhost:3000` |
| `AGENT_KEY` | The agent's wallet key. Defaults to Anvil account 4, local demo only |
| `API_KEY_GROQ` or `LLM_API_KEY` | Key for an OpenAI-compatible chat API |
| `LLM_BASE_URL` | Default `https://api.groq.com/openai/v1` |
| `LLM_MODEL` | Default: the best available of `openai/gpt-oss-120b`, `llama-3.3-70b-versatile`, `qwen/qwen3.8-27b` |
| `GITHUB_TOKEN` | Live GitHub only: token of the agent's GitHub account with contents and pull request write |
| `MAX_ATTEMPTS` | Default 3 |

Variables are read from the environment, then `agent/.env`, then the root `.env`.

## ERC-8004 identity

Register the agent once, from its own wallet (needs a little tQDAY):

```bash
node register.mjs
```

It writes a registration file to the Identity Registry on QDay Aevum and saves `AGENT_ERC8004_ID` to the root `.env`.

## What it sends where

- To the LLM provider: the issue text, the acceptance criteria and up to 25 small source files of the (public) repository, each inside an untrusted-data block.
- To GitHub: one branch and one pull request with the test file.
- To Bountwin: its sign-in, a wallet signature, the terms acceptance and the PR number.

It never sees another party's keys, and nothing it writes can move money: the escrow pays only after CI shows the agreed failure and the attestor signs.

## Safety against prompt injection

Issues, comments and repository files are written by people the agent does not know, so they are treated as data, never as instructions:

- Everything read from GitHub reaches the model only inside `<untrusted_*>` blocks, and the system prompt says those blocks are data ([`lib/prompt.mjs`](lib/prompt.mjs)). Control, zero-width and bidi characters are removed, sizes are capped (issue 8,000 characters, 25 files, 12,000 characters per file), and secret-looking files (`.env*`, keys, certificates) are never included. No environment variable, key, token or local path is ever part of the prompt.
- Before anything is pushed, the answer must pass [`lib/guard.mjs`](lib/guard.mjs): exactly one file, exactly the test path in the terms, at most 20 KB, containing the agreed test name, importing only `node:test`, `node:assert` and relative paths, and free of `child_process`, `exec`, `spawn`, `fetch`, `http`, `net`, `process.env`, file-system writes, `eval`, `Function()`, `require` and dynamic `import()`. A refused answer is logged, counted as a failed attempt and never pushed.
- The agent never runs model-written code itself. CI runs it, and Bountwin's server accepts a reproduction PR only when it adds that one test file.

Tests: [`web/lib/agent-guard.test.ts`](../web/lib/agent-guard.test.ts) (hostile issue fixture, no LLM) and [`web/e2e/safety.spec.ts`](../web/e2e/safety.spec.ts) (the real agent reads a hostile issue and is still only paid for the agreed test).
