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

  it("treats a models.json custom provider API key as a credential", async () => {
    const agentDir = join(tmpdir(), `pix-agent-models-${Date.now()}`);
    await mkdir(agentDir, { recursive: true });
    await writeFile(
      join(agentDir, "models.json"),
      `${JSON.stringify({
        providers: {
          acme: {
            name: "Acme",
            baseUrl: "https://api.example.test/v1",
            api: "openai-completions",
            apiKey: "not-a-real-key",
            authHeader: true,
            models: [{ id: "acme-1" }],
          },
        },
      })}\n`,
    );
    const status = inspectCredentials({} as NodeJS.ProcessEnv, agentDir);
    expect(status.ready).toBe(true);
    expect(status.sources.join(" ")).toMatch(/models\.json.*acme/);
    expect(JSON.stringify(status)).not.toContain("not-a-real-key");
    expect(status.guidance[0]).toMatch(/models\.json/);
  });

  it("matches pi models.json apiKey resolution", async () => {
    const agentDir = join(tmpdir(), `pix-agent-models-shapes-${Date.now()}`);
    await mkdir(agentDir, { recursive: true });
    const unsetEnv = "PIX_CRED_TEST_MISSING_MODELS_JSON_KEY";
    delete process.env[unsetEnv];
    await writeFile(
      join(agentDir, "models.json"),
      `${JSON.stringify({
        providers: {
          ollama: { baseUrl: "http://127.0.0.1:11434/v1", api: "openai-completions", apiKey: "ollama" },
          cmd: { baseUrl: "http://127.0.0.1:1/v1", api: "openai-completions", apiKey: "!echo test" },
          missing: { baseUrl: "http://127.0.0.1:1/v1", api: "openai-completions", apiKey: `$${unsetEnv}` },
          nokey: { baseUrl: "http://127.0.0.1:1/v1", api: "openai-completions", authHeader: false },
        },
      })}\n`,
    );
    const status = inspectCredentials({} as NodeJS.ProcessEnv, agentDir);
    expect(status.ready).toBe(true);
    expect(status.sources.join(" ")).toMatch(/ollama/);
    expect(status.sources.join(" ")).toMatch(/cmd/);
    expect(status.sources.join(" ")).not.toMatch(/missing/);
    expect(status.sources.join(" ")).not.toMatch(/nokey/);
  });
});

describe("persist store", () => {
  it("round-trips theme and projects", () => {
    const file = join(tmpdir(), `pix-state-${Date.now()}.json`);
    saveState(file, {
      theme: "dark",
      runMode: "local",
      projects: [{ id: "/tmp/x", path: "/tmp/x", name: "x", lastOpened: 1 }],
    });
    const loaded = loadState(file);
    expect(loaded.theme).toBe("dark");
    expect(loaded.projects[0].name).toBe("x");
  });

  it("loads store files that still contain a permission field", async () => {
    const file = join(tmpdir(), `pix-state-legacy-${Date.now()}.json`);
    await writeFile(
      file,
      `${JSON.stringify({
        theme: "light",
        runMode: "worktree",
        permission: "ask",
        projects: [{ id: "/tmp/x", path: "/tmp/x", name: "x", lastOpened: 1 }],
      })}\n`,
    );
    const loaded = loadState(file);
    expect(loaded.theme).toBe("light");
    expect(loaded.runMode).toBe("worktree");
    expect(loaded.projects[0].name).toBe("x");
    expect(loaded).not.toHaveProperty("permission");
  });
});
