import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { encodeSessionDir, listAllSessions, listSessionsForCwd, sessionToThread } from "../src/shared/session-index";
import { inspectCredentials } from "../src/shared/credentials";
import { loadState, saveState } from "../src/main/store";

describe("session index", () => {
  it("lists jsonl sessions grouped by cwd", async () => {
    const root = join(tmpdir(), `pix-sessions-${Date.now()}`);
    const cwd = "/tmp/demo-app";
    const dir = encodeSessionDir(cwd, root);
    await mkdir(dir, { recursive: true });
    const file = join(dir, "2026-01-01T00-00-00-000Z_abc.jsonl");
    await writeFile(
      file,
      `${JSON.stringify({ type: "session", version: 3, id: "abc", timestamp: "2026-01-01T00:00:00.000Z", cwd })}\n${JSON.stringify({
        type: "message",
        id: "1",
        message: { role: "user", content: "Fix the parser", timestamp: 1 },
      })}\n${JSON.stringify({ type: "session_info", name: "Parser thread" })}\n`,
    );
    const sessions = await listSessionsForCwd(cwd, root);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].firstMessage).toBe("Fix the parser");
    expect(sessions[0].name).toBe("Parser thread");
    const thread = sessionToThread(sessions[0], cwd);
    expect(thread.name).toBe("Parser thread");
    const all = await listAllSessions(root);
    expect(all).toHaveLength(1);
  });
});

describe("credentials", () => {
  it("reports env keys without leaking values", () => {
    const status = inspectCredentials({ OPENAI_API_KEY: "sk-test" } as NodeJS.ProcessEnv, join(tmpdir(), "missing-agent"));
    expect(status.ready).toBe(true);
    expect(status.sources[0]).toContain("OPENAI_API_KEY");
    expect(JSON.stringify(status)).not.toContain("sk-test");
  });

  it("guides when nothing is configured", () => {
    const status = inspectCredentials({} as NodeJS.ProcessEnv, join(tmpdir(), "missing-agent"));
    expect(status.ready).toBe(false);
    expect(status.guidance.join(" ")).toMatch(/账户 \/ 模型供应商/);
    expect(status.guidance.join(" ")).not.toMatch(/\bpi\b.*\/login/);
  });
});

describe("persist store", () => {
  it("round-trips theme and projects", () => {
    const file = join(tmpdir(), `pix-state-${Date.now()}.json`);
    saveState(file, {
      theme: "dark",
      runMode: "local",
      permission: "ask",
      projects: [{ id: "/tmp/x", path: "/tmp/x", name: "x", lastOpened: 1 }],
    });
    const loaded = loadState(file);
    expect(loaded.theme).toBe("dark");
    expect(loaded.permission).toBe("ask");
    expect(loaded.projects[0].name).toBe("x");
  });
});
