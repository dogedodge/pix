import { type ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AccountProvider, AuthMethod, LoginNotify, LoginPrompt, LoginSession } from "../shared/types";
import { redactUnknown } from "../shared/secrets";

type Pending = {
  resolve: (value: Record<string, unknown>) => void;
  reject: (error: Error) => void;
};

export type AuthListener = (event: { type: string; [key: string]: unknown }) => void;

export class AuthClient {
  private process: ChildProcess | null = null;
  private pending = new Map<string, Pending>();
  private listeners = new Set<AuthListener>();
  private buffer = "";
  private requestId = 0;
  private ready = Promise.resolve();

  onEvent(listener: AuthListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async listProviders(): Promise<AccountProvider[]> {
    const data = await this.send("list");
    const providers = Array.isArray(data.providers) ? data.providers : [];
    return providers.map(asAccount);
  }

  async login(providerId: string, authType: AuthMethod, apiKey?: string): Promise<void> {
    await this.send("login", { providerId, authType, apiKey });
  }

  async logout(providerId: string): Promise<void> {
    await this.send("logout", { providerId });
  }

  async answer(promptId: string, value: string): Promise<void> {
    await this.send("answer", { promptId, value });
  }

  async cancel(): Promise<void> {
    try {
      await this.send("cancel");
    } catch {
      /* ignore */
    }
  }

  async stop(): Promise<void> {
    const child = this.process;
    this.process = null;
    child?.stdin?.end();
    child?.kill("SIGTERM");
  }

  private async send(type: string, extra: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    await this.ensure();
    if (!this.process?.stdin) throw new Error("Login helper is not running");
    const id = `auth_${++this.requestId}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timeout waiting for ${type}`));
      }, type === "login" ? 900_000 : 180_000);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      this.process?.stdin?.write(`${JSON.stringify({ id, type, ...extra })}\n`);
    });
  }

  private async ensure(): Promise<void> {
    if (this.process && this.process.exitCode === null) return;
    this.ready = this.ready.then(() => this.spawn());
    await this.ready;
  }

  private async spawn(): Promise<void> {
    const { bin, args } = helperCommand();
    const child = spawn(bin, args, {
      stdio: ["pipe", "pipe", "pipe"],
      env: process.env,
    });
    this.process = child;
    this.buffer = "";
    const started = new Promise<void>((resolve, reject) => {
      let onReady: AuthListener = () => undefined;
      const timer = setTimeout(() => {
        this.listeners.delete(onReady);
        reject(new Error("Login helper failed to start"));
      }, 15_000);
      onReady = (event) => {
        if (event.type !== "ready") return;
        clearTimeout(timer);
        this.listeners.delete(onReady);
        resolve();
      };
      this.listeners.add(onReady);
      child.once("exit", (code, signal) => {
        if (this.process !== child) return;
        const error = new Error(`Login helper exited (code=${code} signal=${signal})`);
        clearTimeout(timer);
        this.listeners.delete(onReady);
        for (const pending of this.pending.values()) pending.reject(error);
        this.pending.clear();
        this.process = null;
        reject(error);
      });
    });
    child.stdout?.on("data", (chunk: Buffer) => {
      this.buffer += chunk.toString("utf8");
      this.drain();
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      if (text.trim()) this.emit({ type: "stderr", message: redactUnknown(text) });
    });
    try {
      await started;
    } catch (error) {
      if (this.process === child) {
        child.kill("SIGTERM");
        this.process = null;
      }
      throw error;
    }
  }

  private drain(): void {
    let index = this.buffer.indexOf("\n");
    while (index !== -1) {
      let line = this.buffer.slice(0, index);
      this.buffer = this.buffer.slice(index + 1);
      if (line.endsWith("\r")) line = line.slice(0, -1);
      if (line.trim()) this.handle(line);
      index = this.buffer.indexOf("\n");
    }
  }

  private handle(line: string): void {
    let record: Record<string, unknown>;
    try {
      record = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return;
    }
    if (record.type === "response" && typeof record.id === "string" && this.pending.has(record.id)) {
      const pending = this.pending.get(record.id);
      this.pending.delete(record.id);
      if (record.success === false) pending?.reject(new Error(String(record.error ?? "login helper failed")));
      else pending?.resolve((record.data as Record<string, unknown>) ?? {});
      return;
    }
    this.emit(record);
  }

  private emit(record: Record<string, unknown>): void {
    for (const listener of this.listeners) listener(record as { type: string });
  }
}

function helperCommand(): { bin: string; args: string[] } {
  const node = process.env.PIX_NODE_BIN || "node";
  const compiled = join(dirname(fileURLToPath(import.meta.url)), "login-helper.js");
  if (existsSync(compiled)) return { bin: node, args: [compiled] };
  const source = join(process.cwd(), "src/main/login-helper.ts");
  if (existsSync(source)) return { bin: node, args: ["--experimental-strip-types", source] };
  throw new Error("Could not locate pix login helper. Rebuild the app.");
}

function asAccount(value: unknown): AccountProvider {
  const record = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const status = record.status && typeof record.status === "object" ? (record.status as Record<string, unknown>) : {};
  return {
    id: String(record.id ?? ""),
    name: String(record.name ?? record.id ?? ""),
    apiKey: Boolean(record.apiKey),
    apiKeyLogin: Boolean(record.apiKeyLogin),
    apiKeyName: typeof record.apiKeyName === "string" ? record.apiKeyName : undefined,
    oauth: Boolean(record.oauth),
    oauthName: typeof record.oauthName === "string" ? record.oauthName : undefined,
    oauthLabel: typeof record.oauthLabel === "string" ? record.oauthLabel : undefined,
    subscription: Boolean(record.subscription),
    custom: Boolean(record.custom),
    status: {
      configured: Boolean(status.configured),
      source: status.source as AccountProvider["status"]["source"],
      label: typeof status.label === "string" ? status.label : undefined,
    },
    storedType: record.storedType === "oauth" || record.storedType === "api_key" ? record.storedType : undefined,
  };
}

export function asLoginPrompt(value: unknown): LoginPrompt | undefined {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  if (record.type === "select") {
    const options = Array.isArray(record.options)
      ? record.options.flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const option = item as Record<string, unknown>;
          if (typeof option.id !== "string" || typeof option.label !== "string") return [];
          return [
            {
              id: option.id,
              label: option.label,
              ...(typeof option.description === "string" ? { description: option.description } : {}),
            },
          ];
        })
      : [];
    return {
      type: "select",
      message: String(record.message ?? ""),
      options,
      default: typeof record.default === "string" ? record.default : undefined,
    };
  }
  if (record.type === "secret" || record.type === "text" || record.type === "manual_code") {
    return {
      type: record.type,
      message: String(record.message ?? ""),
      placeholder: typeof record.placeholder === "string" ? record.placeholder : undefined,
    };
  }
  return undefined;
}

export function asLoginNotify(value: unknown): LoginNotify | undefined {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  if (record.type === "auth_url" && typeof record.url === "string") {
    return { type: "auth_url", url: record.url, instructions: typeof record.instructions === "string" ? record.instructions : undefined };
  }
  if (record.type === "device_code" && typeof record.userCode === "string" && typeof record.verificationUri === "string") {
    return {
      type: "device_code",
      userCode: record.userCode,
      verificationUri: record.verificationUri,
      openBrowserOnConfirm: record.openBrowserOnConfirm !== false,
      copyCodeOnConfirm: record.copyCodeOnConfirm !== false,
      intervalSeconds: typeof record.intervalSeconds === "number" ? record.intervalSeconds : undefined,
      expiresInSeconds: typeof record.expiresInSeconds === "number" ? record.expiresInSeconds : undefined,
    };
  }
  if (record.type === "info") {
    return {
      type: "info",
      message: String(record.message ?? ""),
      links: Array.isArray(record.links)
        ? record.links.flatMap((item) => {
            if (!item || typeof item !== "object") return [];
            const link = item as Record<string, unknown>;
            if (typeof link.url !== "string") return [];
            return [{ url: link.url, ...(typeof link.label === "string" ? { label: link.label } : {}) }];
          })
        : undefined,
    };
  }
  if (record.type === "progress") return { type: "progress", message: String(record.message ?? "") };
  return undefined;
}

export function emptyLogin(providerId: string, authType: AuthMethod): LoginSession {
  return { providerId, authType, status: "running", events: [] };
}
