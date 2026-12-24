import { collectDiffs, extractDiffFromTool } from "./diff";
import type { ContentBlock, FileDiff, TranscriptItem } from "./types";

export interface TranscriptState {
  items: TranscriptItem[];
  diffs: FileDiff[];
  streaming: boolean;
}

export interface AgentWireEvent {
  type: string;
  [key: string]: unknown;
}

export function emptyTranscript(): TranscriptState {
  return { items: [], diffs: [], streaming: false };
}

export function applyAgentEvent(state: TranscriptState, event: AgentWireEvent): TranscriptState {
  switch (event.type) {
    case "agent_start":
      return { ...state, streaming: true };
    case "agent_settled":
      return finalizeStreaming({ ...state, streaming: false });
    case "message_start":
      return startMessage(state, event.message);
    case "message_update":
      return updateAssistant(state, event.assistantMessageEvent);
    case "message_end":
      return endMessage(state, event.message);
    case "tool_execution_start":
      return upsertTool(state, {
        toolCallId: String(event.toolCallId ?? ""),
        name: String(event.toolName ?? "tool"),
        args: event.args,
        output: "",
        status: "running",
      });
    case "tool_execution_update":
      return upsertTool(state, {
        toolCallId: String(event.toolCallId ?? ""),
        name: String(event.toolName ?? "tool"),
        args: event.args,
        output: toolOutput(event.partialResult) || toolOutput(event.args),
        status: "running",
      });
    case "tool_execution_end":
      return finishTool(state, event);
    case "bash_execution_update":
      return appendNotice(state, String(event.delta ?? ""), "info");
    case "auto_retry_start":
      return appendNotice(state, `Retrying (${event.attempt}/${event.maxAttempts}): ${event.errorMessage ?? ""}`, "warning");
    case "extension_error":
      return appendNotice(state, String(event.error ?? "Extension error"), "danger");
    default:
      return state;
  }
}

export function itemsFromMessages(messages: unknown[]): TranscriptState {
  let state = emptyTranscript();
  for (const message of messages) {
    state = endMessage(state, message);
  }
  return { ...state, streaming: false };
}

function startMessage(state: TranscriptState, message: unknown): TranscriptState {
  const parsed = parseMessage(message);
  if (!parsed) return state;
  return { ...state, items: upsertParsedMessage(state.items, parsed), streaming: parsed.kind === "assistant" };
}

function endMessage(state: TranscriptState, message: unknown): TranscriptState {
  const parsed = parseMessage(message, false);
  if (!parsed) return state;
  if (parsed.kind === "tool") {
    return {
      ...upsertTool(state, {
        toolCallId: parsed.toolCallId,
        name: parsed.name,
        args: parsed.args,
        output: parsed.output,
        status: parsed.status,
        durationMs: parsed.durationMs,
        diff: parsed.diff,
      }),
      streaming: state.streaming,
    };
  }
  if (parsed.kind === "assistant") {
    const liveIndex = findLastIndex(state.items, (item) => item.kind === "assistant" && item.streaming);
    if (liveIndex >= 0) {
      const items = state.items.slice();
      const live = items[liveIndex];
      items[liveIndex] = { ...parsed, id: live.id, streaming: false };
      return { ...state, items };
    }
  }
  return { ...state, items: upsertParsedMessage(state.items, parsed) };
}

function upsertParsedMessage(items: TranscriptItem[], parsed: TranscriptItem): TranscriptItem[] {
  const without = items.filter((item) => item.id !== parsed.id);
  if (parsed.kind === "user") {
    const last = without[without.length - 1];
    if (last?.kind === "user" && last.text === parsed.text) {
      return [...without.slice(0, -1), { ...parsed, id: last.id, timestamp: last.timestamp }];
    }
  }
  return [...without, parsed];
}

function findLastIndex<T>(items: T[], predicate: (item: T) => boolean): number {
  for (let i = items.length - 1; i >= 0; i--) {
    if (predicate(items[i])) return i;
  }
  return -1;
}

function updateAssistant(state: TranscriptState, update: unknown): TranscriptState {
  if (!isRecord(update)) return state;
  const items = state.items.slice();
  let assistant = [...items].reverse().find((item) => item.kind === "assistant");
  if (!assistant || assistant.kind !== "assistant") {
    assistant = {
      kind: "assistant",
      id: "assistant-live",
      blocks: [],
      streaming: true,
      timestamp: Date.now(),
    };
    items.push(assistant);
  }
  const index = items.lastIndexOf(assistant);
  const blocks = assistant.blocks.slice();
  const type = String(update.type ?? "");
  const contentIndex = typeof update.contentIndex === "number" ? update.contentIndex : Math.max(0, blocks.length - 1);
  if (type === "text_start") setBlock(blocks, contentIndex, { type: "text", text: "" });
  if (type === "thinking_start") setBlock(blocks, contentIndex, { type: "thinking", text: "" });
  if (type === "toolcall_start") {
    setBlock(blocks, contentIndex, {
      type: "toolCall",
      id: String(update.id ?? `call-${contentIndex}`),
      name: String(update.toolName ?? "tool"),
      argumentsText: "",
    });
  }
  if (type === "text_delta" || type === "thinking_delta") {
    const current = blocks[contentIndex];
    const delta = String(update.delta ?? "");
    if (current?.type === "text" && type === "text_delta") {
      blocks[contentIndex] = { type: "text", text: current.text + delta };
    } else if (current?.type === "thinking" && type === "thinking_delta") {
      blocks[contentIndex] = { type: "thinking", text: current.text + delta };
    } else if (type === "text_delta") {
      setBlock(blocks, contentIndex, { type: "text", text: delta });
    } else {
      setBlock(blocks, contentIndex, { type: "thinking", text: delta });
    }
  }
  if (type === "toolcall_delta") {
    const current = blocks[contentIndex];
    const delta = String(update.delta ?? "");
    if (current?.type === "toolCall") {
      blocks[contentIndex] = { ...current, argumentsText: current.argumentsText + delta };
    }
  }
  if (type === "text_end") setBlock(blocks, contentIndex, { type: "text", text: String(update.content ?? "") });
  if (type === "thinking_end") setBlock(blocks, contentIndex, { type: "thinking", text: String(update.content ?? "") });
  if (type === "toolcall_end" && isRecord(update.toolCall)) {
    setBlock(blocks, contentIndex, {
      type: "toolCall",
      id: String(update.toolCall.id ?? update.id ?? `call-${contentIndex}`),
      name: String(update.toolCall.name ?? update.toolName ?? "tool"),
      argumentsText: JSON.stringify(update.toolCall.arguments ?? {}, null, 2),
      arguments: update.toolCall.arguments,
    });
  }
  items[index] = { ...assistant, blocks, streaming: true };
  return { ...state, items, streaming: true };
}

function parseMessage(message: unknown, streaming = false): TranscriptItem | undefined {
  if (!isRecord(message)) return undefined;
  const role = String(message.role ?? "");
  const timestamp = typeof message.timestamp === "number" ? message.timestamp : Date.now();
  if (role === "user") {
    const text = textOf(message.content);
    return {
      kind: "user",
      id: typeof message.id === "string" && message.id ? message.id : idFor("user", timestamp, text),
      text,
      timestamp,
    };
  }
  if (role === "assistant") {
    return {
      kind: "assistant",
      id: idFor("assistant", timestamp, String(message.model ?? "")),
      blocks: blocksOf(message.content),
      streaming,
      model: optionalString(message.model) ?? optionalString(message.responseModel),
      provider: optionalString(message.provider),
      timestamp,
      error: optionalString(message.errorMessage),
    };
  }
  if (role === "toolResult") {
    const toolCallId = String(message.toolCallId ?? "");
    const name = String(message.toolName ?? "tool");
    const output = textOf(message.content);
    const diff = extractDiffFromTool(name, undefined, message);
    return {
      kind: "tool",
      id: `tool-${toolCallId || timestamp}`,
      toolCallId: toolCallId || `tool-${timestamp}`,
      name,
      output,
      status: message.isError ? "error" : "done",
      diff,
      timestamp,
    };
  }
  if (role === "bashExecution") {
    return {
      kind: "tool",
      id: `bash-${timestamp}`,
      toolCallId: `bash-${timestamp}`,
      name: "bash",
      args: { command: message.command },
      output: String(message.output ?? ""),
      status: message.cancelled ? "error" : "done",
      timestamp,
    };
  }
  return undefined;
}

function upsertTool(
  state: TranscriptState,
  tool: {
    toolCallId: string;
    name: string;
    args?: unknown;
    output: string;
    status: "running" | "done" | "error";
    durationMs?: number;
    diff?: FileDiff;
  },
): TranscriptState {
  const id = `tool-${tool.toolCallId}`;
  const existing = state.items.find((item) => item.kind === "tool" && item.toolCallId === tool.toolCallId);
  const next: TranscriptItem = {
    kind: "tool",
    id,
    toolCallId: tool.toolCallId,
    name: tool.name,
    args: tool.args ?? (existing && existing.kind === "tool" ? existing.args : undefined),
    output: tool.output || (existing && existing.kind === "tool" ? existing.output : ""),
    status: tool.status,
    durationMs: tool.durationMs,
    diff: tool.diff ?? (existing && existing.kind === "tool" ? existing.diff : undefined),
    timestamp: existing && existing.kind === "tool" ? existing.timestamp : Date.now(),
  };
  const items = existing ? state.items.map((item) => (item === existing ? next : item)) : [...state.items, next];
  return { ...state, items, diffs: collectDiffs(state.diffs, next.kind === "tool" ? next.diff : undefined), streaming: true };
}

function finishTool(state: TranscriptState, event: AgentWireEvent): TranscriptState {
  const name = String(event.toolName ?? "tool");
  const args = event.args;
  const result = event.result;
  const diff = extractDiffFromTool(name, args, result);
  const output = toolOutput(result);
  return upsertTool(state, {
    toolCallId: String(event.toolCallId ?? ""),
    name,
    args,
    output,
    status: event.isError ? "error" : "done",
    durationMs: typeof event.durationMs === "number" ? event.durationMs : undefined,
    diff,
  });
}

function finalizeStreaming(state: TranscriptState): TranscriptState {
  return {
    ...state,
    items: state.items.map((item) => (item.kind === "assistant" ? { ...item, streaming: false } : item)),
    streaming: false,
  };
}

function appendNotice(state: TranscriptState, text: string, tone: "info" | "warning" | "danger"): TranscriptState {
  if (!text.trim()) return state;
  return {
    ...state,
    items: [
      ...state.items,
      { kind: "notice", id: `notice-${Date.now()}-${state.items.length}`, text, tone, timestamp: Date.now() },
    ],
  };
}

function blocksOf(content: unknown): ContentBlock[] {
  if (!Array.isArray(content)) {
    const text = textOf(content);
    return text ? [{ type: "text", text }] : [];
  }
  const blocks: ContentBlock[] = [];
  for (const part of content) {
    if (!isRecord(part)) continue;
    if (part.type === "text") blocks.push({ type: "text", text: String(part.text ?? "") });
    if (part.type === "thinking") blocks.push({ type: "thinking", text: String(part.thinking ?? part.text ?? "") });
    if (part.type === "toolCall") {
      blocks.push({
        type: "toolCall",
        id: String(part.id ?? blocks.length),
        name: String(part.name ?? "tool"),
        argumentsText: JSON.stringify(part.arguments ?? {}, null, 2),
        arguments: part.arguments,
      });
    }
  }
  return blocks;
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (isRecord(part) && typeof part.text === "string") return part.text;
      return "";
    })
    .filter(Boolean)
    .join("\n");
}

function toolOutput(result: unknown): string {
  if (typeof result === "string") return result;
  if (!isRecord(result)) return "";
  if (typeof result.output === "string") return result.output;
  if (typeof result.text === "string") return result.text;
  const content = result.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return textOf(content);
  if (isRecord(result.details) && typeof result.details.diff === "string") return result.details.diff;
  try {
    return JSON.stringify(result, null, 2);
  } catch {
    return String(result);
  }
}

function setBlock(blocks: ContentBlock[], index: number, block: ContentBlock): void {
  while (blocks.length < index) blocks.push({ type: "text", text: "" });
  blocks[index] = block;
}

function idFor(kind: string, timestamp: number, extra: string): string {
  return `${kind}-${timestamp}-${hash(extra).toString(16)}`;
}

function hash(value: string): number {
  let h = 0;
  for (let i = 0; i < value.length; i++) h = (h * 31 + value.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}
