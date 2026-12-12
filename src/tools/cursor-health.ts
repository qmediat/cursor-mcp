import { z } from "zod/v4";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { CursorAbortError, CursorTimeoutError } from "../errors.js";
import { execute, parseMaxConcurrency } from "../executor.js";
import { stripAnsi, which } from "../utils.js";
import { CURSOR_BINARY } from "../types.js";

export const cursorHealthInputSchema = z.object({});

/** One line of the report: `[LEVEL] text`; a FAIL makes the server UNHEALTHY. */
type Level = "OK" | "WARN" | "FAIL" | "INFO";
interface Check {
  level: Level;
  text: string;
}

const check = (level: Level, text: string): Check => ({ level, text });

/** `cursor-agent status --format json`: `isAuthenticated` decides; `userInfo` (an object) only when the server
 * confirmed the stored login; the other fields are read only when they have the shape the CLI prints. */
const StatusJson = z.object({
  isAuthenticated: z.boolean(),
  message: z.unknown().optional(),
  userInfo: z.unknown().optional(),
});
const UserInfo = z.object({ email: z.string() });
type StatusJson = z.infer<typeof StatusJson>;

/** No stored login: a failure, unless CURSOR_API_KEY is set — runs use the key, `status` reads only a stored login. */
function notAuthenticated(said: string): Check {
  if (process.env.CURSOR_API_KEY) {
    return check(
      "WARN",
      `Auth: ${said || "no stored login"}; CURSOR_API_KEY is set and runs use it (status does not check it)`,
    );
  }
  return check("FAIL", "Not authenticated. Run: agent login");
}

/** The CLI's own verdict: a login the server confirmed is OK; a stored login it did not confirm is a warning — a run
 * may still stop at "Authentication required". */
function authFromJson(status: StatusJson): Check {
  const said = typeof status.message === "string" ? status.message : "";
  if (!status.isAuthenticated) return notAuthenticated(said);
  if (typeof status.userInfo === "object" && status.userInfo !== null) {
    const info = UserInfo.safeParse(status.userInfo);
    return check("OK", `Auth: logged in${info.success && info.data.email ? ` as ${info.data.email}` : ""}`);
  }
  return check("WARN", `Auth: ${said} — the server did not confirm the stored login; a run may ask for agent login`);
}

/** A CLI that prints `status` as text: progress lines redrawn with cursor codes or carriage returns, the login state
 * last. Only "Logged in as …" is a confirmed login; any other last line is shown as a warning. */
function authFromText(stdout: string): Check {
  const text = stripAnsi(stdout);
  const lines = text.split(/[\r\n]+/).map((line) => line.trim());
  const last = lines.filter((line) => line !== "").at(-1) ?? "(the CLI printed nothing)";
  if (/not logged in|not authenticated/i.test(text)) return notAuthenticated(last);
  return check(/logged in as /i.test(last) ? "OK" : "WARN", `Auth: ${last}`);
}

/** The JSON verdict when the CLI printed JSON — JSON of another shape is a warning, never read as text — else the
 * text. */
function authCheck(stdout: string): Check {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return authFromText(stdout); // not JSON: a CLI that prints status as text
  }
  const status = StatusJson.safeParse(parsed);
  if (status.success) return authFromJson(status.data);
  return check("WARN", `Auth: status printed JSON this server does not read: ${stdout.trim().slice(0, 200)}`);
}

/** One CLI command's output, or the reason it failed; a cancellation is rethrown, never reported as a CLI state. */
async function run(args: string[], timeoutMs: number, signal?: AbortSignal): Promise<string | Error> {
  try {
    const result = await execute({ args, timeoutMs, parseJson: false, ...(signal ? { signal } : {}) });
    return result.stdout;
  } catch (error) {
    if (error instanceof CursorAbortError) throw error; // a cancelled health check is not an unhealthy CLI
    return error instanceof Error ? error : new Error(String(error));
  }
}

/** `status --format json`; a CLI that refuses the option gets plain `status` (a timeout is not retried). */
async function authStatus(signal?: AbortSignal): Promise<Check> {
  const json = await run(["status", "--format", "json"], 15_000, signal);
  if (!(json instanceof Error)) return authCheck(json);
  const text = json instanceof CursorTimeoutError ? json : await run(["status"], 15_000, signal);
  return text instanceof Error ? check("WARN", `Could not check auth status: ${text.message}`) : authCheck(text);
}

async function cliChecks(signal?: AbortSignal): Promise<Check[]> {
  const binaryPath = await which(CURSOR_BINARY);
  if (!binaryPath)
    return [check("FAIL", "cursor-agent not found. Install: curl https://cursor.com/install -fsS | bash")];
  const version = await run(["--version"], 10_000, signal);
  return [
    check("OK", `cursor-agent found: ${binaryPath}`),
    version instanceof Error
      ? check("FAIL", `Could not get version: ${version.message}`)
      : check("OK", `Version: ${version}`),
    await authStatus(signal),
  ];
}

export async function handleCursorHealth(signal?: AbortSignal): Promise<CallToolResult> {
  const yolo = process.env.CURSOR_ALLOW_YOLO === "true";
  const checks = [
    ...(await cliChecks(signal)),
    check(
      "INFO",
      `Max concurrency: ${parseMaxConcurrency(process.env.CURSOR_MAX_CONCURRENCY)} (CURSOR_MAX_CONCURRENCY)`,
    ),
    check(
      "INFO",
      `Auto-approve mode: ${yolo ? "ENABLED (--force: file edits and shell commands run)" : "disabled (file edits apply; shell commands are refused)"}`,
    ),
  ];
  const healthy = checks.every((c) => c.level !== "FAIL");
  const lines = checks.map((c) => `[${c.level}] ${c.text}`).join("\n");
  const text = `Cursor MCP Health Check: ${healthy ? "HEALTHY" : "UNHEALTHY"}\n\n${lines}`;
  return { content: [{ type: "text" as const, text }], ...(healthy ? {} : { isError: true }) };
}
