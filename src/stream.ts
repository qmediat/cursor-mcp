/** cursor-agent's `--output-format stream-json`: one JSON object per line. The shapes are from Cursor's reference
 * (cursor.com/docs/cli/reference/output-format): `system` init, `user`, `assistant`, `tool_call` started/completed
 * and the terminal `result`, which has the same shape as the non-streaming JSON output. */
import { StringDecoder } from "node:string_decoder";
import { z } from "zod/v4";
import { CursorResultSchema } from "./types.js";

export const SystemInitEvent = z
  .object({
    type: z.literal("system"),
    subtype: z.literal("init").optional(), // the CLI's other `system` events (task_notification, …) are not an init
    model: z.string().optional(),
    session_id: z.string().optional(),
    cwd: z.string().optional(),
    permissionMode: z.string().optional(),
  })
  .passthrough();

export const AssistantEvent = z
  .object({
    type: z.literal("assistant"),
    message: z
      .object({
        content: z.array(z.object({ type: z.string(), text: z.string().optional() }).passthrough()).optional(),
      })
      .passthrough()
      .optional(),
    session_id: z.string().optional(),
  })
  .passthrough();

/** `tool_call` carries the tool under one key per kind (`readToolCall`, `editToolCall`, …) with `args` and, when
 * completed, `result`; beside it the CLI puts the call's metadata (`toolCallId`, `startedAtMs`, `completedAtMs`,
 * `hookAdditionalContexts`). The kind is the key whose value is an object; Cursor does not enumerate the kinds, so the
 * key name is kept as the tool's name. */
const ToolKind = z.object({ args: z.unknown().optional(), result: z.unknown().optional() }).passthrough();

export const ToolCallEvent = z
  .object({
    type: z.literal("tool_call"),
    subtype: z.enum(["started", "completed"]),
    call_id: z.string().optional(),
    tool_call: z.record(z.string(), z.unknown()),
    session_id: z.string().optional(),
  })
  .passthrough();

/** The terminal event; cursor-agent may send `null` where the non-streaming output omits a field. */
export const ResultEvent = CursorResultSchema.extend({
  type: z.literal("result"),
  subtype: z.string().nullable().optional(),
  is_error: z.boolean().nullable().optional(),
  duration_ms: z.number().nullable().optional(),
  duration_api_ms: z.number().nullable().optional(),
  result: z.string().nullable().optional(),
  session_id: z.string().nullable().optional(),
  request_id: z.string().nullable().optional(),
});
export type ResultEvent = z.infer<typeof ResultEvent>;

/** Any other line that parses as JSON with a `type` (a `user` echo, a future kind) is kept but not interpreted. */
export const OtherEvent = z.object({ type: z.string() }).passthrough();

/** A stdout line that is not a stream-json event (a stray log line), reported, never dropped. */
export interface NoiseEvent {
  readonly type: "noise";
  readonly line: string;
}

export const StreamEvent = z.union([SystemInitEvent, AssistantEvent, ToolCallEvent, ResultEvent, OtherEvent]);
export type StreamEvent = z.infer<typeof StreamEvent> | NoiseEvent;
export type ToolCall = z.infer<typeof ToolCallEvent>;

/** A tool call reduced to what a supervisor wants to see: its kind and the path or command it touched. */
export interface ToolCallSummary {
  readonly name: string;
  readonly target: string | null;
  readonly writes: boolean;
  /** `true` when the completed call reports a `result.success` that is not false/null; `false` for any other result
   * (rejected, an error, a shape this package does not know) or a started event. */
  readonly succeeded: boolean;
  /** `true` when the completed call reports `result.rejected`: the CLI refused it (a shell command without `--force`). */
  readonly rejected: boolean;
}

const PATH_KEYS = ["path", "file", "filePath", "file_path", "target_file", "command"] as const;
const WRITE_KINDS = /write|edit|delete|create|move|rename|apply|replace|patch/i;

/** The tool of a `tool_call`: the `…ToolCall` key, else the first key whose value is an object; `unknown` when none. */
function toolKind(toolCall: Record<string, unknown>): [string, z.infer<typeof ToolKind>] {
  const entries = Object.entries(toolCall);
  const found =
    entries.find(([key]) => key.endsWith("ToolCall")) ?? entries.find(([, value]) => ToolKind.safeParse(value).success);
  if (found === undefined) return ["unknown", {}];
  const kind = ToolKind.safeParse(found[1]);
  return [found[0], kind.success ? kind.data : {}];
}

/** A result key that carries a value: present, not null, not false. */
const isSet = (value: unknown): boolean => value !== undefined && value !== null && value !== false;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function summarizeToolCall(event: ToolCall): ToolCallSummary {
  const [name, call] = toolKind(event.tool_call);
  const args = isRecord(call.args) ? call.args : {};
  let target: string | null = null;
  for (const key of PATH_KEYS) {
    const value = args[key];
    if (typeof value === "string" && value !== "") {
      target = value;
      break;
    }
  }
  const result = isRecord(call.result) ? call.result : {};
  const succeeded = isSet(result.success);
  const rejected = isSet(result.rejected);
  return { name, target, writes: WRITE_KINDS.test(name), succeeded, rejected };
}

/** The longest line kept while waiting for its newline; past it the line is noise (a transcript, not an event). */
export const MAX_LINE_BYTES = 8 * 1024 * 1024;
/** How many noise lines a report keeps verbatim (the rest are counted). */
export const NOISE_SAMPLE = 5;

/** Splits a byte stream into lines and parses each as a stream-json event. A line that is not JSON (a stray log
 * line) is counted and passed to `onNoise`, never dropped silently; a JSON line that fits no shape is `OtherEvent`. */
export class NdjsonParser {
  private buffer = "";
  private readonly decoder = new StringDecoder("utf8"); // a multi-byte character may be split across chunks

  constructor(
    private readonly onEvent: (event: StreamEvent) => void,
    private readonly onNoise?: (line: string) => void,
  ) {}

  feed(chunk: Buffer | string): void {
    this.buffer += typeof chunk === "string" ? chunk : this.decoder.write(chunk);
    let at = this.buffer.indexOf("\n");
    while (at >= 0) {
      this.line(this.buffer.slice(0, at));
      this.buffer = this.buffer.slice(at + 1);
      at = this.buffer.indexOf("\n");
    }
    if (this.buffer.length > MAX_LINE_BYTES) {
      this.line(this.buffer); // too long to be an event: judged now, not kept
      this.buffer = "";
    }
  }

  /** The last line without a newline, if any (the terminal result may end without one). */
  end(): void {
    this.buffer += this.decoder.end();
    if (this.buffer.trim() !== "") this.line(this.buffer);
    this.buffer = "";
  }

  private line(raw: string): void {
    const text = raw.trim();
    if (text === "") return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      this.noisy(text);
      return;
    }
    const event = StreamEvent.safeParse(parsed);
    if (event.success) this.onEvent(event.data);
    else this.noisy(text);
  }

  private noisy(text: string): void {
    this.onNoise?.(text);
  }
}
