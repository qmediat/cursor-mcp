import { z } from "zod/v4";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { CursorAbortError } from "../errors.js";
import { execute, parseMaxConcurrency } from "../executor.js";
import { stripAnsi, which } from "../utils.js";
import { CURSOR_BINARY } from "../types.js";

export const cursorHealthInputSchema = z.object({});

/** One line of the report; a `failed` line makes the server UNHEALTHY. */
interface Check {
  line: string;
  failed: boolean;
}

const note = (line: string): Check => ({ line, failed: false });
const failure = (line: string): Check => ({ line, failed: true });

/** `cursor-agent status --format json`: `userInfo` only when the server confirmed the stored login. */
const StatusJson = z.object({
  isAuthenticated: z.boolean(),
  message: z.string().optional(),
  userInfo: z.object({ email: z.string().nullish() }).passthrough().optional(),
});
type StatusJson = z.infer<typeof StatusJson>;

/** No stored login: a failure, unless CURSOR_API_KEY is set — runs use the key, `status` reads only a stored login. */
function notAuthenticated(said: string): Check {
  if (process.env.CURSOR_API_KEY) {
    return note(`[WARN] Auth: ${said}; CURSOR_API_KEY is set and runs use it (status does not check it)`);
  }
  return failure("[FAIL] Not authenticated. Run: agent login");
}

/** The CLI's own verdict: a login the server confirmed is OK; a stored login it did not confirm is a warning — a run
 * may still stop at "Authentication required". */
function authFromJson(status: StatusJson): Check {
  const said = status.message ?? "";
  if (!status.isAuthenticated) return notAuthenticated(said);
  if (status.userInfo) {
    const email = status.userInfo.email;
    return note(`[OK] Auth: logged in${email ? ` as ${email}` : ""}`);
  }
  return note(`[WARN] Auth: ${said} — the server did not confirm the stored login; a run may ask for agent login`);
}

/** A CLI that prints `status` as text: redrawn progress lines with cursor codes, the login state last. Only "Logged in
 * as …" is a confirmed login; any other last line is shown as a warning. */
function authFromText(stdout: string): Check {
  const text = stripAnsi(stdout);
  const lines = text.split("\n").map((line) => line.trim());
  const last = lines.filter((line) => line !== "").at(-1) ?? "(the CLI printed nothing)";
  if (/not logged in|not authenticated/i.test(text)) return notAuthenticated(last);
  return /logged in as /i.test(last) ? note(`[OK] Auth: ${last}`) : note(`[WARN] Auth: ${last}`);
}

/** The JSON verdict when the CLI printed one, else the text. */
function authCheck(stdout: string): Check {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return authFromText(stdout); // not JSON: a CLI that prints status as text
  }
  const status = StatusJson.safeParse(parsed);
  return status.success ? authFromJson(status.data) : authFromText(stdout);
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

async function cliChecks(signal?: AbortSignal): Promise<Check[]> {
  const binaryPath = await which(CURSOR_BINARY);
  if (!binaryPath)
    return [failure("[FAIL] cursor-agent not found. Install: curl https://cursor.com/install -fsS | bash")];
  const version = await run(["--version"], 10_000, signal);
  const status = await run(["status", "--format", "json"], 15_000, signal);
  return [
    note(`[OK] cursor-agent found: ${binaryPath}`),
    version instanceof Error ? failure("[FAIL] Could not get version") : note(`[OK] Version: ${version}`),
    status instanceof Error ? note(`[WARN] Could not check auth status: ${status.message}`) : authCheck(status),
  ];
}

export async function handleCursorHealth(signal?: AbortSignal): Promise<CallToolResult> {
  const yolo = process.env.CURSOR_ALLOW_YOLO === "true";
  const checks = [
    ...(await cliChecks(signal)),
    note(`[INFO] Max concurrency: ${parseMaxConcurrency(process.env.CURSOR_MAX_CONCURRENCY)} (CURSOR_MAX_CONCURRENCY)`),
    note(`[INFO] Auto-approve mode: ${yolo ? "ENABLED (--force)" : "disabled (safe)"}`),
  ];
  const healthy = checks.every((check) => !check.failed);
  const text = `Cursor MCP Health Check: ${healthy ? "HEALTHY" : "UNHEALTHY"}\n\n${checks.map((c) => c.line).join("\n")}`;
  return { content: [{ type: "text" as const, text }], ...(healthy ? {} : { isError: true }) };
}
