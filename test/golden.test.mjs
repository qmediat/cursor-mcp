// The golden scenario: the built server (`node dist/index.js`, the command an MCP client starts) over stdio, one
// session that calls every tool as a client does, against a fake cursor-agent that replays recorded CLI output
// (test/golden/cli/: `<name>.out` its stdout, `.err` its stderr, `.exit` its exit code — a run replays the recording its
// prompt names, a command its own). The whole transcript — every response and notification, and the argv each call
// gave the CLI — is compared with the approved test/golden/expected.txt. `GOLDEN_APPROVE=1 npm run test:golden`
// rewrites it: the diff of that file is the change of behaviour, named in the pull request.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { FAKE_AGENT_SKIP, fakeAgentDir } from "./support/fake-agent.mjs";

const SERVER = fileURLToPath(new URL("../dist/index.js", import.meta.url));
const CLI = fileURLToPath(new URL("./golden/cli", import.meta.url));
const EXPECTED = fileURLToPath(new URL("./golden/expected.txt", import.meta.url));
const VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

/** The client's requests, in order: [label, method, params]. */
const STEPS = [
  [
    "initialize",
    "initialize",
    { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "golden", version: "0.0.0" } },
  ],
  ["tools/list", "tools/list", {}],
  ["cursor_health", "tools/call", { name: "cursor_health", arguments: {} }],
  ["cursor_health, a CLI without status --format", "tools/call", { name: "cursor_health", arguments: {} }],
  [
    "cursor_health, status JSON of another shape (message an object, userInfo null)",
    "tools/call",
    { name: "cursor_health", arguments: {} },
  ],
  ["cursor_models", "tools/call", { name: "cursor_models", arguments: {} }],
  [
    "cursor_agent with a progress token",
    "tools/call",
    {
      name: "cursor_agent",
      arguments: {
        prompt: "Fix the bug in math.mjs: add(2, 3) must return 5. Answer in English.",
        model: "composer-2.5",
        workspace: "/private/tmp/golden-w",
      },
      _meta: { progressToken: "p1" },
    },
  ],
  [
    "cursor_reply",
    "tools/call",
    {
      name: "cursor_reply",
      arguments: {
        prompt: "Which file did you change, and what does add(2, 3) return now? Answer in one sentence in English.",
        session_id: "d40f6fa4-0021-44e1-8afd-e4fca411af77",
        model: "composer-2.5",
      },
    },
  ],
  [
    "cursor_agent, the stream cases of 1.2.0's P1 fixes (a rejected write, a write with success false, a later success)",
    "tools/call",
    { name: "cursor_agent", arguments: { prompt: "stream-cases", model: "composer-2.5", workspace: "/w" } },
  ],
  ["cursor_sessions", "tools/call", { name: "cursor_sessions", arguments: {} }],
  [
    "cursor_agent, CLI fails",
    "tools/call",
    { name: "cursor_agent", arguments: { prompt: "logged-out", mode: "plan" } },
  ],
];

/** The fake cursor-agent: logs its argv and replays the recording of its name — a run's prompt or a command's words,
 * lower case, every run of other characters one dash ("status --format json" → status-format-json) —, the Nth call of
 * a name `<name>.<N>.*` when there is one; a missing
 * recording is said and exits 99. */
const fakeSource = (log) => `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + "\\n");
const words = args.includes("-p") ? args.at(-1) : args.join(" ");
const name = words.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const counter = ${JSON.stringify(log)} + "." + name;
const n = Number(fs.existsSync(counter) ? fs.readFileSync(counter, "utf8") : 0) + 1;
fs.writeFileSync(counter, String(n));
const at = (stem, ext) => ${JSON.stringify(CLI)} + "/" + stem + "." + ext;
const stem = ["out", "err", "exit"].some((ext) => fs.existsSync(at(name + "." + n, ext))) ? name + "." + n : name;
const read = (ext) => (fs.existsSync(at(stem, ext)) ? fs.readFileSync(at(stem, ext)) : null);
const [out, err, exit] = [read("out"), read("err"), read("exit")];
if (out === null && err === null) { process.stderr.write("no recording for " + stem); process.exit(99); }
process.stdout.write(out ?? "");
process.stderr.write(err ?? "");
process.exitCode = Number(exit ?? 0);
`;

/** Every line the server writes, as messages; `request` resolves at the response with what arrived before it. */
function connect(child) {
  const waiting = new Map();
  let arrived = [];
  createInterface({ input: child.stdout }).on("line", (line) => {
    const message = JSON.parse(line);
    arrived.push(message);
    if (waiting.has(message.id)) waiting.get(message.id)(arrived.splice(0));
  });
  let id = 0;
  return (method, params) => {
    id += 1;
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    return new Promise((resolve) => waiting.set(id, resolve));
  };
}

/** The descriptions are prose for a model, not behaviour: tools/list keeps names and schemas. */
const withoutDescriptions = (value) =>
  JSON.parse(JSON.stringify(value, (key, v) => (key === "description" ? undefined : v)));

const GOLDEN = { skip: FAKE_AGENT_SKIP, timeout: 60_000 };

test("the golden scenario: every tool through the real entry point on recorded CLI output", GOLDEN, async () => {
  const fake = await fakeAgentDir("cursor-mcp-golden-");
  const log = `${fake.dir}/argv.log`;
  await fake.write(fakeSource(log));
  writeFileSync(log, "");
  const child = spawn(process.execPath, [SERVER], {
    env: { ...process.env, PATH: fake.path },
    stdio: ["pipe", "pipe", "inherit"],
  });
  const closed = once(child, "close");
  const request = connect(child);
  const transcript = [];
  try {
    for (const [label, method, params] of STEPS) {
      const exited = closed.then(([code]) => Promise.reject(new Error(`the server exited (${code}) at ${label}`)));
      const messages = await Promise.race([request(method, params), exited]);
      if (method === "initialize")
        child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
      const argv = readFileSync(log, "utf8").trim();
      writeFileSync(log, "");
      transcript.push(`## ${label}`, ...(argv ? argv.split("\n").map((line) => `cli: ${line}`) : []));
      for (const message of messages)
        transcript.push(JSON.stringify(method === "tools/list" ? withoutDescriptions(message) : message, null, 2));
    }
  } finally {
    child.kill();
    await closed;
    await fake.remove();
  }
  const actual = `${transcript.join("\n")}\n`
    .replaceAll(fake.dir, "<fake>")
    .replaceAll(`"version": "${VERSION}"`, '"version": "<version>"')
    .replace(/ \d+s ago/g, " <age> ago");
  if (process.env.GOLDEN_APPROVE === "1") writeFileSync(EXPECTED, actual);
  assert.equal(actual, readFileSync(EXPECTED, "utf8"));
});
