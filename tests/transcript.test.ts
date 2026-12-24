import { describe, expect, it } from "vitest";
import { applyAgentEvent, emptyTranscript, itemsFromMessages } from "../src/shared/transcript";
import { parseUnifiedDiff } from "../src/shared/diff";
import { recordedPromptEvents } from "../src/shared/demo";

describe("transcript reducer", () => {
  it("streams assistant text deltas then replaces with message_end", () => {
    let state = emptyTranscript();
    state = applyAgentEvent(state, { type: "agent_start" });
    state = applyAgentEvent(state, {
      type: "message_start",
      message: { role: "assistant", content: [], stopReason: "pending", timestamp: 1 },
    });
    state = applyAgentEvent(state, {
      type: "message_update",
      assistantMessageEvent: { type: "text_start", contentIndex: 0 },
    });
    state = applyAgentEvent(state, {
      type: "message_update",
      assistantMessageEvent: { type: "text_delta", contentIndex: 0, delta: "Hel" },
    });
    state = applyAgentEvent(state, {
      type: "message_update",
      assistantMessageEvent: { type: "text_delta", contentIndex: 0, delta: "lo" },
    });
    const live = state.items.find((item) => item.kind === "assistant");
    expect(live?.kind === "assistant" && live.blocks[0]).toEqual({ type: "text", text: "Hello" });
    state = applyAgentEvent(state, {
      type: "message_end",
      message: {
        role: "assistant",
        content: [{ type: "text", text: "Hello" }],
        model: "pix-mock",
        timestamp: 1,
      },
    });
    state = applyAgentEvent(state, { type: "agent_settled", aborted: false });
    expect(state.streaming).toBe(false);
    expect(state.items.filter((item) => item.kind === "assistant")).toHaveLength(1);
  });

  it("captures edit diffs from tool_execution_end", () => {
    const patch = `diff --git a/src/hello.ts b/src/hello.ts
--- a/src/hello.ts
+++ b/src/hello.ts
@@ -1,1 +1,2 @@
 export const a = 1
+export const b = 2
`;
    let state = emptyTranscript();
    state = applyAgentEvent(state, {
      type: "tool_execution_start",
      toolCallId: "1",
      toolName: "edit",
      args: { path: "src/hello.ts" },
    });
    state = applyAgentEvent(state, {
      type: "tool_execution_end",
      toolCallId: "1",
      toolName: "edit",
      args: { path: "src/hello.ts" },
      result: { details: { path: "src/hello.ts", patch } },
      isError: false,
      durationMs: 12,
    });
    expect(state.diffs[0]?.path).toBe("src/hello.ts");
    expect(state.diffs[0]?.additions).toBeGreaterThan(0);
    expect(state.items[0]?.kind).toBe("tool");
  });

  it("replays the recorded demo stream into a transcript with a diff", () => {
    let state = emptyTranscript();
    for (const item of recordedPromptEvents("Add greet and a diff")) {
      state = applyAgentEvent(state, item.event);
    }
    expect(state.streaming).toBe(false);
    expect(state.diffs.some((diff) => diff.path.includes("hello.ts"))).toBe(true);
    expect(state.items.some((item) => item.kind === "tool" && item.name === "bash")).toBe(true);
    expect(state.items.some((item) => item.kind === "assistant")).toBe(true);
  });

  it("does not treat a unified-diff parser prompt as the greet demo", () => {
    let state = emptyTranscript();
    for (const item of recordedPromptEvents("Write unit tests for the unified-diff parser.")) {
      state = applyAgentEvent(state, item.event);
    }
    expect(state.diffs).toHaveLength(0);
    expect(state.items.some((item) => item.kind === "assistant")).toBe(true);
  });

  it("collapses an optimistic user bubble with the later RPC copy", () => {
    let state = emptyTranscript();
    state = applyAgentEvent(state, {
      type: "message_start",
      message: { role: "user", content: "当前目录在哪里？", timestamp: 100 },
    });
    state = applyAgentEvent(state, {
      type: "message_end",
      message: { role: "user", content: "当前目录在哪里？", timestamp: 101 },
    });
    state = applyAgentEvent(state, {
      type: "message_start",
      message: { role: "user", content: "当前目录在哪里？", timestamp: 250 },
    });
    expect(state.items.filter((item) => item.kind === "user")).toHaveLength(1);
    expect(state.items[0]).toMatchObject({ kind: "user", text: "当前目录在哪里？" });
  });

  it("keeps two identical user turns when an assistant reply is between them", () => {
    let state = emptyTranscript();
    state = applyAgentEvent(state, {
      type: "message_end",
      message: { role: "user", content: "ping", timestamp: 1 },
    });
    state = applyAgentEvent(state, {
      type: "message_end",
      message: { role: "assistant", content: [{ type: "text", text: "pong" }], timestamp: 2 },
    });
    state = applyAgentEvent(state, {
      type: "message_end",
      message: { role: "user", content: "ping", timestamp: 3 },
    });
    expect(state.items.filter((item) => item.kind === "user")).toHaveLength(2);
  });

  it("hydrates history from get_messages", () => {
    const state = itemsFromMessages([
      { role: "user", content: "Hi", timestamp: 1 },
      { role: "assistant", content: [{ type: "text", text: "Hey" }], timestamp: 2, model: "x" },
    ]);
    expect(state.items).toHaveLength(2);
  });
});

describe("unified diff parser", () => {
  it("counts added and removed lines", () => {
    const diff = parseUnifiedDiff(
      `--- a/a.ts
+++ b/a.ts
@@ -1,2 +1,2 @@
 keep
-old
+new
`,
      "a.ts",
    );
    expect(diff.additions).toBe(1);
    expect(diff.deletions).toBe(1);
    expect(diff.path).toBe("a.ts");
  });
});
