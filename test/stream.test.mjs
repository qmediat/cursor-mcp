// The stream-json path's P1 reproductions (1.2.0 review): a fake cursor-agent prints a result with null fields, a
// multi-byte character split across chunks, a result event beside a non-zero exit. The whole report on a full run is
// the golden scenario's (test/golden.test.mjs). No real Cursor CLI involved.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { after, test } from "node:test";
import { FAKE_AGENT_SKIP, fakeAgentDir } from "./support/fake-agent.mjs";

const fake = await fakeAgentDir("cursor-mcp-stream-");
/** Writes the one fake the executor resolves (it caches the binary's path): the given lines, strings as-is, objects
 * as JSON, optionally split at a byte offset with a pause between the halves. */
async function writeFake(lines, splitAt = 0) {
  const text = `${lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n")}\n`;
  await fake.write(
    `#!/usr/bin/env node
const out = Buffer.from(${JSON.stringify(text)}, "utf8");
const at = ${splitAt};
if (at > 0) { process.stdout.write(out.subarray(0, at)); setTimeout(() => process.stdout.write(out.subarray(at)), 50); }
else process.stdout.write(out);
`,
  );
}
process.env.PATH = fake.path;
after(() => fake.remove());

const { handleCursorAgent } = await import("../dist/tools/cursor-agent.js");

test(
  "a result event with null fields does not crash the server; the nulls become absent fields",
  { skip: FAKE_AGENT_SKIP },
  async () => {
    await writeFake([
      { type: "system", subtype: "init", model: "m", session_id: "s-2" },
      { type: "result", subtype: "error", is_error: true, result: null, request_id: null, session_id: "s-2" },
    ]);
    const { execute } = await import("../dist/executor.js");
    const r = await execute({ args: ["-p", "x"], timeoutMs: 10_000, onEvent: () => {} });
    assert.equal(r.parsed.subtype, "error");
    assert.equal("result" in r.parsed, false);
  },
);

test("a multi-byte character split across stdout chunks is decoded whole", { skip: FAKE_AGENT_SKIP }, async () => {
  const text = "Zażółć gęślą jaźń";
  const line = JSON.stringify({ type: "result", subtype: "success", is_error: false, result: text, session_id: "s-3" });
  const at = Buffer.from(line, "utf8").indexOf(Buffer.from("ż", "utf8")) + 1; // inside the two-byte ż
  await writeFake([line], at);
  const { execute } = await import("../dist/executor.js");
  const r = await execute({ args: ["-p", "x"], timeoutMs: 10_000, onEvent: () => {} });
  assert.equal(r.parsed.result, text);
});

test(
  "a run that exits non-zero but printed a result event reports that result, not a generic CLI error",
  { skip: FAKE_AGENT_SKIP },
  async () => {
    await writeFake([
      { type: "system", subtype: "init", model: "m", session_id: "s-5" },
      { type: "result", subtype: "error", is_error: true, result: "The model refused", session_id: "s-5" },
    ]);
    const path = fake.bin;
    const { readFile: rf } = await import("node:fs/promises");
    await writeFile(path, `${await rf(path, "utf8")}process.exitCode = 1;\n`);
    const result = await handleCursorAgent({ prompt: "x" });
    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.status, "error");
    assert.equal(result.structuredContent.result, "The model refused");
    assert.equal(result.structuredContent.session_id, "s-5");
    assert.equal(result.structuredContent.exit_code, 1, "the CLI's exit code is reported beside the agent's result");
    assert.ok(result.content[0].text.includes("Exit code: 1"));
  },
);
