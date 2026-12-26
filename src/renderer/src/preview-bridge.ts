import { clampThinkingLevel, thinkingLevelsForDemo } from "../../shared/composer-menus";
import { DEMO_MODELS, demoThreads, playTimedEvents, recordedPromptEvents } from "../../shared/demo";
import { titleFromPreview } from "../../shared/format";
import { emptyPiConfig } from "../../shared/secrets";
import { applyAgentEvent, emptyTranscript } from "../../shared/transcript";
import type {
  AccountProvider,
  AppSnapshot,
  ApprovalRequest,
  AuthMethod,
  ConfigKind,
  ConfigScope,
  CustomProviderForm,
  LoginSession,
  PixBridge,
  PixEvent,
  ProjectInfo,
  ThreadInfo,
} from "../../shared/types";

const folder = "/Users/demo/pix";
const project: ProjectInfo = { id: folder, path: folder, name: "pix", lastOpened: Date.now() };

let theme: AppSnapshot["theme"] = "light";
let runMode: AppSnapshot["runMode"] = "local";
let permission: AppSnapshot["permission"] = "auto";
let thinkingLevel: AppSnapshot["thinkingLevel"] = "medium";
let model = DEMO_MODELS[0];
let thinkingLevels = thinkingLevelsForDemo(model);
let projects = [project];
let threads: ThreadInfo[] = [
  {
    id: "new",
    projectId: project.id,
    name: "New thread",
    preview: "",
    created: Date.now(),
    modified: Date.now(),
    messageCount: 0,
  },
  ...demoThreads(project.id),
];
let selectedProjectId: string | null = project.id;
let selectedThreadId: string | null = "new";
let transcript = emptyTranscript();
let approval: ApprovalRequest | null = null;
const engine: AppSnapshot["engine"] = "demo";
let abort: AbortController | null = null;
const listeners = new Set<(event: PixEvent) => void>();
let login: LoginSession | null = null;
let accounts: AccountProvider[] = demoProviders();
let piConfig = emptyPiConfig("~/.pi/agent", "/Users/demo/pix/.pi");
piConfig.userSettings = {
  defaultProvider: "anthropic",
  defaultModel: "claude-sonnet-4-5",
  defaultThinkingLevel: "medium",
  retry: { enabled: true, maxRetries: 3 },
};
piConfig.userSystem = "You are the pix coding agent.";
piConfig.models = [
  {
    id: "local-llama",
    name: "Local Llama",
    baseUrl: "http://127.0.0.1:8080/v1",
    api: "openai-completions",
    apiKeyPresent: true,
    apiKeyHint: "••••••••",
    models: [{ id: "llama-3", name: "Llama 3" }],
  },
];

function demoProviders(): AccountProvider[] {
  return [
    {
      id: "anthropic",
      name: "Anthropic",
      apiKey: true,
      apiKeyLogin: true,
      apiKeyName: "Anthropic API key",
      oauth: true,
      oauthName: "Claude Pro/Max",
      oauthLabel: "Sign in with Claude",
      subscription: true,
      status: { configured: false },
    },
    {
      id: "openai",
      name: "OpenAI",
      apiKey: true,
      apiKeyLogin: true,
      apiKeyName: "OpenAI API key",
      oauth: true,
      oauthName: "ChatGPT",
      oauthLabel: "Sign in with ChatGPT",
      subscription: true,
      status: { configured: false },
    },
    {
      id: "openai-codex",
      name: "OpenAI Codex",
      apiKey: false,
      apiKeyLogin: false,
      oauth: true,
      oauthName: "ChatGPT",
      oauthLabel: "Sign in with ChatGPT",
      subscription: true,
      status: { configured: false },
    },
    {
      id: "github-copilot",
      name: "GitHub Copilot",
      apiKey: false,
      apiKeyLogin: false,
      oauth: true,
      oauthLabel: "Sign in with GitHub",
      subscription: true,
      status: { configured: false },
    },
    {
      id: "google",
      name: "Google Gemini",
      apiKey: true,
      apiKeyLogin: true,
      apiKeyName: "Gemini API key",
      oauth: true,
      oauthLabel: "Sign in with Google",
      subscription: false,
      status: { configured: false },
    },
    {
      id: "kimi-coding",
      name: "Kimi",
      apiKey: true,
      apiKeyLogin: true,
      oauth: true,
      oauthLabel: "Sign in with Kimi",
      subscription: true,
      status: { configured: false },
    },
    {
      id: "openrouter",
      name: "OpenRouter",
      apiKey: true,
      apiKeyLogin: true,
      apiKeyName: "OpenRouter API key",
      oauth: false,
      subscription: false,
      status: { configured: false },
    },
    {
      id: "local-llama",
      name: "Local Llama",
      apiKey: true,
      apiKeyLogin: true,
      oauth: false,
      subscription: false,
      custom: true,
      status: { configured: true, source: "models_json_key" },
    },
  ];
}

function resolvedTheme(): "light" | "dark" {
  if (theme === "system") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return theme;
}

function snapshot(): AppSnapshot {
  return {
    theme,
    resolvedTheme: resolvedTheme(),
    runMode,
    permission,
    thinkingLevel,
    thinkingLevels,
    models: DEMO_MODELS,
    model,
    projects,
    threads,
    selectedProjectId,
    selectedThreadId,
    items: transcript.items,
    diffs: transcript.diffs,
    streaming: transcript.streaming,
    credentials: {
      ready: false,
      sources: [],
      authFile: "~/.pi/agent/auth.json",
      guidance: [
        "pix did not find a pi provider credential.",
        "Open Settings → 账户 / 模型供应商 and sign in with an API key or OAuth. Credentials are stored in ~/.pi/agent/auth.json.",
        "You can still open a folder and replay a local demo thread without a key.",
      ],
    },
    accounts,
    login,
    piConfig,
    approval,
    stats: { branch: "main", tokens: 12840, contextWindow: 128000, percent: 10, cost: 0 },
    engine,
    statusMessage: "Preview uses the recorded demo engine.",
    error: null,
  };
}

function emit(): void {
  const snap = snapshot();
  for (const listener of listeners) listener({ type: "snapshot", snapshot: snap });
}

function loadDemoThread(id: string): void {
  const prompt =
    id === "demo-thread-greet"
      ? "Add a greet function to src/hello.ts and show the diff."
      : "Write unit tests for the unified-diff parser.";
  transcript = emptyTranscript();
  transcript = applyAgentEvent(transcript, {
    type: "message_start",
    message: { role: "user", content: prompt, timestamp: Date.now() - 20_000 },
  });
  for (const item of recordedPromptEvents(prompt)) {
    transcript = applyAgentEvent(transcript, item.event);
  }
}

function demoLogin(): LoginSession {
  return {
    providerId: "github-copilot",
    authType: "oauth",
    status: "prompt",
    events: [
      { type: "progress", message: "Waiting for GitHub device login…" },
      {
        type: "device_code",
        userCode: "PIX-DEMO",
        verificationUri: "https://github.com/login/device",
      },
      { type: "auth_url", url: "https://github.com/login/device", instructions: "Open this page and enter the code." },
    ],
    prompt: {
      type: "manual_code",
      message: "If the browser redirect never returns, paste the callback URL or code.",
      placeholder: "Callback URL or code",
    },
  };
}

export function createPreviewBridge(): PixBridge {
  const search = new URLSearchParams(window.location.search);
  if (search.get("view") === "thread") {
    selectedThreadId = "demo-thread-greet";
    loadDemoThread("demo-thread-greet");
  }
  if (search.get("theme") === "dark") theme = "dark";
  if (search.get("theme") === "light") theme = "light";
  if (search.get("view") === "login") login = demoLogin();

  return {
    async getSnapshot() {
      return snapshot();
    },
    async openFolder() {
      return project;
    },
    async addFolder(folderPath: string) {
      const next: ProjectInfo = {
        id: folderPath,
        path: folderPath,
        name: folderPath.split("/").filter(Boolean).pop() ?? folderPath,
        lastOpened: Date.now(),
      };
      projects = [next, ...projects.filter((item) => item.id !== next.id)];
      selectedProjectId = next.id;
      emit();
      return next;
    },
    async selectProject(projectId: string) {
      selectedProjectId = projectId;
      emit();
    },
    async newThread() {
      const thread: ThreadInfo = {
        id: `new-${Date.now()}`,
        projectId: selectedProjectId ?? project.id,
        name: "New thread",
        preview: "",
        created: Date.now(),
        modified: Date.now(),
        messageCount: 0,
      };
      threads = [thread, ...threads];
      selectedThreadId = thread.id;
      transcript = emptyTranscript();
      emit();
      return thread;
    },
    async openThread(threadId: string) {
      selectedThreadId = threadId;
      const thread = threads.find((item) => item.id === threadId);
      if (thread?.demo) loadDemoThread(threadId);
      else transcript = emptyTranscript();
      emit();
    },
    async sendPrompt(text: string) {
      const prompt = text.trim();
      if (!prompt) return;
      const thread = threads.find((item) => item.id === selectedThreadId);
      if (thread) {
        thread.preview = prompt;
        thread.name = thread.name === "New thread" ? titleFromPreview(prompt) : thread.name;
        thread.running = true;
      }
      transcript = applyAgentEvent(transcript, {
        type: "message_start",
        message: { role: "user", content: prompt, timestamp: Date.now() },
      });
      abort?.abort();
      abort = new AbortController();
      emit();
      await playTimedEvents(
        recordedPromptEvents(prompt),
        (event) => {
          transcript = applyAgentEvent(transcript, event);
          emit();
        },
        abort.signal,
      );
      if (thread) thread.running = false;
      emit();
    },
    async abort() {
      abort?.abort();
      emit();
    },
    async setModel(provider, modelId) {
      model = DEMO_MODELS.find((item) => item.provider === provider && item.id === modelId) ?? model;
      thinkingLevels = thinkingLevelsForDemo(model);
      thinkingLevel = clampThinkingLevel(thinkingLevel, thinkingLevels);
      emit();
    },
    async setThinkingLevel(level) {
      if (thinkingLevels.includes(level)) thinkingLevel = level;
      emit();
    },
    async setPermission(mode) {
      permission = mode;
      emit();
    },
    async setRunMode(mode) {
      runMode = mode;
      emit();
    },
    async setTheme(next) {
      theme = next;
      emit();
    },
    async respondApproval(id, decision) {
      if (approval?.id === id) approval = null;
      void decision;
      emit();
    },
    async refresh() {
      emit();
    },
    async refreshAccounts() {
      emit();
    },
    async startLogin(providerId: string, authType: AuthMethod) {
      login = {
        providerId,
        authType,
        status: "prompt",
        events: [
          { type: "progress", message: `Starting ${authType} login for ${providerId}…` },
          ...(authType === "oauth"
            ? ([
                {
                  type: "auth_url" as const,
                  url: "https://example.test/oauth",
                  instructions: "Preview cannot complete a real OAuth flow.",
                },
              ] as LoginSession["events"])
            : []),
        ],
        prompt:
          authType === "api_key"
            ? { type: "secret", message: "API key", placeholder: "Paste a key" }
            : { type: "manual_code", message: "Paste the callback URL or code if the redirect fails." },
      };
      emit();
    },
    async answerLogin() {
      if (login) login = { ...login, status: "done", prompt: undefined };
      emit();
    },
    async cancelLogin() {
      if (login) login = { ...login, status: "cancelled", prompt: undefined };
      emit();
    },
    async logoutProvider(providerId: string) {
      accounts = accounts.map((item) =>
        item.id === providerId ? { ...item, status: { configured: false }, storedType: undefined } : item,
      );
      emit();
    },
    async upsertCustomProvider(form: CustomProviderForm) {
      const existing = piConfig.models.find((item) => item.id === form.id);
      const next = {
        id: form.id,
        name: form.name,
        baseUrl: form.baseUrl,
        api: form.api,
        authHeader: form.authHeader,
        apiKeyPresent: Boolean(form.apiKey?.trim()) || Boolean(existing?.apiKeyPresent),
        apiKeyHint: form.apiKey?.trim() ? "••••••••" : existing?.apiKeyHint || "",
        models: form.modelsText
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => ({ id: line.split("|")[0].trim() })),
      };
      piConfig = {
        ...piConfig,
        models: [next, ...piConfig.models.filter((item) => item.id !== form.id)],
      };
      emit();
    },
    async removeCustomProvider(providerId: string) {
      piConfig = { ...piConfig, models: piConfig.models.filter((item) => item.id !== providerId) };
      accounts = accounts.filter((item) => item.id !== providerId);
      emit();
    },
    async patchSetting(scope: ConfigScope, path: string, value: unknown) {
      const key = scope === "user" ? "userSettings" : "projectSettings";
      const current = { ...piConfig[key] };
      current[path.split(".")[0]] = value;
      piConfig = { ...piConfig, [key]: current };
      emit();
    },
    async writeConfigText(kind: Exclude<ConfigKind, "settings" | "models">, scope: ConfigScope, text: string) {
      if (kind === "mcp" && scope === "user") piConfig = { ...piConfig, userMcpText: text };
      if (kind === "mcp" && scope === "project") piConfig = { ...piConfig, projectMcpText: text };
      if (kind === "keybindings") piConfig = { ...piConfig, keybindingsText: text };
      if (kind === "agents") piConfig = { ...piConfig, userAgents: text };
      if (kind === "system" && scope === "user") piConfig = { ...piConfig, userSystem: text };
      if (kind === "system" && scope === "project") piConfig = { ...piConfig, projectSystem: text };
      if (kind === "appendSystem" && scope === "user") piConfig = { ...piConfig, userAppend: text };
      if (kind === "appendSystem" && scope === "project") piConfig = { ...piConfig, projectAppend: text };
      emit();
    },
    async openExternal() {
      /* preview */
    },
    onEvent(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
