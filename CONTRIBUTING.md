# Contributing to @qmediat.io/cursor-mcp

Thank you for your interest in contributing!

## Development Setup

```bash
git clone https://github.com/qmediat/cursor-mcp.git
cd cursor-mcp
npm install
npm run build
npm run test:golden   # builds, then runs the golden scenario: every tool through the server on recorded CLI output
```

The project compiles with TypeScript 7 (the native compiler). Its npm package ships only `tsc` — no `tsserver` —
so an editor set to use the workspace TypeScript version cannot load it from `node_modules`; keep the editor's
bundled TypeScript.

### Prerequisites

- Node.js >= 22.0.0 to run it; >= 22.18 (or >= 24.11) to develop it — the lint toolchain's Babel 8 needs it
- cursor-agent CLI installed and authenticated (`cursor-agent login`)

### Local Testing

```bash
# Run the server directly
node dist/index.js

# Or configure in Claude Code (~/.claude.json):
{
  "mcpServers": {
    "cursor-cli": {
      "type": "stdio",
      "command": "node",
      "args": ["/path/to/cursor-mcp/dist/index.js"]
    }
  }
}
```

## Architecture

```
src/
  index.ts          Entry point — stdio transport
  server.ts         MCP server — tool registration
  executor.ts       Process spawner — child_process.spawn wrapper
  errors.ts         Error types — CLI, timeout, not-found, abort
  types.ts          Zod schemas — models, modes, result format
  utils.ts          Helpers — which, formatDuration
  tools/
    cursor-agent.ts     Main agent tool
    cursor-reply.ts     Session continuation
    cursor-models.ts    Model listing
    cursor-sessions.ts  Session listing
    cursor-health.ts    Health check
```

### Key Design Decisions

1. **spawn, not exec** — no shell injection, stream-safe, AbortSignal support
2. **Semaphore concurrency** — prevents rate limit errors (default: 3 processes)
3. **AbortSignal.any()** — combines MCP client disconnect + hard timeout (Node 20+)
4. **--force gated by env var** — never LLM-controllable, operator-only opt-in
5. **Minimal deps** — only MCP SDK + Zod, no HTTP clients

## Pull Request Guidelines

1. **One concern per PR** — don't mix features with refactoring
2. **Build must pass** — `npm run build` with zero errors
3. **Update CHANGELOG.md** if adding features or fixing bugs
4. **Tests** — before a commit: `npm run lint`, `npm run typecheck`, `npm run test:golden`; CI runs the test files
   your change reaches. A change of behaviour shows in `test/golden/expected.txt` (`GOLDEN_APPROVE=1 npm run
   test:golden` rewrites it): name that diff and its reason in the PR. A fixed bug of consequence gets a recorded case;
   no new test per behaviour — `docs/SYSTEMIC.md` §2
5. **Follow existing patterns** — the exemplars in `docs/SYSTEMIC.md` §1
6. **No unnecessary dependencies** — justify any new runtime dep

## Code Style

- TypeScript strict mode
- ES2022 target
- Explicit return types on exported functions
- Zod v4 for all input validation
- `z.describe()` on all tool parameters (for LLM discoverability)
- `npm run lint` before a pull request: the structure rules (function length, complexity, nesting, a reason on every
  disable directive, no bare `assert.throws(fn)`, no test without an assertion), repeated blocks and the baseline
  ratchet — `docs/SYSTEMIC.md` §1, with the files new code follows
- `npm run format` before a commit (Prettier; `npm run lint` checks it)

## Releases

- A release updates the README heading `## Supports · version X.Y.Z`, `server.json` (`version` and every
  `packages[].version`) and the root of `package-lock.json` to the new version: `npm run check:supports` (part of
  `npm run lint`, and a step of the release workflow before anything is published) fails when one of them differs or
  is missing; the release workflow also runs `npm run check:addresses`: every address-shaped text in a tracked file is
  in an allowed domain or its subdomain, or a file that must show other address-shaped text (a git remote with a user,
  an image name with a scale suffix) adds an exact (file, address) entry to `REPOSITORY_ADDRESSES` in
  `scripts/check-addresses.mjs`.

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
