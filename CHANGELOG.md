# Changelog

## [Unreleased]

## [1.2.4] - 2026-12-24

### Fixed

- `cursor_health` reads the login from the CLI's own verdict (`cursor-agent status --format json`): a login the server
  confirmed is `[OK]` with the account's address; a stored login the server did not confirm ("Logged in (unable to
  fetch user details)") is `[WARN]` — a run may still stop at "Authentication required" —, where it was `[OK]`;
  partially authenticated or logged out is `[FAIL]`, and with `CURSOR_API_KEY` set (which runs use and `status` does
  not check) a `[WARN]`; JSON of another shape is a `[WARN]` showing it. A CLI that refuses `--format` gets plain
  `status`, read without its terminal codes: only "Logged in as …" is `[OK]`, "not logged in" is `[FAIL]`. A failed
  version check names its cause. Before, the Auth line was the first line of the text output — on the current CLI only cursor codes — and
  `[OK]` unless the text said "not logged in". `cursor_models` and `cursor_health` strip terminal codes through one
  helper.
- `cursor_agent` and `cursor_reply` read the tool calls of cursor-agent 2026.12.10: its `tool_call` events carry the
  call's metadata (`toolCallId`, `startedAtMs`, `completedAtMs`, `hookAdditionalContexts`) beside the tool, and every
  such event failed the event's shape — a run's report had no `Tool calls` and no `Files changed`, and no progress line
  named a tool, whatever the agent edited. The tool is the `…ToolCall` key (else the first object); the report and the
  progress show each call and each file a write changed. A `system` event other than `init` is no longer read as one.
- What a run without `CURSOR_ALLOW_YOLO` does is stated as the CLI does it: without `--force` cursor-agent in print
  mode **applies file edits** and refuses shell commands (measured on 2026.04.17 and 2026.12.10); a run that must not
  change files uses mode `ask` or `plan`. The `cursor_agent` description, `cursor_health`'s auto-approve line,
  SECURITY.md and the docs said it only proposed edits and applied none. A refused call is marked `(rejected)` in the
  progress and counted in the report (`Rejected: N`, `tool_calls_rejected`); "Files proposed, not applied" is "Files
  not reported as applied" (refused, failed, or a result the server does not read).

### Changed

- Development only: `npm run check:supports` compares `server.json` (`version` and every `packages[].version`) and the
  root of `package-lock.json` (`version`, and `packages[""].version` where the lockfile has that map) with
  `package.json` too, beside the README heading, and prints every mismatch; both files are required. The release
  workflow runs it instead of its own `server.json` step, which stays only for a tag older than the script.
  `npm run check:addresses` (`scripts/check-addresses.mjs`, run by `npm run lint` and by the release workflow) fails
  on an email address outside `qmediat.io` in a tracked text file — a repository's fixture addresses are allowed only
  in their own file — and exits 2 when a tracked file cannot be read. Every address-shaped text — a last label of two
  or more letters — outside the allowed domains and their subdomains is reported, nothing is exempt by its shape, and
  an exact per-file allowlist in the script holds what a file must show. Nothing in the published package changes.

### Dependencies

- Runtime: `@modelcontextprotocol/sdk` 1.32.3 (was 1.32.1). The repository's lockfile takes `hono` 4.13.28
  ([GHSA-fchq-xxfc-3c5m](https://github.com/advisories/GHSA-fchq-xxfc-3c5m), low: the AWS Lambda adapters, which this
  server does not use); an install resolves `hono` through the SDK's own range.
- Development: `@babel/core` and `@babel/eslint-parser` 8.1.8, `eslint` 10.17.0 (with `minimatch` 11.0.18), `jscpd`
  5.4.4, `prettier` 3.10.3, `typescript` 7.1.2, `@types/node` 22.20.8; CI's `actions/setup-node` 7.2.0. `npm audit` on
  the repository reports none.

## [1.2.3] - 2026-11-15

### Changed

- Documentation: the README is one screen for a person (install, try it, the tools, what it supports, where to read
  on); the reference moved to `docs/CONFIGURATION.md`, `docs/TOOLS.md`, `docs/SUPERVISED-CODING.md` and
  `docs/TRADEMARKS.md` (security stays in `SECURITY.md`, development in `CONTRIBUTING.md`); `AGENTS.md` gives AI
  agents the commands, the map and the rules (`CLAUDE.md` points to it).
- Development only: the README's `## Supports · version X.Y.Z` names the package version; `npm run check:supports`
  (`scripts/check-supports.mjs`, run by `npm run lint` and by the release workflow before publishing) fails when they
  differ or the heading is missing.

### Development

- The repository's lockfile: `npm audit fix` — `qs` 6.17.1 (was 6.16.0,
  [GHSA-6pq8-jhm2-2vcw](https://github.com/advisories/GHSA-6pq8-jhm2-2vcw)) and five moderate advisories; `npm audit`
  on the repository reports none. `package-lock.json` is not part of the published package and the dependency ranges
  in `package.json` are unchanged, so an install resolves its own tree as before.

## [1.2.2] - 2026-10-20

### Changed

- Development only: `npm run lint` checks the structure of the code with a shared preset (ESLint with Babel's
  TypeScript parser — TypeScript 7 has no JavaScript API for typescript-eslint —, jscpd for repeated blocks, a ratchet
  that keeps the recorded baselines from growing); CI runs it. Nothing in the published package changes.
- Development only: the cancellation tests set the fake's flags, spawn the test server and check the helper's
  deadline kill through one helper each, so the formatter adopted next adds no repeated block; the 48 duplicate lines
  recorded for `test/cancel.test.mjs` are gone.
- Development only: Prettier formats the code (`npm run format`; `npm run lint` checks it, in CI too), printWidth 120 —
  the style the code already had; the code was reformatted once, in the same pull request, which
  `.git-blame-ignore-revs` names for `git blame`.
- Internal: every tool handler's failure becomes the tool's error result through one helper (`guarded`, src/server.ts)
  instead of five copies of the same try/catch. Behaviour unchanged.
- Development only: tests pin that the server's shutdown sends SIGTERM before SIGKILL (an agent that exits on SIGTERM
  sees it) and that an exit the server cannot delay SIGKILLs every group (no SIGTERM, no agent left); until now the
  deadline SIGKILL alone made every shutdown test pass, and the exit path had no test.
- Runtime dependencies: `@modelcontextprotocol/sdk` 1.32.1 (was 1.32.0) and `zod` 4.6.7 (was 4.6.5).
- Development only: `@babel/core` and `@babel/eslint-parser` 8.0.7, `jscpd` 5.4.1, `prettier` 3.9.10 (the code's
  formatting is unchanged), and `actions/setup-node` 7.1.0 in the workflows.

## [1.2.1] - 2026-10-06

### Added

- `.github/workflows/mcp-registry.yml` keeps the official MCP Registry in step with the releases: every run (at a
  release, at the end of the Release workflow, daily, by hand) publishes each of the last 10 releases that npm
  serves and the registry lacks, oldest first — the `server.json` of its tag with the default branch's description
  (GitHub Actions OIDC, no secret; `mcp-publisher` pinned by version and sha256). The registry listed an old version
  of this server; the next run lists the missing ones.

### Fixed

- `server.json` `description` within the registry's 100-character limit (the registry refused the longer one).

### Security

- `@modelcontextprotocol/sdk` 1.32.0 (was 1.30.1), past GHSA-6qxp-vccf-f47h (fixed in 1.31.0: the SDK's OAuth client
  could send credentials to an authorization server the MCP server chose). This server runs over stdio and imports only
  the SDK's server side, so it never used that client; the bump clears `npm audit`.

## [1.2.0] - 2026-10-01

From the 2026-10-01 comparison with Cursor's own CLI, SDK and Cloud Agents API (`docs/COMPETITION-2026-10-01.md`).

### Changed

- **The truth about headless edits.** Cursor's headless docs: without `--force`, changes are only proposed, not
  applied. The README, the tool description and SECURITY.md say so; the `agent` mode row no longer promises "file edit"
  by default. `CURSOR_SANDBOX=enabled|disabled` (operator environment) passes `--sandbox <mode>` so an auto-approved
  agent can be confined; any other value ends the server at startup, by name.
- **Streaming.** Both agent tools run `--output-format stream-json`. Every event is parsed as it arrives
  (`src/stream.ts`): the terminal `result` is the run's result as before; a client that sent a progress token gets one
  `notifications/progress` per event (the model at start, each completed tool call with its target, each assistant
  message). A non-JSON line is kept as noise, never dropped silently.
- **A structured result.** `cursor_agent` and `cursor_reply` publish an `outputSchema` and return
  `structuredContent`: `result`, `status`, `is_error`, `session_id`, `request_id`, `model` (what cursor-agent reported at
  start), `duration_ms`, `tool_calls`, `files_changed` (file-tool write/edit/delete calls that reported success, each
  once — a shell command's writes are not inspected), `files_proposed` (such calls without success: proposed without
  `--force`, refused, failed), `noise_lines` (stdout lines that were not events) and `stderr`; the text keeps the answer
  first, then a metadata line, the files changed and the files proposed (`src/run-report.ts`, shared by both tools).
  Without a `result` event the last assistant message is the answer, the status is `no-result-event` and the run is
  an error — the raw transcript is never the answer. A result with `null` fields, a multi-byte character split across
  chunks, an observer that throws or a client that stopped listening never fail the run or the server.
- The `cloud` parameter is gone: it passed `-c`, which Cursor's parameter reference does not list and whose interactive
  meaning (the composer picker) cannot run headless. A caller still sending it is not an error; the flag is simply not
  passed. Cloud agents are a separate API (see the comparison).

### Tests

- `test/stream.test.mjs`: a fake cursor-agent emits the documented stream-json events; the report, the files changed,
  the progress notifications and the parser's handling of a non-JSON line and of a result without a trailing newline.

## [1.1.0] - 2026-10-01

An audit of the npm page (2026-10-01, every claim checked against the code and against Cursor's documentation) found the
server unusable with current Cursor models and several promises the code did not keep. Fixed:

### Fixed

- `model` is any id cursor-agent accepts (passed through to `--model`), no longer a closed list of ids from April 2026 that
  rejected every current model (Composer 2.5, Claude Opus 5.5, Grok 4.7 …) before the CLI saw it. `auto` still lets Cursor
  choose. A client's cancellation now reaches the child process: the SDK's request signal cancels the call, so a
  disconnected or cancelled request kills cursor-agent instead of leaving it running on a semaphore slot. cursor-agent
  runs in its own process group (POSIX) and the cancellation signals the group, so a helper it spawned stops too and
  cannot keep editing after the request was reported aborted; a signal already aborted when the call starts is honoured
  the same way. After SIGTERM a child still alive 5 s later is sent SIGKILL (the behaviour SECURITY.md described). `cursor_reply` applies the same
  `CURSOR_ALLOW_YOLO=true` → `--force` gate as `cursor_agent`, so an auto-approved session keeps applying its edits on
  follow-ups (before, a reply only proposed them). `CURSOR_MAX_CONCURRENCY` must be a positive integer; anything else is the
  default 3 (a negative value made every call queue forever). The prompt follows a `--` separator and `session_id` is
  validated to one word: before, a `session_id` of `-f` was read by cursor-agent as `--force` (`--resume` takes an
  optional value) and bypassed the `CURSOR_ALLOW_YOLO` gate, and a prompt starting with `-` was an unknown option.
  A cancelled request settles only once the child itself has exited (not once its pipes close: a helper still holding
  them cannot keep the request alive), so its concurrency slot is never reused while the old process still runs
  (`CURSOR_KILL_GRACE_MS`, default 5000); the SIGKILL deadline holds whatever the leader did, so a helper that ignores
  SIGTERM dies with it. A leader that exits while a helper holds the pipes no longer hangs the call: after the same grace
  the group is signalled and the call settles with what was read. The server's own SIGINT/SIGTERM/SIGHUP sends SIGTERM to
  every running group, SIGKILL after the grace, then ends; an exit it cannot delay sends SIGKILL — no agent outlives the
  server (cursor-agent runs detached, so the terminal's signals do not reach it on their own). A group counts as live
  while any member answers a probe — checked when its pipes close and before every shutdown signal, never inferred
  from the leader's exit or from the pipes alone (a helper may redirect its stdio) — and the SIGKILL deadline of a
  cancellation is withdrawn only when a probe finds no member left (nothing to kill, and a reused group id is never
  signalled; the group is probed again at the deadline). A group a finished call left behind is forgotten as soon as a
  probe finds it empty (at every spawn and every shutdown signal); the shutdown ends as soon as nothing is live, never a
  full grace for nobody. On Windows there is no process group: only cursor-agent itself is signalled. A second signal
  during the shutdown grace ends the server at once, SIGKILL first. The concurrency slot counts cursor-agent processes:
  it is released when the leader exits, and a helper the leader left behind has until the deadline. The handlers are installed by the `cursor-mcp` entry point,
  not by importing the executor. A child killed by something other than the request (an operator, the OOM
  killer) is an error, not an empty success. `cursor_models` and `cursor_health` are cancellable too, and a request
  cancelled while it waits for a concurrency slot leaves the queue at once instead of running later for nobody.
  `workspace` is validated like `session_id`: a value that reads as an option is refused. `CURSOR_KILL_GRACE_MS` above
  2147483647 (a timer cannot wait longer; Node fired it after 1 ms) and `CURSOR_MAX_CONCURRENCY` above 64 are the
  defaults, both read once at start-up. When the CLI's `models` command fails, the fallback list says why. `cursor_models` strips the CLI's ANSI codes and its
  "Loading models…" progress line and treats
  "No models available for this account" as an empty list; the fallback text names no prices (they are on
  cursor.com/docs/models-and-pricing) and says how to list ids.

### Changed

- README, SECURITY.md, the tool descriptions, `package.json` and `server.json` say what the code does: model families
  instead of retired ids and prices, `agent login` (with `cursor-agent` as the alias the server resolves), the `cursor-mcp`
  command and a `claude mcp add` one-liner, every call runs with `--trust` on the given workspace, the `cloud` flag is
  experimental, "plan" is read-only planning, no "Business" plan, one response-time statement, absolute links.
- Tests: `test/args.test.mjs` pins the argv of both tools (the `--` separator, the session-id contract), the open model
  contract, the concurrency parser and the models cleaner on the CLI's real bytes; `test/cancel.test.mjs` runs a fake
  `cursor-agent` that ignores SIGTERM and proves the cancellation reaches it, SIGKILL follows, and the slot is held
  until then, that a signal aborted before the call still ends the child, and that a helper holding the pipes neither
  survives the cancellation nor keeps the request alive, that a leader exiting under a pipe-holding helper still settles
  and the helper is killed, that a SIGTERM-ignoring helper is SIGKILLed at the deadline, and that the server's SIGTERM ends
  every running group; the smoke test asserts the model schema has no enum. Published JavaScript changes in this release.
- `package.json` names the repository as `git+https://…` — the form npm publishes, so a publish prints no auto-correction.

## [1.0.3] - 2026-09-29

### Changed

- Runtime dependencies: `@modelcontextprotocol/sdk` 1.30.1 (was 1.30.0) and `zod` 4.6.5 (was 4.3.6).
- Releases are staged on npm instead of published directly: the release workflow runs `npm stage publish`
  (Trusted Publishing, provenance), and a version becomes public only when a maintainer approves it on
  npmjs.com with two-factor authentication; the workflow pins npm 11.20.0 for it (staged publishing needs 11.15.0+).
- The README opens with the Quantum Media Technologies wordmark and closes with a "Made by" line, both linking to www.qmediat.io/open-source; `package.json` `homepage` points there (`author` already carried the company line).
- Development: the project builds with TypeScript 7 (the native compiler). The published JavaScript is byte-identical
  to 1.0.2; the type declarations describe the same types (only the order of union members and properties and the
  quote style differ) and the source maps are regenerated. The TypeScript 7 npm package ships only `tsc` — no
  `tsserver` and no JavaScript API — so an editor set to use the workspace TypeScript version cannot load it from
  `node_modules`; use the editor's bundled one.
- The release workflow asks npm once whether the version is already public and stops on any answer other than yes
  or no (a registry error used to read as "not public"); a new GitHub Release is a draft until the version is public,
  and a published one is never withdrawn on npm's answer (the run warns); the npm it runs is pinned by version and by
  the sha512 of its tarball; a failed stage is named in the run summary.

## [1.0.2] - 2026-09-23

### Security

- Lockfile refresh closes all 39 open Dependabot advisories (9 high; all transitive dependencies of the MCP SDK):
  `hono` 4.13.8, `fast-uri` 3.1.8, `qs` 6.16.0, `body-parser` 2.3.0, `ip-address` 10.7.2 → `npm audit` reports
  0 vulnerabilities. `@modelcontextprotocol/sdk` is pinned to 1.30.0, the version this release was tested with;
  `zod` stays at 4.3.6. The advisories sit under the SDK's caret ranges, so a project that already has this package
  in its lockfile keeps its old tree until it runs `npm update` (or `npm audit fix`); a fresh install gets the
  refreshed tree.
- First CI (`.github/workflows/ci.yml`): typecheck, build, smoke test and `npm audit --omit=dev --audit-level=high`
  on Node 22 and 24 with a read-only token.
- First release workflow (`.github/workflows/release.yml`): a `v<version>` tag equal to `package.json` and
  `server.json` → the same gates → `npm publish --provenance` → GitHub Release from this file's section.
- Dependabot configuration (weekly grouped npm updates, GitHub Actions updates); Dependabot security updates and
  GitHub private vulnerability reporting are enabled on the repository; `SECURITY.md` points to the private
  reporting form first and documents the supply chain.

### Fixed

- The server advertised `version: 1.0.0` in `serverInfo` regardless of the package version; it now reads the
  version from `package.json`, and the smoke test asserts the two agree.
- `server.json` (MCP registry manifest) still said 1.0.0; both fields follow the package version.

### Added

- `npm test` (builds first): a stdio smoke test on Node's built-in runner — the built server completes the MCP
  handshake, advertises the package version, lists its five tools, and never exposes the auto-approve flag as a tool
  parameter. Every request has a 10 s deadline and is rejected if the server exits. No new dependency.

## [1.0.1] - 2026-04-13

### Fixed

- **cursor_sessions**: replaced broken `cursor-agent ls` CLI call (Ink TUI crash in non-interactive mode) with in-memory session store
- Session store tracks sessions created via `cursor_agent` and `cursor_reply`, scoped to MCP server instance lifetime

### Added

- LRU eviction: session store capped at 200 entries to prevent unbounded memory growth
- Unicode-safe prompt truncation: surrogate pair / emoji protection in session previews
- Whitespace normalization: multiline prompts collapsed to single line in session list
- Reply session fallback: `cursor_reply` falls back to `args.session_id` when CLI omits it from response
- Improved `formatAge`: uses `Math.floor` (not `Math.round`), supports day display (>24h), guards against future dates

### Review process

- 5-way code review: Claude Opus 4.6 (self) + GPT-5.3-Codex + Gemini 3.1 Pro + Grok 4.20 + GitHub Copilot
- 11 findings analyzed with 6-step deep analysis methodology
- 5 confirmed true positives fixed, 5 false positives documented, 1 false positive (zod/v4 import)

## [1.0.0] - 2026-04-13

### Added

- Initial release
- 5 MCP tools: `cursor_agent`, `cursor_reply`, `cursor_models`, `cursor_sessions`, `cursor_health`
- Multi-model support: Composer 2, Claude, GPT, Gemini, Grok, Kimi K2.5
- Agent modes: agent (full), plan (design), ask (read-only)
- Cloud agent support (`-c` flag)
- Session management (resume conversations)
- Health check (installation, auth, config verification)
- Concurrency limiter (semaphore, default max 3, configurable via `CURSOR_MAX_CONCURRENCY`)
- AbortSignal support (MCP client disconnect + hard timeout)
- Auto-approve mode gated by `CURSOR_ALLOW_YOLO` env var (never LLM-controllable)
- Zero-dependency security (spawn, not exec; no shell interpolation)
