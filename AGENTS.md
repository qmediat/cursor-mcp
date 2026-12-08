# AGENTS.md

## Work on the code

| Task | Command |
|---|---|
| Install | `npm install` |
| Build | `npm run build` |
| Check before a commit | `npm run lint && npm run typecheck && npm run test:golden`, and the test files of the P0/P1 the change fixes (`node --test <file>` after `npm run build`) |
| The test files a change reaches (what CI runs on a pull request) | `node scripts/reached-tests.mjs origin/main` |
| Approve a changed golden output | `GOLDEN_APPROVE=1 npm run test:golden`, then read the diff of `test/golden/expected.txt` |
| The whole suite (CI runs it weekly and by hand) | `npm test` |
| Format | `npm run format` |
| README "Supports", `server.json` and `package-lock.json` against the package version | `npm run check:supports` |
| Every address-shaped text in a tracked file in an allowed domain or its subdomain, else in `REPOSITORY_ADDRESSES` | `npm run check:addresses` |
| Run the local build | `node dist/index.js` |

Developing needs Node.js 22.18+ or 24.11+ (the lint toolchain); running needs 22+.

## Where things are

| Path | What |
|---|---|
| `src/` | The server and its five tools (`src/tools/`) |
| `test/golden.test.mjs` | The golden scenario: every tool through `node dist/index.js` on recorded CLI output (`test/golden/cli/`), the whole transcript compared with `test/golden/expected.txt` |
| `test/` | Beside the golden, only verdicts (what reaches the CLI's argv, `--force`, the release checks) and reproductions of fixed P0/P1; `test/support/fake-agent.mjs` is the fake `cursor-agent` |
| `scripts/reached-tests.mjs` | The map from changed paths to the test files they reach |
| `scripts/check-supports.mjs` | The version check: README "Supports", `server.json`, `package-lock.json` |
| `scripts/check-addresses.mjs` | The address check: the allowed domains and the per-file allowlist `REPOSITORY_ADDRESSES` |
| `docs/SYSTEMIC.md` | Conventions every change keeps, the exemplars |
| `CONTRIBUTING.md` | Setup, architecture, code style, pull requests |

## Rules

| When | Rule |
|---|---|
| The child process | Started without a shell (`spawn` with an argument array; the prompt after `--`) |
| Auto-approve | Only from the operator's environment (`CURSOR_ALLOW_YOLO=true`), never a tool parameter |
| Cancel or timeout | Ends the child and its process group (SIGTERM, then SIGKILL after `CURSOR_KILL_GRACE_MS`) |
| A test | Only the golden, a recorded case of a fixed P0/P1 (a recording in `test/golden/cli/` the golden replays, or a case beside the verdict it breaks) or a verdict; a pull request adds no net test lines; a changed `test/golden/expected.txt` or verdict test is named in the PR body with its reason (`docs/SYSTEMIC.md` §2) |
| A user-visible change | One `CHANGELOG.md` entry under `[Unreleased]` |
| Addresses | The addresses this repository publishes for the project are in `qmediat.io` (`contact@`, `security@`, `dev@`); the qmediat team's commits are authored as `dev@qmediat.io`, a contributor's with their own address; no personal or account address in any file; a file that must show other address-shaped text (a git remote with a user, an image name with a scale suffix) adds an exact (file, address) entry to `REPOSITORY_ADDRESSES` in `scripts/check-addresses.mjs` (`npm run check:addresses` enforces it) |
| A release | README "Supports", `server.json` and `package-lock.json` name the new version; the release check fails when one differs |
