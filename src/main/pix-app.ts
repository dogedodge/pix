import { basename } from "node:path";
import { inspectCredentials } from "../shared/credentials";
import { DEMO_MODELS, DEMO_PROJECT_ID, demoThreads, playTimedEvents, recordedPromptEvents } from "../shared/demo";
import {
  clampThinkingLevel,
  isThinkingLevel,
  parseThinkingLevels,
  thinkingLevelsForDemo,
} from "../shared/composer-menus";
import { titleFromPreview } from "../shared/format";
import { validateCustomProvider } from "../shared/models-file";
import { emptyPiConfig } from "../shared/secrets";
import { getAgentDir, listSessionsForCwd, sessionToThread } from "../shared/session-index";
import { applyAgentEvent, emptyTranscript, itemsFromMessages, type AgentWireEvent, type TranscriptState } from "../shared/transcript";
import type {
  AccountProvider,
  AppSnapshot,
  ApprovalRequest,
  AuthMethod,
  ConfigKind,
  ConfigScope,
  CustomProviderForm,
  LoginSession,
  ModelInfo,
  PermissionMode,
  PiConfigSnapshot,
  PixEvent,
  ProjectInfo,
  RunMode,
  SessionStatsSnapshot,
  ThemePreference,
  ThinkingLevel,
  ThreadInfo,
} from "../shared/types";
import { asLoginNotify, asLoginPrompt, AuthClient, emptyLogin } from "./auth-client";
import { gitBranch } from "./git";
import { deleteCustomProvider, loadPiConfig, patchSetting, saveCustomProvider, writeConfigText } from "./pi-files";
import { PiRpcClient } from "./rpc-client";
import type { PersistedState } from "./store";

export interface PixAppOptions {
  persist: PersistedState;
  save: (state: PersistedState) => void;
  pickFolder: () => Promise<string | undefined>;
  systemTheme: () => "light" | "dark";
  defaultFolder: string;
  forceDemo?: boolean;
  openExternal?: (url: string) => Promise<void>;
}

export class PixApp {
  private listeners = new Set<(event: PixEvent) => void>();
  private persist: PersistedState;
  private theme: ThemePreference;
  private runMode: RunMode;
  private permission: PermissionMode;
  private thinkingLevel: ThinkingLevel = "medium";
  private thinkingLevels: ThinkingLevel[] = ["off", "minimal", "low", "medium", "high"];
  private projects: ProjectInfo[];
  private threads: ThreadInfo[] = [];
  private selectedProjectId: string | null = null;
  private selectedThreadId: string | null = null;
  private transcript: TranscriptState = emptyTranscript();
  private models: ModelInfo[] = DEMO_MODELS;
  private model?: ModelInfo;
  private rpc: PiRpcClient | null = null;
  private unsubRpc?: () => void;
  private demoAbort?: AbortController;
  private approval: ApprovalRequest | null = null;
  private approvalWaiter?: (allow: boolean) => void;
  private engine: "pi-rpc" | "demo" = "demo";
  private stats: SessionStatsSnapshot = {};
  private error: string | null = null;
  private statusMessage?: string;
  private starting = Promise.resolve();
  private accounts: AccountProvider[] = [];
  private login: LoginSession | null = null;
  private pendingPromptId: string | null = null;
  private piConfig: PiConfigSnapshot = emptyPiConfig(getAgentDir(), null);
  private auth = new AuthClient();
  private authUnsub?: () => void;

  constructor(private readonly options: PixAppOptions) {
    this.persist = options.persist;
    this.theme = options.persist.theme;
    this.runMode = options.persist.runMode;
    this.permission = options.persist.permission;
    this.projects = options.persist.projects.slice();
    this.authUnsub = this.auth.onEvent((event) => this.onAuthEvent(event));
  }

  async boot(): Promise<void> {
    if (!this.projects.length) {
      this.projects = [
        {
          id: this.options.defaultFolder,
          path: this.options.defaultFolder,
          name: basename(this.options.defaultFolder),
          lastOpened: Date.now(),
        },
      ];
    }
    const last = this.projects.find((item) => item.id === this.persist.lastProjectId) ?? this.projects[0];
    this.piConfig = loadPiConfig(last.path);
    await this.refreshAccounts();
    await this.selectProject(last.id, true);
  }

  subscribe(listener: (event: PixEvent) => void): () => void {
    this.listeners.add(listener);
    listener({ type: "snapshot", snapshot: this.snapshot() });
    return () => this.listeners.delete(listener);
  }

  snapshot(): AppSnapshot {
    const credentials = inspectCredentials();
    return {
      theme: this.theme,
      resolvedTheme: this.theme === "system" ? this.options.systemTheme() : this.theme,
      runMode: this.runMode,
      permission: this.permission,
      thinkingLevel: this.thinkingLevel,
      thinkingLevels: this.thinkingLevels,
      models: this.models,
      model: this.model,
      projects: this.projects,
      threads: this.threads,
      selectedProjectId: this.selectedProjectId,
      selectedThreadId: this.selectedThreadId,
      items: this.transcript.items,
      diffs: this.transcript.diffs,
      streaming: this.transcript.streaming,
      credentials,
      accounts: this.accounts,
      login: this.login,
      piConfig: this.piConfig,
      approval: this.approval,
      stats: this.stats,
      engine: this.engine,
      statusMessage: this.statusMessage,
      error: this.error,
    };
  }

  async openFolder(): Promise<ProjectInfo | null> {
    const folder = await this.options.pickFolder();
    if (!folder) return null;
    return this.addFolder(folder);
  }

  async addFolder(folderPath: string): Promise<ProjectInfo> {
    const existing = this.projects.find((item) => item.path === folderPath);
    const project: ProjectInfo = existing ?? {
      id: folderPath,
      path: folderPath,
      name: basename(folderPath),
      lastOpened: Date.now(),
    };
    project.lastOpened = Date.now();
    this.projects = [project, ...this.projects.filter((item) => item.id !== project.id)];
    this.flush();
    await this.selectProject(project.id);
    return project;
  }

  async selectProject(projectId: string, fromBoot = false): Promise<void> {
    const project = this.projects.find((item) => item.id === projectId);
    if (!project) return;
    this.selectedProjectId = project.id;
    this.persist.lastProjectId = project.id;
    this.flush();
    await this.restartEngine(project, fromBoot);
  }

  async newThread(): Promise<ThreadInfo> {
    const project = this.currentProject();
    const thread: ThreadInfo = {
      id: `local-${Date.now()}`,
      projectId: project.id,
      name: "New thread",
      preview: "",
      created: Date.now(),
      modified: Date.now(),
      messageCount: 0,
    };
    this.threads = [thread, ...this.threads];
    this.selectedThreadId = thread.id;
    this.transcript = emptyTranscript();
    this.error = null;
    if (this.engine === "pi-rpc" && this.rpc) {
      try {
        await this.rpc.newSession();
        const state = await this.rpc.getState();
        if (typeof state.sessionFile === "string") thread.path = state.sessionFile;
      } catch (error) {
        this.error = errorMessage(error);
      }
    }
    this.emitSnapshot();
    return thread;
  }

  async openThread(threadId: string): Promise<void> {
    const thread = this.threads.find((item) => item.id === threadId);
    if (!thread) return;
    this.selectedThreadId = thread.id;
    this.transcript = emptyTranscript();
    this.error = null;
    if (this.engine === "pi-rpc" && this.rpc && thread.path) {
      try {
        await this.rpc.switchSession(thread.path);
        const messages = await this.rpc.getMessages();
        this.transcript = itemsFromMessages(messages);
        await this.refreshStats();
      } catch (error) {
        this.error = errorMessage(error);
      }
    } else if (thread.demo) {
      const prompt = thread.preview || thread.name;
      this.transcript = replayInstant(prompt, recordedPromptEvents(prompt));
    }
    this.emitSnapshot();
  }

  async sendPrompt(text: string, options?: { streamingBehavior?: "steer" | "followUp" }): Promise<void> {
    const prompt = text.trim();
    if (!prompt) return;
    const thread = this.ensureThread(prompt);
    const timestamp = Date.now();
    this.transcript = applyAgentEvent(this.transcript, {
      type: "message_start",
      message: { role: "user", content: prompt, timestamp },
    });
    thread.preview = prompt;
    thread.name = thread.name === "New thread" ? titleFromPreview(prompt) : thread.name;
    thread.modified = Date.now();
    thread.messageCount += 1;
    thread.running = true;
    this.emitItems();

    if (this.engine === "pi-rpc" && this.rpc) {
      try {
        await this.rpc.prompt(prompt, options?.streamingBehavior);
        if (this.permission === "ask") {
          this.statusMessage = "Ask mode is visual in the live engine: pi runs tools unless an ask extension is loaded.";
        }
      } catch (error) {
        thread.running = false;
        this.error = errorMessage(error);
        this.transcript = applyAgentEvent(this.transcript, {
          type: "message_start",
          message: {
            role: "assistant",
            content: [{ type: "text", text: this.explainEngineError(error) }],
            timestamp: Date.now(),
            model: this.model?.id,
          },
        });
        this.emitSnapshot();
      }
      return;
    }

    await this.runDemo(prompt);
  }

  async abort(): Promise<void> {
    this.demoAbort?.abort();
    if (this.rpc) {
      try {
        await this.rpc.abort();
      } catch {
        /* ignore */
      }
    }
    this.approvalWaiter?.(false);
    this.approval = null;
    this.markIdle();
    this.emitSnapshot();
  }

  async setModel(provider: string, modelId: string): Promise<void> {
    this.model = this.models.find((item) => item.provider === provider && item.id === modelId) ?? {
      provider,
      id: modelId,
    };
    if (this.rpc) {
      try {
        await this.rpc.setModel(provider, modelId);
      } catch (error) {
        this.error = errorMessage(error);
      }
    }
    await this.refreshThinking();
    this.emitSnapshot();
  }

  async setThinkingLevel(level: ThinkingLevel): Promise<void> {
    if (this.rpc) {
      try {
        await this.rpc.setThinkingLevel(level);
      } catch (error) {
        this.error = errorMessage(error);
      }
      await this.refreshThinking();
    } else if (this.thinkingLevels.includes(level)) {
      this.thinkingLevel = level;
    }
    this.emitSnapshot();
  }

  async setPermission(mode: PermissionMode): Promise<void> {
    this.permission = mode;
    this.persist.permission = mode;
    this.flush();
    this.emitSnapshot();
  }

  async setRunMode(mode: RunMode): Promise<void> {
    this.runMode = mode;
    this.persist.runMode = mode;
    this.flush();
    if (mode === "worktree") {
      this.statusMessage = "Worktree isolation is stubbed in this MVP. Threads still run in the project folder.";
    } else {
      this.statusMessage = undefined;
    }
    this.emitSnapshot();
  }

  async setTheme(theme: ThemePreference): Promise<void> {
    this.theme = theme;
    this.persist.theme = theme;
    this.flush();
    this.emitSnapshot();
  }

  async respondApproval(id: string, decision: "allow" | "deny"): Promise<void> {
    if (this.approval?.id !== id) return;
    const allow = decision === "allow";
    if (this.rpc && this.approval.id.startsWith("ext-")) {
      await this.rpc.respondExtension(this.approval.id.slice(4), { confirmed: allow });
    }
    this.approvalWaiter?.(allow);
    this.approval = null;
    this.approvalWaiter = undefined;
    this.emitSnapshot();
  }

  async refresh(): Promise<void> {
    const project = this.currentProject();
    await this.reloadThreads(project);
    if (this.rpc) await this.refreshStats();
    await this.refreshAccounts();
    this.piConfig = loadPiConfig(project.path);
    this.emitSnapshot();
  }

  async refreshAccounts(): Promise<void> {
    try {
      this.accounts = await this.auth.listProviders();
    } catch (error) {
      this.accounts = [];
      this.statusMessage = `Could not list providers: ${errorMessage(error)}`;
    }
    const listed = new Set(this.accounts.map((item) => item.id));
    for (const custom of this.piConfig.models) {
      if (listed.has(custom.id)) continue;
      this.accounts.push({
        id: custom.id,
        name: custom.name ?? custom.id,
        apiKey: true,
        apiKeyLogin: true,
        oauth: false,
        subscription: false,
        custom: true,
        status: {
          configured: custom.apiKeyPresent,
          source: custom.apiKeyPresent ? "models_json_key" : undefined,
        },
      });
    }
    const customIds = new Set(this.piConfig.models.map((item) => item.id));
    this.accounts = this.accounts.map((item) => (customIds.has(item.id) ? { ...item, custom: true } : item));
    this.emitSnapshot();
  }

  async startLogin(providerId: string, authType: AuthMethod, apiKey?: string): Promise<void> {
    this.login = emptyLogin(providerId, authType);
    this.pendingPromptId = null;
    this.emitSnapshot();
    try {
      await this.auth.login(providerId, authType, apiKey?.trim() || undefined);
      if (this.login) this.login = { ...this.login, status: "done", prompt: undefined };
      await this.afterCredentialChange();
    } catch (error) {
      const message = errorMessage(error);
      if (this.login) {
        this.login = {
          ...this.login,
          status: /cancel/i.test(message) ? "cancelled" : "error",
          error: /cancel/i.test(message) ? undefined : message,
          prompt: undefined,
        };
      }
      this.emitSnapshot();
      if (!/cancel/i.test(message)) throw error;
    }
  }

  async answerLogin(value: string): Promise<void> {
    if (!this.pendingPromptId) throw new Error("No login prompt is waiting");
    const promptId = this.pendingPromptId;
    this.pendingPromptId = null;
    if (this.login) this.login = { ...this.login, status: "running", prompt: undefined };
    this.emitSnapshot();
    await this.auth.answer(promptId, value);
  }

  async cancelLogin(): Promise<void> {
    await this.auth.cancel();
    if (this.login) this.login = { ...this.login, status: "cancelled", prompt: undefined };
    this.pendingPromptId = null;
    this.emitSnapshot();
  }

  async logoutProvider(providerId: string): Promise<void> {
    await this.auth.logout(providerId);
    await this.afterCredentialChange();
  }

  async upsertCustomProvider(form: CustomProviderForm): Promise<void> {
    const error = validateCustomProvider(form);
    if (error) throw new Error(error);
    saveCustomProvider(form);
    await this.afterCredentialChange();
  }

  async removeCustomProvider(providerId: string): Promise<void> {
    deleteCustomProvider(providerId);
    await this.afterCredentialChange();
  }

  async patchSetting(scope: ConfigScope, path: string, value: unknown): Promise<void> {
    patchSetting(this.currentProject().path, scope, path, value);
    await this.afterConfigChange();
  }

  async writeConfigText(
    kind: Exclude<ConfigKind, "settings" | "models">,
    scope: ConfigScope,
    text: string,
  ): Promise<void> {
    writeConfigText(this.currentProject().path, kind, scope, text);
    await this.afterConfigChange();
  }

  async dispose(): Promise<void> {
    this.demoAbort?.abort();
    this.unsubRpc?.();
    this.authUnsub?.();
    await this.auth.cancel().catch(() => undefined);
    await this.auth.stop();
    await this.rpc?.stop();
  }

  private async restartEngine(project: ProjectInfo, fromBoot = false, keepSession = false): Promise<void> {
    this.starting = this.starting.then(() => this.restartEngineNow(project, fromBoot, keepSession));
    await this.starting;
  }

  private async restartEngineNow(project: ProjectInfo, fromBoot: boolean, keepSession: boolean): Promise<void> {
    this.unsubRpc?.();
    await this.rpc?.stop();
    this.rpc = null;
    this.transcript = emptyTranscript();
    this.error = null;
    const credentials = inspectCredentials();
    const preferDemo = this.options.forceDemo || process.env.PIX_DEMO === "1" || !credentials.ready;
    this.engine = preferDemo ? "demo" : "pi-rpc";
    this.statusMessage = preferDemo
      ? credentials.ready
        ? "Demo engine (PIX_DEMO=1)."
        : "No provider credentials — demo engine is active."
      : undefined;

    if (this.engine === "pi-rpc") {
      try {
        const client = new PiRpcClient({ cwd: project.path });
        await client.start();
        this.rpc = client;
        this.unsubRpc = client.onRecord((record) => this.onRpcRecord(record));
        await this.hydrateFromRpc();
      } catch (error) {
        this.engine = "demo";
        this.error = `Could not start pi RPC (${errorMessage(error)}). Falling back to the demo engine.`;
        this.models = DEMO_MODELS;
        this.model = DEMO_MODELS[0];
      }
    } else {
      this.models = DEMO_MODELS;
      this.model = DEMO_MODELS[0];
    }

    const previousThread = this.selectedThreadId;
    const previousTranscript = this.transcript;
    await this.reloadThreads(project);
    if (keepSession) {
      this.selectedThreadId = previousThread;
      this.transcript = previousTranscript;
    } else if (fromBoot && this.threads[0]) {
      this.selectedThreadId = this.threads[0].id;
      if (this.engine === "demo") {
        this.selectedThreadId = null;
        this.transcript = emptyTranscript();
      }
    } else {
      await this.newThread();
    }
    this.stats.branch = await gitBranch(project.path);
    await this.refreshThinking();
    this.emitSnapshot();
  }

  private async hydrateFromRpc(): Promise<void> {
    if (!this.rpc) return;
    try {
      const models = await this.rpc.getAvailableModels();
      this.models = models.map(asModel).filter((item): item is ModelInfo => Boolean(item));
      if (!this.models.length) this.models = DEMO_MODELS;
      const state = await this.rpc.getState();
      if (state.model && typeof state.model === "object") this.model = asModel(state.model) ?? this.models[0];
      else this.model = this.models[0];
      await this.refreshThinking();
      await this.refreshStats();
    } catch (error) {
      this.error = errorMessage(error);
      this.models = DEMO_MODELS;
      this.model = DEMO_MODELS[0];
      this.thinkingLevels = thinkingLevelsForDemo(this.model);
      this.thinkingLevel = clampThinkingLevel(this.thinkingLevel, this.thinkingLevels);
    }
  }

  private async refreshThinking(): Promise<void> {
    if (this.engine !== "pi-rpc" || !this.rpc) {
      this.thinkingLevels = thinkingLevelsForDemo(this.model);
      this.thinkingLevel = clampThinkingLevel(this.thinkingLevel, this.thinkingLevels);
      return;
    }
    try {
      this.thinkingLevels = parseThinkingLevels(await this.rpc.getAvailableThinkingLevels());
      const state = await this.rpc.getState();
      if (isThinkingLevel(state.thinkingLevel)) this.thinkingLevel = state.thinkingLevel;
    } catch {
      this.thinkingLevels = thinkingLevelsForDemo(this.model);
    }
  }

  private async reloadThreads(project: ProjectInfo): Promise<void> {
    if (this.engine === "demo") {
      this.threads = demoThreads(project.id === DEMO_PROJECT_ID ? DEMO_PROJECT_ID : project.id).map((thread) => ({
        ...thread,
        projectId: project.id,
      }));
      return;
    }
    try {
      const sessions = await listSessionsForCwd(project.path);
      this.threads = sessions.map((session) => sessionToThread(session, project.id));
    } catch {
      this.threads = [];
    }
  }

  private async refreshStats(): Promise<void> {
    if (!this.rpc) return;
    try {
      const stats = await this.rpc.getSessionStats();
      const usage = asRecord(stats.contextUsage);
      this.stats = {
        tokens: typeof usage?.tokens === "number" ? usage.tokens : undefined,
        contextWindow: typeof usage?.contextWindow === "number" ? usage.contextWindow : undefined,
        percent: typeof usage?.percent === "number" ? usage.percent : null,
        cost: typeof stats.cost === "number" ? stats.cost : undefined,
        branch: this.stats.branch,
      };
    } catch {
      /* ignore */
    }
  }

  private onRpcRecord(record: Record<string, unknown>): void {
    if (record.type === "extension_ui_request") {
      const method = String(record.method ?? "");
      if (method === "confirm" || method === "select") {
        this.approval = {
          id: `ext-${String(record.id ?? Date.now())}`,
          title: String(record.title ?? "Permission needed"),
          message: String(record.message ?? "Allow this tool call?"),
          toolName: String(record.method),
        };
        this.emitSnapshot();
      }
      return;
    }
    this.transcript = applyAgentEvent(this.transcript, record as AgentWireEvent);
    if (record.type === "agent_settled") {
      this.markIdle();
      void this.refreshStats();
      void this.reloadThreads(this.currentProject());
    }
    this.emitItems();
  }

  private async runDemo(prompt: string): Promise<void> {
    this.demoAbort?.abort();
    const controller = new AbortController();
    this.demoAbort = controller;
    const events = recordedPromptEvents(prompt);
    try {
      for (const item of events) {
        if (controller.signal.aborted) break;
        if (this.permission === "ask" && item.event.type === "tool_execution_start") {
          const args = asRecord(item.event.args);
          const allowed = await this.ask({
            id: `demo-${String(item.event.toolCallId ?? Date.now())}`,
            title: `Allow ${String(item.event.toolName ?? "tool")}?`,
            message: formatArgs(args),
            toolName: String(item.event.toolName ?? "tool"),
            command: typeof args?.command === "string" ? args.command : undefined,
          });
          if (!allowed) {
            this.transcript = applyAgentEvent(this.transcript, {
              type: "tool_execution_end",
              toolCallId: item.event.toolCallId,
              toolName: item.event.toolName,
              result: { content: [{ type: "text", text: "Denied by the user." }] },
              isError: true,
            });
            this.transcript = applyAgentEvent(this.transcript, { type: "agent_settled", aborted: true });
            this.markIdle();
            this.emitSnapshot();
            return;
          }
        }
        await playTimedEvents([item], (event) => {
          this.transcript = applyAgentEvent(this.transcript, event);
          this.emitItems();
        }, controller.signal);
      }
    } finally {
      this.markIdle();
      this.emitSnapshot();
    }
  }

  private ask(request: ApprovalRequest): Promise<boolean> {
    this.approval = request;
    this.emitSnapshot();
    return new Promise((resolve) => {
      this.approvalWaiter = resolve;
    });
  }

  private ensureThread(prompt: string): ThreadInfo {
    const existing = this.threads.find((item) => item.id === this.selectedThreadId);
    if (existing) return existing;
    const thread: ThreadInfo = {
      id: `local-${Date.now()}`,
      projectId: this.currentProject().id,
      name: titleFromPreview(prompt),
      preview: prompt,
      created: Date.now(),
      modified: Date.now(),
      messageCount: 0,
    };
    this.threads = [thread, ...this.threads];
    this.selectedThreadId = thread.id;
    return thread;
  }

  private currentProject(): ProjectInfo {
    return this.projects.find((item) => item.id === this.selectedProjectId) ?? this.projects[0];
  }

  private markIdle(): void {
    this.threads = this.threads.map((thread) =>
      thread.id === this.selectedThreadId ? { ...thread, running: false } : thread,
    );
  }

  private async afterCredentialChange(): Promise<void> {
    await this.auth.stop();
    this.piConfig = loadPiConfig(this.currentProject().path);
    await this.refreshAccounts();
    await this.restartEngine(this.currentProject(), false, true);
  }

  private async afterConfigChange(): Promise<void> {
    this.piConfig = loadPiConfig(this.currentProject().path);
    await this.restartEngine(this.currentProject(), false, true);
    this.emitSnapshot();
  }

  private onAuthEvent(event: { type: string; [key: string]: unknown }): void {
    if (event.type === "prompt") {
      this.pendingPromptId = typeof event.promptId === "string" ? event.promptId : null;
      if (this.login) {
        this.login = { ...this.login, status: "prompt", prompt: asLoginPrompt(event.prompt) };
      }
      this.emitSnapshot();
      return;
    }
    if (event.type === "notify") {
      const notify = asLoginNotify(event.event);
      if (notify && this.login) this.login = { ...this.login, events: [...this.login.events, notify] };
      this.emitSnapshot();
      return;
    }
    if (event.type === "open_url" && typeof event.url === "string") {
      void this.options.openExternal?.(event.url);
    }
  }

  private explainEngineError(error: unknown): string {
    const text = errorMessage(error);
    if (/auth|credential|api key|unauthorized|401|login/i.test(text)) {
      return `${text}\n\nOpen Settings → 账户 / 模型供应商 and sign in from pix.`;
    }
    return text;
  }

  private flush(): void {
    this.options.save({
      theme: this.theme,
      runMode: this.runMode,
      permission: this.permission,
      projects: this.projects,
      lastProjectId: this.selectedProjectId ?? undefined,
    });
  }

  private emitSnapshot(): void {
    const snapshot = this.snapshot();
    for (const listener of this.listeners) listener({ type: "snapshot", snapshot });
  }

  private emitItems(): void {
    for (const listener of this.listeners) {
      listener({
        type: "items",
        items: this.transcript.items,
        diffs: this.transcript.diffs,
        streaming: this.transcript.streaming,
      });
    }
  }
}

function replayInstant(prompt: string, events: ReturnType<typeof recordedPromptEvents>): TranscriptState {
  let state = emptyTranscript();
  state = applyAgentEvent(state, {
    type: "message_start",
    message: { role: "user", content: prompt, timestamp: Date.now() - 4000 },
  });
  for (const item of events) state = applyAgentEvent(state, item.event);
  return state;
}

function asModel(value: unknown): ModelInfo | undefined {
  const record = asRecord(value);
  if (!record || typeof record.id !== "string") return undefined;
  return {
    provider: String(record.provider ?? "unknown"),
    id: record.id,
    name: typeof record.name === "string" ? record.name : record.id,
    contextWindow: typeof record.contextWindow === "number" ? record.contextWindow : undefined,
    reasoning: Boolean(record.reasoning),
  };
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : undefined;
}

function formatArgs(args?: Record<string, unknown>): string {
  if (!args) return "Run this tool?";
  if (typeof args.command === "string") return args.command;
  if (typeof args.path === "string") return args.path;
  try {
    return JSON.stringify(args, null, 2);
  } catch {
    return "Run this tool?";
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
