import { type ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export interface RpcClientOptions {
  cwd: string;
  cliPath?: string;
  env?: NodeJS.ProcessEnv;
  args?: string[];
}

type Pending = {
  resolve: (value: RpcResponse) => void;
  reject: (error: Error) => void;
};

export interface RpcResponse {
  id?: string;
  type: "response";
  command: string;
  success: boolean;
  data?: unknown;
  error?: string;
}

export type RpcListener = (record: Record<string, unknown>) => void;

export class PiRpcClient {
  private process: ChildProcess | null = null;
  private pending = new Map<string, Pending>();
  private listeners: RpcListener[] = [];
  private requestId = 0;
  private stderr = "";
  private buffer = "";
  private exitError: Error | null = null;

  constructor(private readonly options: RpcClientOptions) {}

  async start(): Promise<void> {
    if (this.process) throw new Error("RPC client already started");
    const cliPath = this.options.cliPath ?? resolvePiCli();
    const args = ["--mode", "rpc", ...(this.options.args ?? [])];
    const child = spawn(process.env.PIX_NODE_BIN || "node", [cliPath, ...args], {
      cwd: this.options.cwd,
      env: { ...process.env, ...this.options.env },
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.process = child;
    child.stderr?.on("data", (chunk: Buffer) => {
      this.stderr += chunk.toString("utf8");
    });
    child.stdout?.on("data", (chunk: Buffer) => {
      this.buffer += chunk.toString("utf8");
      this.drain();
    });
    child.once("exit", (code, signal) => {
      if (this.process !== child) return;
      const error = new Error(`pi RPC exited (code=${code} signal=${signal}). ${this.stderr.slice(-2000)}`);
      this.exitError = error;
      this.rejectAll(error);
    });
    child.once("error", (error) => {
      this.exitError = error;
      this.rejectAll(error);
    });
    await wait(80);
    if (child.exitCode !== null) {
      throw this.exitError ?? new Error(`pi RPC failed to start. ${this.stderr.slice(-2000)}`);
    }
  }

  onRecord(listener: RpcListener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((item) => item !== listener);
    };
  }

  async stop(): Promise<void> {
    const child = this.process;
    if (!child) return;
    try {
      child.stdin?.end();
    } catch {
      /* ignore */
    }
    child.kill("SIGTERM");
    await Promise.race([
      new Promise<void>((resolve) => child.once("exit", () => resolve())),
      wait(1200).then(() => {
        child.kill("SIGKILL");
      }),
    ]);
    this.process = null;
    this.pending.clear();
  }

  getStderr(): string {
    return this.stderr;
  }

  async prompt(message: string, streamingBehavior?: "steer" | "followUp"): Promise<unknown> {
    return this.send({ type: "prompt", message, streamingBehavior });
  }

  async abort(): Promise<void> {
    await this.send({ type: "abort" });
  }

  async newSession(): Promise<unknown> {
    return this.send({ type: "new_session" });
  }

  async switchSession(sessionPath: string): Promise<unknown> {
    return this.send({ type: "switch_session", sessionPath });
  }

  async getState(): Promise<Record<string, unknown>> {
    return (await this.send({ type: "get_state" })) as Record<string, unknown>;
  }

  async getMessages(): Promise<unknown[]> {
    const data = (await this.send({ type: "get_messages" })) as { messages?: unknown[] };
    return data.messages ?? [];
  }

  async getAvailableModels(): Promise<unknown[]> {
    const data = (await this.send({ type: "get_available_models" })) as { models?: unknown[] };
    return data.models ?? [];
  }

  async setModel(provider: string, modelId: string): Promise<unknown> {
    return this.send({ type: "set_model", provider, modelId });
  }

  async setThinkingLevel(level: string): Promise<void> {
    await this.send({ type: "set_thinking_level", level });
  }

  async getAvailableThinkingLevels(): Promise<string[]> {
    const data = (await this.send({ type: "get_available_thinking_levels" })) as { levels?: string[] };
    return data.levels ?? ["off"];
  }

  async getSessionStats(): Promise<Record<string, unknown>> {
    return (await this.send({ type: "get_session_stats" })) as Record<string, unknown>;
  }

  async setSessionName(name: string): Promise<void> {
    await this.send({ type: "set_session_name", name });
  }

  async respondExtension(id: string, body: Record<string, unknown>): Promise<void> {
    this.write({ type: "extension_ui_response", id, ...body });
  }

  private async send(command: Record<string, unknown>): Promise<unknown> {
    if (!this.process?.stdin) throw new Error("pi RPC is not running");
    if (this.exitError) throw this.exitError;
    const id = `pix_${++this.requestId}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timeout waiting for ${String(command.type)}. ${this.stderr.slice(-1500)}`));
      }, 30_000);
      this.pending.set(id, {
        resolve: (response) => {
          clearTimeout(timer);
          if (!response.success) reject(new Error(response.error || `${response.command} failed`));
          else resolve(response.data);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      this.write({ ...command, id });
    });
  }

  private write(record: Record<string, unknown>): void {
    const stdin = this.process?.stdin;
    if (!stdin) throw new Error("pi RPC is not running");
    stdin.write(`${JSON.stringify(record)}\n`);
  }

  private drain(): void {
    let index = this.buffer.indexOf("\n");
    while (index !== -1) {
      let line = this.buffer.slice(0, index);
      this.buffer = this.buffer.slice(index + 1);
      if (line.endsWith("\r")) line = line.slice(0, -1);
      if (line.trim()) this.handleLine(line);
      index = this.buffer.indexOf("\n");
    }
  }

  private handleLine(line: string): void {
    let record: Record<string, unknown>;
    try {
      record = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return;
    }
    if (record.type === "response" && typeof record.id === "string" && this.pending.has(record.id)) {
      const pending = this.pending.get(record.id);
      this.pending.delete(record.id);
      pending?.resolve(record as unknown as RpcResponse);
      return;
    }
    for (const listener of [...this.listeners]) listener(record);
  }

  private rejectAll(error: Error): void {
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
  }
}

export function resolvePiCli(): string {
  if (process.env.PIX_PI_CLI && existsSync(process.env.PIX_PI_CLI)) return process.env.PIX_PI_CLI;
  const found = piCliCandidates().find((item) => existsSync(item));
  if (!found) {
    throw new Error("Could not locate the pi CLI. Install @earendil-works/pi-coding-agent or set PIX_PI_CLI.");
  }
  return found;
}

/** pi 1.11+ does not export ./package.json; use the rpc-entry specifier and sibling CLI files. */
export function piCliCandidates(): string[] {
  const candidates: string[] = [];
  const rpcEntry = fileFromSpecifier("@earendil-works/pi-coding-agent/rpc-entry");
  if (rpcEntry) {
    candidates.push(join(dirname(rpcEntry), "cli.js"), rpcEntry);
  }
  const pkgEntry = fileFromSpecifier("@earendil-works/pi-coding-agent");
  const pkgRoot = pkgEntry ? walkPackageRoot(pkgEntry) : undefined;
  if (pkgRoot) {
    candidates.push(
      join(pkgRoot, "dist/bundle/cli.js"),
      join(pkgRoot, "dist/cli.js"),
      join(pkgRoot, "dist/bundle/rpc-entry.js"),
    );
  }
  const here = dirname(fileURLToPath(import.meta.url));
  for (const root of [join(here, "../.."), join(here, "../../.."), process.cwd()]) {
    candidates.push(
      join(root, "node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js"),
      join(root, "node_modules/@earendil-works/pi-coding-agent/dist/cli.js"),
      join(root, "node_modules/@earendil-works/pi-coding-agent/dist/bundle/rpc-entry.js"),
    );
  }
  return [...new Set(candidates)];
}

function fileFromSpecifier(specifier: string): string | undefined {
  try {
    const resolved = import.meta.resolve(specifier);
    const path = resolved.startsWith("file:") ? fileURLToPath(resolved) : resolved;
    return existsSync(path) ? path : undefined;
  } catch {
    return undefined;
  }
}

function walkPackageRoot(fromFile: string): string | undefined {
  let dir = dirname(fromFile);
  while (true) {
    if (existsSync(join(dir, "package.json"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
