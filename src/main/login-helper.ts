import { ModelRuntime, SettingsManager } from "@earendil-works/pi-coding-agent";

const SECRET_PATTERN = /(sk-[a-z0-9_-]{8,}|ghp_[a-z0-9]{8,}|xox[baprs]-[\w-]{8,}|ya29\.[a-z0-9._-]{8,}|bearer\s+[a-z0-9._-]+)/gi;
const SECRET_KEYS = new Set(["key", "apikey", "access", "refresh", "password", "secret", "token", "authorization", "cookie"]);

function redactUnknown(value: unknown, key?: string): unknown {
  if (key && SECRET_KEYS.has(key.toLowerCase().replaceAll(/[-_]/g, ""))) {
    return typeof value === "string" && (value.startsWith("$") || value.startsWith("!")) ? value : "[redacted]";
  }
  if (typeof value === "string") return value.replace(SECRET_PATTERN, "[redacted]");
  if (Array.isArray(value)) return value.map((item) => redactUnknown(item));
  if (value && typeof value === "object") {
    const next: Record<string, unknown> = {};
    for (const [name, nested] of Object.entries(value as Record<string, unknown>)) {
      next[name] = redactUnknown(nested, name);
    }
    return next;
  }
  return value;
}

type AuthType = "api_key" | "oauth";
type AuthInteraction = Parameters<ModelRuntime["login"]>[2];

interface Incoming {
  id?: string;
  type?: string;
  providerId?: string;
  authType?: AuthType;
  apiKey?: string;
  promptId?: string;
  value?: string;
}

type PendingPrompt = {
  resolve: (value: string) => void;
  reject: (error: Error) => void;
};

let runtime: ModelRuntime | null = null;
let buffer = "";
const prompts = new Map<string, PendingPrompt>();
let promptSeq = 0;
let loginAbort: AbortController | null = null;

function send(record: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify(redactUnknown(record))}\n`);
}

function fail(id: string | undefined, error: unknown): void {
  send({
    id,
    type: "response",
    success: false,
    error: error instanceof Error ? error.message : String(error),
  });
}

async function getRuntime(): Promise<ModelRuntime> {
  if (!runtime) {
    runtime = await ModelRuntime.create({
      refreshOnCreate: false,
      allowModelNetwork: false,
    });
  }
  return runtime;
}

async function listPayload(): Promise<Record<string, unknown>> {
  const rt = await getRuntime();
  await rt.refresh({ allowNetwork: false });
  const stored = await rt.listCredentials();
  const storedById = new Map(stored.map((item) => [item.providerId, item.type]));
  const providers = rt.getProviders().map((provider) => {
    const status = rt.getProviderAuthStatus(provider.id);
    return {
      id: provider.id,
      name: provider.name,
      apiKey: Boolean(provider.auth.apiKey),
      apiKeyLogin: Boolean(provider.auth.apiKey?.login),
      apiKeyName: provider.auth.apiKey?.name,
      oauth: Boolean(provider.auth.oauth),
      oauthName: provider.auth.oauth?.name,
      oauthLabel: provider.auth.oauth?.loginLabel,
      subscription: Boolean(provider.auth.oauth?.isSubscription),
      status,
      storedType: storedById.get(provider.id),
    };
  });
  return { providers };
}

function waitForPrompt(promptId: string, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const onAbort = (): void => {
      prompts.delete(promptId);
      reject(new Error("Login cancelled"));
    };
    if (signal?.aborted) {
      onAbort();
      return;
    }
    prompts.set(promptId, {
      resolve: (value) => {
        signal?.removeEventListener("abort", onAbort);
        resolve(value);
      },
      reject: (error) => {
        signal?.removeEventListener("abort", onAbort);
        reject(error);
      },
    });
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function runLogin(id: string, providerId: string, authType: AuthType, apiKey?: string): Promise<void> {
  const rt = await getRuntime();
  loginAbort?.abort();
  loginAbort = new AbortController();
  let usedPrefill = false;
  const interaction: AuthInteraction = {
    signal: loginAbort.signal,
    prompt: async (prompt) => {
      if (apiKey && prompt.type === "secret" && !usedPrefill) {
        usedPrefill = true;
        return apiKey;
      }
      const promptId = `p${++promptSeq}`;
      send({
        id,
        type: "prompt",
        promptId,
        prompt: {
          type: prompt.type,
          message: prompt.message,
          placeholder: prompt.type === "select" ? undefined : prompt.placeholder,
          options: prompt.type === "select" ? prompt.options : undefined,
          default: prompt.type === "select" ? prompt.default : undefined,
        },
      });
      return waitForPrompt(promptId, prompt.signal ?? loginAbort?.signal);
    },
    notify: (event) => {
      send({ id, type: "notify", event });
      if (event.type === "auth_url") send({ id, type: "open_url", url: event.url });
      if (event.type === "device_code") send({ id, type: "open_url", url: event.verificationUri });
    },
  };
  const settings = SettingsManager.create(process.cwd());
  const credential = await rt.login(providerId, authType, interaction, {
    getDeviceId: () => settings.getOrCreateDeviceId(),
    agentName: "pix",
  });
  send({
    id,
    type: "response",
    success: true,
    data: { type: credential.type, providerId },
  });
}

async function handle(record: Incoming): Promise<void> {
  const id = record.id;
  const type = record.type;
  try {
    if (type === "list") {
      send({ id, type: "response", success: true, data: await listPayload() });
      return;
    }
    if (type === "login") {
      if (!record.providerId || (record.authType !== "api_key" && record.authType !== "oauth")) {
        throw new Error("login requires providerId and authType");
      }
      await runLogin(id ?? "login", record.providerId, record.authType, record.apiKey);
      return;
    }
    if (type === "logout") {
      if (!record.providerId) throw new Error("logout requires providerId");
      const rt = await getRuntime();
      await rt.logout(record.providerId);
      send({ id, type: "response", success: true, data: { providerId: record.providerId } });
      return;
    }
    if (type === "answer") {
      const pending = record.promptId ? prompts.get(record.promptId) : undefined;
      if (!pending) throw new Error("No pending login prompt");
      prompts.delete(record.promptId!);
      pending.resolve(String(record.value ?? ""));
      send({ id, type: "response", success: true, data: { ok: true } });
      return;
    }
    if (type === "cancel") {
      loginAbort?.abort();
      for (const pending of prompts.values()) pending.reject(new Error("Login cancelled"));
      prompts.clear();
      send({ id, type: "response", success: true, data: { cancelled: true } });
      return;
    }
    throw new Error(`Unknown command ${String(type)}`);
  } catch (error) {
    fail(id, error);
  }
}

process.stdin.on("data", (chunk: Buffer) => {
  buffer += chunk.toString("utf8");
  let index = buffer.indexOf("\n");
  while (index !== -1) {
    let line = buffer.slice(0, index);
    buffer = buffer.slice(index + 1);
    if (line.endsWith("\r")) line = line.slice(0, -1);
    if (line.trim()) {
      try {
        void handle(JSON.parse(line) as Incoming);
      } catch (error) {
        fail(undefined, error);
      }
    }
    index = buffer.indexOf("\n");
  }
});

process.stdin.on("end", async () => {
  loginAbort?.abort();
  await runtime?.dispose();
  process.exit(0);
});

send({ type: "ready" });
