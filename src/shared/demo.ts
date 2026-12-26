import type { AgentWireEvent } from "./transcript";
import type { FileDiff, ModelInfo, ProjectInfo, ThreadInfo } from "./types";
import { parseUnifiedDiff } from "./diff";

export const DEMO_PROJECT_ID = "demo-pix";

export const DEMO_MODELS: ModelInfo[] = [
  { provider: "demo", id: "pix-mock", name: "pix mock", contextWindow: 128000, reasoning: true },
  { provider: "demo", id: "pix-fast", name: "pix fast", contextWindow: 32000, reasoning: false },
  { provider: "anthropic", id: "claude-sonnet-4", name: "Claude Sonnet 4", contextWindow: 200000, reasoning: true },
  { provider: "openai", id: "gpt-5.4", name: "GPT-5.4", contextWindow: 128000, reasoning: true },
];

const HELLO_PATCH = `diff --git a/src/hello.ts b/src/hello.ts
--- a/src/hello.ts
+++ b/src/hello.ts
@@ -1,3 +1,8 @@
 export function hello(name: string): string {
-  return \`hi \${name}\`;
+  return \`hello, \${name}\`;
+}
+
+export function greet(name: string): string {
+  return hello(name).replace("hello", "hey");
 }
`;

export const DEMO_DIFF: FileDiff = {
  ...parseUnifiedDiff(HELLO_PATCH, "src/hello.ts"),
  tool: "edit",
};

export function demoProject(folderPath: string): ProjectInfo {
  return {
    id: DEMO_PROJECT_ID,
    path: folderPath,
    name: basename(folderPath),
    lastOpened: Date.now(),
  };
}

export function demoThreads(projectId: string): ThreadInfo[] {
  const now = Date.now();
  return [
    {
      id: "demo-thread-greet",
      projectId,
      name: "Add greet helper",
      preview: "Add a greet function to src/hello.ts and show the diff.",
      created: now - 1000 * 60 * 42,
      modified: now - 1000 * 60 * 4,
      messageCount: 6,
      demo: true,
    },
    {
      id: "demo-thread-tests",
      projectId,
      name: "Cover the parser",
      preview: "Write unit tests for the unified-diff parser.",
      created: now - 1000 * 60 * 80,
      modified: now - 1000 * 60 * 50,
      messageCount: 3,
      demo: true,
    },
  ];
}

export function recordedPromptEvents(prompt: string): TimedEvent[] {
  const lower = prompt.toLowerCase();
  if (lower.includes("greet") || lower.includes("hello.ts")) return greetEvents();
  return genericEvents(prompt);
}

export interface TimedEvent {
  delay: number;
  event: AgentWireEvent;
}

function greetEvents(): TimedEvent[] {
  const patch = HELLO_PATCH;
  return [
    { delay: 40, event: { type: "agent_start" } },
    { delay: 80, event: { type: "turn_start" } },
    {
      delay: 120,
      event: {
        type: "message_start",
        message: { role: "assistant", content: [], stopReason: "pending", timestamp: Date.now() },
      },
    },
    { delay: 180, event: { type: "message_update", assistantMessageEvent: { type: "thinking_start", contentIndex: 0 } } },
    ...deltas("thinking_delta", 0, "I'll inspect hello.ts, then add greet next to hello."),
    {
      delay: 40,
      event: {
        type: "message_update",
        assistantMessageEvent: { type: "thinking_end", contentIndex: 0, content: "I'll inspect hello.ts, then add greet next to hello." },
      },
    },
    {
      delay: 80,
      event: {
        type: "message_update",
        assistantMessageEvent: { type: "toolcall_start", contentIndex: 1, id: "call_ls", toolName: "bash" },
      },
    },
    {
      delay: 40,
      event: {
        type: "message_update",
        assistantMessageEvent: {
          type: "toolcall_end",
          contentIndex: 1,
          toolCall: { type: "toolCall", id: "call_ls", name: "bash", arguments: { command: "ls src" } },
        },
      },
    },
    {
      delay: 60,
      event: { type: "tool_execution_start", toolCallId: "call_ls", toolName: "bash", args: { command: "ls src" } },
    },
    {
      delay: 160,
      event: {
        type: "tool_execution_update",
        toolCallId: "call_ls",
        toolName: "bash",
        args: { command: "ls src" },
        partialResult: { content: [{ type: "text", text: "hello.ts\n" }] },
      },
    },
    {
      delay: 80,
      event: {
        type: "tool_execution_end",
        toolCallId: "call_ls",
        toolName: "bash",
        args: { command: "ls src" },
        result: { content: [{ type: "text", text: "hello.ts\nindex.ts\n" }] },
        isError: false,
        durationMs: 42,
      },
    },
    {
      delay: 80,
      event: {
        type: "message_update",
        assistantMessageEvent: { type: "toolcall_start", contentIndex: 2, id: "call_edit", toolName: "edit" },
      },
    },
    {
      delay: 40,
      event: {
        type: "message_update",
        assistantMessageEvent: {
          type: "toolcall_end",
          contentIndex: 2,
          toolCall: {
            type: "toolCall",
            id: "call_edit",
            name: "edit",
            arguments: { path: "src/hello.ts", oldText: "return `hi ${name}`;", newText: "return `hello, ${name}`;" },
          },
        },
      },
    },
    {
      delay: 50,
      event: {
        type: "tool_execution_start",
        toolCallId: "call_edit",
        toolName: "edit",
        args: { path: "src/hello.ts" },
      },
    },
    {
      delay: 220,
      event: {
        type: "tool_execution_end",
        toolCallId: "call_edit",
        toolName: "edit",
        args: { path: "src/hello.ts" },
        result: {
          content: [{ type: "text", text: "Edited src/hello.ts" }],
          details: { path: "src/hello.ts", patch, diff: patch },
        },
        isError: false,
        durationMs: 18,
      },
    },
    { delay: 80, event: { type: "message_update", assistantMessageEvent: { type: "text_start", contentIndex: 3 } } },
    ...deltas(
      "text_delta",
      3,
      "Added `greet` next to `hello` in `src/hello.ts`. The helper reuses `hello` and swaps in a shorter greeting. Diff is in the review panel.",
    ),
    {
      delay: 40,
      event: {
        type: "message_end",
        message: {
          role: "assistant",
          content: [
            { type: "thinking", thinking: "I'll inspect hello.ts, then add greet next to hello." },
            { type: "toolCall", id: "call_ls", name: "bash", arguments: { command: "ls src" } },
            { type: "toolCall", id: "call_edit", name: "edit", arguments: { path: "src/hello.ts" } },
            {
              type: "text",
              text: "Added `greet` next to `hello` in `src/hello.ts`. The helper reuses `hello` and swaps in a shorter greeting. Diff is in the review panel.",
            },
          ],
          model: "pix-mock",
          provider: "demo",
          stopReason: "stop",
          timestamp: Date.now(),
        },
      },
    },
    { delay: 20, event: { type: "turn_end", toolResults: [] } },
    { delay: 20, event: { type: "agent_end", messages: [], willRetry: false } },
    { delay: 20, event: { type: "agent_settled", aborted: false } },
  ];
}

function genericEvents(prompt: string): TimedEvent[] {
  const reply = `I would work through that in this folder using pi's read / bash / edit tools.\n\nYou asked: “${prompt.trim()}”\n\nThis demo stream is offline — configure a provider to let pi edit files for real.`;
  return [
    { delay: 40, event: { type: "agent_start" } },
    {
      delay: 80,
      event: {
        type: "message_start",
        message: { role: "assistant", content: [], stopReason: "pending", timestamp: Date.now() },
      },
    },
    { delay: 40, event: { type: "message_update", assistantMessageEvent: { type: "text_start", contentIndex: 0 } } },
    ...deltas("text_delta", 0, reply),
    {
      delay: 20,
      event: {
        type: "message_end",
        message: {
          role: "assistant",
          content: [{ type: "text", text: reply }],
          model: "pix-mock",
          provider: "demo",
          stopReason: "stop",
          timestamp: Date.now(),
        },
      },
    },
    { delay: 20, event: { type: "agent_settled", aborted: false } },
  ];
}

function deltas(type: "text_delta" | "thinking_delta", contentIndex: number, text: string): TimedEvent[] {
  const chunks = text.match(/.{1,24}/g) ?? [text];
  return chunks.map((delta) => ({
    delay: 28,
    event: { type: "message_update", assistantMessageEvent: { type, contentIndex, delta } },
  }));
}

function basename(folderPath: string): string {
  const parts = folderPath.replace(/[\\/]+$/, "").split(/[\\/]/);
  return parts[parts.length - 1] || folderPath;
}

export async function playTimedEvents(
  events: TimedEvent[],
  emit: (event: AgentWireEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  for (const item of events) {
    if (signal.aborted) {
      emit({ type: "agent_settled", aborted: true });
      return;
    }
    await sleep(item.delay, signal);
    if (signal.aborted) {
      emit({ type: "agent_settled", aborted: true });
      return;
    }
    emit(item.event);
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}
