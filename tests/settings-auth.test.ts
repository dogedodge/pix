import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { getByPath, setByPath } from "../src/shared/json-path";
import { upsertCustomProvider, validateCustomProvider, viewCustomProviders } from "../src/shared/models-file";
import { maskSecret, redactUnknown } from "../src/shared/secrets";
import { coerceSetting, fieldByPath, validateSetting } from "../src/shared/settings-fields";
import { inspectCredentials } from "../src/shared/credentials";
import { loadPiConfig, patchSetting, saveCustomProvider } from "../src/main/pi-files";

const previousAgentDir = process.env.PI_CODING_AGENT_DIR;

afterEach(() => {
  if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
  else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
});

describe("secrets", () => {
  it("masks stored keys and leaves env/command refs", () => {
    expect(maskSecret("sk-live-not-for-ui")).toEqual({ present: true, hint: "••••••••" });
    expect(maskSecret("$OPENAI_API_KEY")).toEqual({ present: true, hint: "$OPENAI_API_KEY" });
    expect(maskSecret("!op read token")).toEqual({ present: true, hint: "!op read token" });
    expect(JSON.stringify(redactUnknown({ apiKey: "sk-abcdefghijklmnopqrstuvwxyz", note: "ok" }))).not.toContain("sk-");
  });
});

describe("json path", () => {
  it("sets nested keys and preserves siblings", () => {
    const next = setByPath({ retry: { enabled: true, extra: 1 }, keep: true }, "retry.maxRetries", 4);
    expect(getByPath(next, "retry.maxRetries")).toBe(4);
    expect(getByPath(next, "retry.extra")).toBe(1);
    expect(next.keep).toBe(true);
  });

  it("deletes a path when value is undefined", () => {
    const next = setByPath({ retry: { enabled: true, maxRetries: 2 } }, "retry.enabled", undefined);
    expect(getByPath(next, "retry.enabled")).toBeUndefined();
    expect(getByPath(next, "retry.maxRetries")).toBe(2);
  });
});

describe("settings fields", () => {
  it("validates and coerces known fields", () => {
    expect(validateSetting("retry.maxRetries", 3)).toBeUndefined();
    expect(validateSetting("retry.maxRetries", "nope")).toBe("Expected a number");
    expect(validateSetting("unknown.path", true)).toBe("Unknown setting");
    const field = fieldByPath("defaultTools");
    expect(field).toBeTruthy();
    expect(coerceSetting(field!, "read, bash, +grep")).toEqual(["read", "bash", "+grep"]);
  });
});

describe("custom providers", () => {
  it("upserts without dropping unknown fields or blank keys", () => {
    const file = upsertCustomProvider(
      {
        providers: {
          local: { name: "Local", baseUrl: "http://127.0.0.1:1/v1", apiKey: "keep-me", extra: { nested: true } },
        },
      },
      {
        id: "local",
        name: "Local Llama",
        baseUrl: "http://127.0.0.1:8080/v1",
        api: "openai-completions",
        modelsText: "llama-3 | Llama 3",
      },
    );
    const provider = file.providers?.local as Record<string, unknown>;
    expect(provider.apiKey).toBe("keep-me");
    expect(provider.extra).toEqual({ nested: true });
    expect(provider.baseUrl).toBe("http://127.0.0.1:8080/v1");
    const view = viewCustomProviders(file);
    expect(view[0].apiKeyHint).toBe("••••••••");
    expect(view[0].apiKeyHint).not.toContain("keep-me");
  });

  it("rejects a bad provider id", () => {
    expect(
      validateCustomProvider({
        id: "1bad",
        name: "x",
        baseUrl: "https://api.example.test/v1",
        api: "openai-completions",
        modelsText: "m",
      }),
    ).toMatch(/id/i);
  });
});

describe("pi files", () => {
  it("patches user settings and custom models while preserving unknown keys", () => {
    const agentDir = mkdtempSync(join(tmpdir(), "pix-agent-"));
    const project = mkdtempSync(join(tmpdir(), "pix-proj-"));
    process.env.PI_CODING_AGENT_DIR = agentDir;
    mkdirSync(join(project, ".pi"), { recursive: true });
    writeFileSync(
      join(agentDir, "settings.json"),
      `${JSON.stringify({ $schema: "https://pi.dev/schemas/settings.schema.json", mystery: { keep: true } }, null, 2)}\n`,
    );
    patchSetting(project, "user", "retry.maxRetries", 5);
    saveCustomProvider({
      id: "acme",
      name: "Acme",
      baseUrl: "https://api.example.test/v1",
      api: "openai-completions",
      apiKey: "not-a-real-key",
      modelsText: "acme-1",
    });
    const snap = loadPiConfig(project);
    expect(snap.userSettings.retry).toEqual({ maxRetries: 5 });
    expect(snap.userSettings.mystery).toEqual({ keep: true });
    expect(snap.models[0].apiKeyHint).toBe("••••••••");
    const raw = readFileSync(join(agentDir, "models.json"), "utf8");
    expect(raw).toContain("not-a-real-key");
    expect(JSON.stringify(snap.models)).not.toContain("not-a-real-key");
  });
});

describe("credentials guidance", () => {
  it("points at the in-app accounts page", () => {
    const status = inspectCredentials({} as NodeJS.ProcessEnv, join(tmpdir(), "missing-agent"));
    expect(status.ready).toBe(false);
    expect(status.guidance.join(" ")).toMatch(/账户/);
    expect(status.guidance.join(" ")).not.toMatch(/`\/login`/);
  });
});

describe("login helper", () => {
  it("lists pi providers without printing secrets", async () => {
    const child = spawn(process.execPath, ["--experimental-strip-types", "src/main/login-helper.ts"], {
      cwd: process.cwd(),
      stdio: ["pipe", "pipe", "pipe"],
    });
    const lines: string[] = [];
    const stderr: string[] = [];
    child.stderr?.on("data", (chunk: Buffer) => stderr.push(chunk.toString("utf8")));
    const listed = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill("SIGTERM");
        reject(new Error(`login helper timed out: ${stderr.join("")}`));
      }, 25_000);
      let buffer = "";
      child.stdout?.on("data", (chunk: Buffer) => {
        buffer += chunk.toString("utf8");
        let index = buffer.indexOf("\n");
        while (index !== -1) {
          const line = buffer.slice(0, index);
          buffer = buffer.slice(index + 1);
          if (line.trim()) {
            lines.push(line);
            const record = JSON.parse(line) as Record<string, unknown>;
            if (record.type === "ready") child.stdin?.write(`${JSON.stringify({ id: "1", type: "list" })}\n`);
            if (record.type === "response" && record.id === "1") {
              clearTimeout(timer);
              resolve(record);
            }
          }
          index = buffer.indexOf("\n");
        }
      });
      child.once("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`helper exited ${code}: ${stderr.join("")}`));
      });
    });
    child.kill("SIGTERM");
    expect(listed.success).toBe(true);
    const data = listed.data as { providers: Array<{ id: string }> };
    expect(data.providers.some((item) => item.id === "anthropic")).toBe(true);
    expect(data.providers.some((item) => item.id === "openai-codex")).toBe(true);
    expect(lines.join("\n")).not.toMatch(/sk-[a-zA-Z0-9]{8,}/);
  }, 30_000);
});
