import { z } from "zod/v4";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { CursorAbortError } from "../errors.js";
import { execute, parseMaxConcurrency } from "../executor.js";
import { stripAnsi, which } from "../utils.js";
import { CURSOR_BINARY } from "../types.js";

export const cursorHealthInputSchema = z.object({});

/** The login state `status` ends with: the CLI redraws progress lines ("Checking authentication status...") with cursor
 * codes before it, so its first line is empty and the answer is the last line with text. */
function authLine(status: string): string {
  const lines = status
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  return lines.at(-1) ?? "(the CLI printed nothing)";
}

export async function handleCursorHealth(signal?: AbortSignal): Promise<CallToolResult> {
  const checks: string[] = [];
  let healthy = true;

  // Check 1: Binary found
  const binaryPath = await which(CURSOR_BINARY);
  if (binaryPath) {
    checks.push(`[OK] cursor-agent found: ${binaryPath}`);
  } else {
    checks.push("[FAIL] cursor-agent not found. Install: curl https://cursor.com/install -fsS | bash");
    healthy = false;
  }

  // Check 2: Version
  if (binaryPath) {
    try {
      const result = await execute({
        args: ["--version"],
        timeoutMs: 10_000,
        parseJson: false,
        ...(signal ? { signal } : {}),
      });
      checks.push(`[OK] Version: ${result.stdout}`);
    } catch (error) {
      if (error instanceof CursorAbortError) throw error; // a cancelled health check is not an unhealthy CLI
      checks.push("[FAIL] Could not get version");
      healthy = false;
    }
  }

  // Check 3: Auth status
  if (binaryPath) {
    try {
      const result = await execute({
        args: ["status"],
        timeoutMs: 15_000,
        parseJson: false,
        ...(signal ? { signal } : {}),
      });
      const status = stripAnsi(result.stdout);
      if (/not logged in|not authenticated/i.test(status)) {
        checks.push("[FAIL] Not authenticated. Run: agent login");
        healthy = false;
      } else {
        checks.push(`[OK] Auth: ${authLine(status)}`);
      }
    } catch (error) {
      if (error instanceof CursorAbortError) throw error;
      checks.push(`[WARN] Could not check auth status: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // Check 4: Concurrency config
  const maxConcurrency = parseMaxConcurrency(process.env.CURSOR_MAX_CONCURRENCY);
  checks.push(`[INFO] Max concurrency: ${maxConcurrency} (CURSOR_MAX_CONCURRENCY)`);

  // Check 5: Yolo mode
  const yoloEnabled = process.env.CURSOR_ALLOW_YOLO === "true";
  checks.push(`[INFO] Auto-approve mode: ${yoloEnabled ? "ENABLED (--force)" : "disabled (safe)"}`);

  const status = healthy ? "HEALTHY" : "UNHEALTHY";

  return {
    content: [
      {
        type: "text" as const,
        text: `Cursor MCP Health Check: ${status}\n\n${checks.join("\n")}`,
      },
    ],
    ...(healthy ? {} : { isError: true }),
  };
}
