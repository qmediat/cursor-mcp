# SYSTEMIC conventions — `qmediat/cursor-mcp`

> The catalogue of this repository's cross-cutting rules: one §N per convention, the one definition each surface
> reads, and what enforces it. Present tense, current rules only; history lives in `CHANGELOG.md` and the PR bodies.

## §1 — Code structure: the preset, the baselines, the exemplars (2026-10-11)

**Rule 1 — the one definition.** `lint/structure.mjs` and `lint/baseline-ratchet.mjs` are copies of shared presets,
byte for byte (edited where the presets are kept, never here). `npm run lint` runs ESLint with `...structure()` —
complexity ≤ 10, nesting ≤ 3, ≤ 40 lines per function outside tests, a reason on every disable directive; in the
`node:test` suites no `assert.throws(fn)` / `assert.rejects(p)` without the expected error (a message alone is no
expectation) and no test without an assertion — over the TypeScript (parsed by Babel's TypeScript parser plugin:
TypeScript 7 ships no JavaScript API for typescript-eslint) and the test modules; jscpd counts repeats of ≥ 10 lines
over `src` and `test`; the ratchet holds the lines each file has in a repeat to `jscpd-baseline.json` (more is a new repeat, fewer asks for
`node lint/baseline-ratchet.mjs --write-duplicates .jscpd-report/jscpd-report.json`) and refuses any baseline that
grew against the base branch (CI checks out with `fetch-depth: 0`).

**Formatting.** Prettier (pinned in `package.json`; `.prettierrc.json`: printWidth 120, its defaults otherwise —
double quotes, semicolons, trailing commas: the style the code had) formats every `*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}`
file (the one glob: the `fmt` script); `npm run format` rewrites; `npm run lint` starts with `npm run format:check`,
so CI's lint step checks it. Excluded (`.prettierignore`): the vendored presets of Rule 1 and whatever ESLint ignores
(the same list); `.gitattributes` keeps every text file LF. Prose, JSON and YAML are not formatted by it.
`.git-blame-ignore-revs` names the one-time reformat (#33) for `git blame`.

**The exemplars** — read before writing, not the nearest file:

| layer | file |
|---|---|
| module | `src/cursor-argv.ts` |
| golden scenario | `test/golden.test.mjs` |
| verdict test | `test/args.test.mjs` |
| test helper | `test/support/fake-agent.mjs` (the fake `cursor-agent` every suite that runs one uses) |

**Rule 2 — the baselines at adoption.** `eslint-suppressions.json`: 9 violations in 5 files (5 over the complexity of
10, 4 functions over 40 lines); duplicates: 70 lines in 3 files (3 repeats, both sides counted). A baseline only shrinks: a function a PR changes
leaves it in that PR, the rest of a touched file in the next PR; after a rebase a conflicting
`eslint-suppressions.json` is regenerated (the base's file, then `npx eslint --prune-suppressions`) and a conflicting `jscpd-baseline.json` re-recorded (the base's file, then `--write-duplicates`), never merged by hand; the ratchet refuses whatever grew. A jscpd version bump can move the measured lines: that PR re-records the baseline with `--write-duplicates`, reviewed like a baseline cleanup.

`npm run lint` takes no arguments: ESLint's own flags (`--fix`, a file list) go to `npx eslint`. A suppression is a count per file and rule: a new violation of a rule in a file that already has suppressed ones
passes while another is fixed in the same PR — the count is the only guard there, so the self-review reads the
touched functions. `eslint-suppressions.json` is marked `linguist-generated` (a review packet carries it as data,
last): the ratchet holds it after adoption, and the adoption PR names its counts.

**Enforcement.** The CI job runs `npm run lint` (`npm run format:check` first) on every Node of its matrix. Named
exclusions: the release job does not lint (the tag's tree was linted on its pull request and on `main`); the root
configuration files are outside jscpd's pattern (no logic to repeat).

## §2 — Tests: one golden scenario contains the rest; CI runs what a change reaches (2026-12-08)

**Rule 1 — what a test is.** The golden scenario (`test/golden.test.mjs`) starts the server as a client does
(`node dist/index.js` over stdio), calls every tool against a fake `cursor-agent` that replays recorded CLI output
(`test/golden/cli/<name>.out|.err|.exit`: real bytes of the CLI — the version, a run and its resumed reply from
cursor-agent 2026.12.10, the status and model lists from earlier versions; the stream cases of the 1.2.0 P1 fixes
are written in Cursor's event shapes) and compares the
whole transcript — every response, every notification, the argv of every CLI call — with the approved
`test/golden/expected.txt`; it
normalises only the fake's path, the package version and session ages. Beside it only verdicts — what may reach the
CLI's argv (an id or path that reads as an option is refused, the prompt follows `--`), `--force` only from
`CURSOR_ALLOW_YOLO`, `--sandbox` only from `CURSOR_SANDBOX`, the release checks (`check:supports`,
`check:addresses`) — and the reproductions of fixed P0/P1 (the process-group cancellation of 1.1.0, the stream
parser of 1.2.0). A fixed P0/P1 adds a recorded case: a recording the golden replays, or a case beside the verdict it
breaks. A pull request adds no net test lines; a test per behaviour, of wording or of formatting is not written.

**Rule 2 — the approved output.** `GOLDEN_APPROVE=1 npm run test:golden` rewrites `test/golden/expected.txt`; the
diff of that file is the change of behaviour and is named in the pull request with its reason, as is any change of a
verdict test. A test that breaks on a right change and is none of these is deleted, not repaired.

**Rule 3 — where tests run.** Before a commit: the lint, the typecheck, the golden and the reproductions of the P0/P1
the change fixes. CI (`.github/workflows/ci.yml`) on a pull request and on a push to main: Node 24 — the Node the
release is built on — with the lint, the typecheck, the audit and only the test files the change reaches
(`scripts/reached-tests.mjs`: the map from changed paths to test files; a path it does not name, a missing base and a
missing test file a rule names reach every test file, documentation and the lint configuration none); the job's limit
is 5 minutes. The weekly run (Mondays) and a manual
one (`workflow_dispatch`): Node 22 and 24, every test file. The release workflow runs every test file on Node 22 and 24
before it publishes.

**Enforcement.** The required check of `main` is `Node 24`. `npm run lint` covers the test modules (§1).

