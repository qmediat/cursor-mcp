// The verdicts on what reaches cursor-agent's argv, tested without spawning it: an id or path that reads as an option
// is refused, the prompt follows `--`, `--force` comes only from the operator's CURSOR_ALLOW_YOLO and `--sandbox` only
// from CURSOR_SANDBOX. Runs on the built package (`npm test` builds first).
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCursorAgentArgs, cursorAgentInputSchema } from "../dist/tools/cursor-agent.js";
import { buildCursorReplyArgs, cursorReplyInputSchema } from "../dist/tools/cursor-reply.js";
import { sandboxArgs } from "../dist/cursor-argv.js";

test("any model id cursor-agent could accept passes the schema and reaches --model; `auto` sends no --model", () => {
  for (const id of ["composer-2.5", "cursor/claude-opus-5.5", "grok-4.7", "gpt-5.6-sol"]) {
    assert.equal(cursorAgentInputSchema.safeParse({ prompt: "x", model: id }).success, true, id);
    assert.deepEqual(buildCursorAgentArgs({ prompt: "x", model: id }, {}).slice(-4), ["--model", id, "--", "x"]);
  }
  assert.deepEqual(buildCursorAgentArgs({ prompt: "x", model: "auto" }, {}), [
    "-p",
    "--output-format",
    "stream-json",
    "--trust",
    "--",
    "x",
  ]);
  for (const bad of ["", " ", "a b", "-x", "../etc"]) {
    assert.equal(cursorAgentInputSchema.safeParse({ prompt: "x", model: bad }).success, false, JSON.stringify(bad));
  }
});

test("--force is added only when the operator set CURSOR_ALLOW_YOLO=true, for cursor_agent AND cursor_reply", () => {
  const on = { CURSOR_ALLOW_YOLO: "true" };
  assert.ok(buildCursorAgentArgs({ prompt: "x" }, on).includes("--force"));
  assert.ok(!buildCursorAgentArgs({ prompt: "x" }, {}).includes("--force"));
  assert.ok(!buildCursorAgentArgs({ prompt: "x" }, { CURSOR_ALLOW_YOLO: "1" }).includes("--force"));
  assert.ok(buildCursorReplyArgs({ prompt: "y", session_id: "s1" }, on).includes("--force"));
  assert.ok(!buildCursorReplyArgs({ prompt: "y", session_id: "s1" }, {}).includes("--force"));
});

test("no argument injection: the prompt follows `--`, and a session id that looks like an option is refused", () => {
  // `cursor-agent --resume [chatId]` takes an optional value and `-f` is --force: before 1.1.0 a session_id of "-f"
  // became --force and a prompt "- fix the list" was an unknown option.
  const agent = buildCursorAgentArgs({ prompt: "- fix the list item" }, {});
  assert.equal(agent.at(-2), "--", "the prompt is the first operand after --");
  assert.equal(agent.at(-1), "- fix the list item");
  const reply = buildCursorReplyArgs({ prompt: "-f", session_id: "abc-123" }, {});
  assert.deepEqual(reply.slice(-2), ["--", "-f"]);
  assert.ok(!reply.slice(0, -1).includes("-f"));
  for (const bad of ["-f", "--force", "", " ", "a b", "x;y"]) {
    assert.equal(
      cursorReplyInputSchema.safeParse({ prompt: "x", session_id: bad }).success,
      false,
      JSON.stringify(bad),
    );
  }
  assert.equal(
    cursorReplyInputSchema.safeParse({ prompt: "x", session_id: "0f3e2a1b-aaaa-4bbb-8ccc-123456789abc" }).success,
    true,
  );
});

test("a workspace that reads as an option is rejected by the schema", () => {
  assert.equal(cursorAgentInputSchema.safeParse({ prompt: "x", workspace: "-f" }).success, false);
  assert.equal(cursorAgentInputSchema.safeParse({ prompt: "x", workspace: "/tmp/w" }).success, true);
});

test("CURSOR_SANDBOX: enabled or disabled becomes --sandbox, unset adds nothing, anything else is refused by name", () => {
  assert.deepEqual(sandboxArgs({}), []);
  assert.deepEqual(sandboxArgs({ CURSOR_SANDBOX: "enabled" }), ["--sandbox", "enabled"]);
  assert.deepEqual(buildCursorAgentArgs({ prompt: "x" }, { CURSOR_SANDBOX: "disabled", CURSOR_ALLOW_YOLO: "true" }), [
    "-p",
    "--output-format",
    "stream-json",
    "--trust",
    "--sandbox",
    "disabled",
    "--force",
    "--",
    "x",
  ]);
  assert.throws(() => sandboxArgs({ CURSOR_SANDBOX: "yes" }), /CURSOR_SANDBOX must be/);
  assert.equal(
    cursorAgentInputSchema.safeParse({ prompt: "x", cloud: true }).success,
    true,
    "an unknown key is ignored by the schema, not an option any more",
  );
  assert.equal(buildCursorAgentArgs({ prompt: "x", cloud: true }, {}).includes("-c"), false);
});
