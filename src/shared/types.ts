export type ThemePreference = "light" | "dark" | "system";
export type RunMode = "local" | "worktree";
export type PermissionMode = "auto" | "ask";
export type ThinkingLevel = "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

export interface ModelInfo {
  provider: string;
  id: string;
  name?: string;
  contextWindow?: number;
  reasoning?: boolean;
}

export interface ProjectInfo {
  id: string;
  path: string;
  name: string;
  lastOpened: number;
}

export interface ThreadInfo {
  id: string;
  projectId: string;
  path?: string;
  name: string;
  preview: string;
  created: number;
  modified: number;
  messageCount: number;
  running?: boolean;
  demo?: boolean;
}

export interface CredentialStatus {
  ready: boolean;
  sources: string[];
  authFile: string;
  guidance: string[];
}

export type AuthMethod = "api_key" | "oauth";

export interface AuthStatusInfo {
  configured: boolean;
  source?: "stored" | "runtime" | "environment" | "fallback" | "models_json_key" | "models_json_command";
  label?: string;
}

export interface AccountProvider {
  id: string;
  name: string;
  apiKey: boolean;
  apiKeyLogin: boolean;
  apiKeyName?: string;
  oauth: boolean;
  oauthName?: string;
  oauthLabel?: string;
  subscription: boolean;
  custom?: boolean;
  status: AuthStatusInfo;
  storedType?: AuthMethod;
}

export type LoginPrompt =
  | { type: "text"; message: string; placeholder?: string }
  | { type: "secret"; message: string; placeholder?: string }
  | { type: "manual_code"; message: string; placeholder?: string }
  | {
      type: "select";
      message: string;
      options: Array<{ id: string; label: string; description?: string }>;
      default?: string;
    };

export type LoginNotify =
  | { type: "info"; message: string; links?: Array<{ url: string; label?: string }> }
  | { type: "auth_url"; url: string; instructions?: string }
  | {
      type: "device_code";
      userCode: string;
      verificationUri: string;
      openBrowserOnConfirm?: boolean;
      copyCodeOnConfirm?: boolean;
      intervalSeconds?: number;
      expiresInSeconds?: number;
    }
  | { type: "progress"; message: string };

export interface LoginSession {
  providerId: string;
  authType: AuthMethod;
  status: "running" | "prompt" | "done" | "error" | "cancelled";
  prompt?: LoginPrompt;
  events: LoginNotify[];
  error?: string;
}

export interface CustomProviderForm {
  id: string;
  name: string;
  baseUrl: string;
  api: string;
  apiKey?: string;
  authHeader?: boolean;
  modelsText: string;
}

export interface CustomProviderView {
  id: string;
  name?: string;
  baseUrl?: string;
  api?: string;
  authHeader?: boolean;
  apiKeyPresent: boolean;
  apiKeyHint: string;
  models: Array<{ id: string; name?: string; api?: string }>;
}

export type ConfigScope = "user" | "project";
export type ConfigKind = "settings" | "mcp" | "keybindings" | "models" | "agents" | "system" | "appendSystem";

export interface PiConfigSnapshot {
  agentDir: string;
  projectDir: string | null;
  projectTrusted: boolean;
  userSettings: Record<string, unknown>;
  projectSettings: Record<string, unknown>;
  userMcpText: string;
  projectMcpText: string;
  keybindingsText: string;
  models: CustomProviderView[];
  userAgents: string;
  userSystem: string;
  userAppend: string;
  projectSystem: string;
  projectAppend: string;
  errors: string[];
}

export interface FileDiff {
  path: string;
  tool: string;
  additions: number;
  deletions: number;
  hunks: DiffHunk[];
  patch?: string;
}

export interface DiffHunk {
  header: string;
  lines: DiffLine[];
}

export interface DiffLine {
  type: "context" | "add" | "del" | "meta";
  text: string;
  oldNo?: number;
  newNo?: number;
}

export type ContentBlock =
  | { type: "text"; text: string }
  | { type: "thinking"; text: string }
  | { type: "toolCall"; id: string; name: string; argumentsText: string; arguments?: unknown };

export type TranscriptItem =
  | { kind: "user"; id: string; text: string; timestamp: number }
  | {
      kind: "assistant";
      id: string;
      blocks: ContentBlock[];
      streaming: boolean;
      model?: string;
      provider?: string;
      timestamp: number;
      error?: string;
    }
  | {
      kind: "tool";
      id: string;
      toolCallId: string;
      name: string;
      args?: unknown;
      output: string;
      status: "running" | "done" | "error";
      durationMs?: number;
      diff?: FileDiff;
      timestamp: number;
    }
  | { kind: "notice"; id: string; text: string; tone?: "info" | "warning" | "danger"; timestamp: number };

export interface ApprovalRequest {
  id: string;
  title: string;
  message: string;
  toolName?: string;
  command?: string;
}

export interface SessionStatsSnapshot {
  tokens?: number;
  contextWindow?: number;
  percent?: number | null;
  cost?: number;
  branch?: string;
}

export interface AppSnapshot {
  theme: ThemePreference;
  resolvedTheme: "light" | "dark";
  runMode: RunMode;
  permission: PermissionMode;
  thinkingLevel: ThinkingLevel;
  thinkingLevels: ThinkingLevel[];
  models: ModelInfo[];
  model?: ModelInfo;
  projects: ProjectInfo[];
  threads: ThreadInfo[];
  selectedProjectId: string | null;
  selectedThreadId: string | null;
  items: TranscriptItem[];
  diffs: FileDiff[];
  streaming: boolean;
  credentials: CredentialStatus;
  accounts: AccountProvider[];
  login: LoginSession | null;
  piConfig: PiConfigSnapshot;
  approval: ApprovalRequest | null;
  stats: SessionStatsSnapshot;
  engine: "pi-rpc" | "demo";
  statusMessage?: string;
  error?: string | null;
}

export type PixEvent =
  | { type: "snapshot"; snapshot: AppSnapshot }
  | { type: "items"; items: TranscriptItem[]; diffs: FileDiff[]; streaming: boolean }
  | { type: "approval"; approval: ApprovalRequest | null }
  | { type: "error"; message: string };

export interface SendOptions {
  streamingBehavior?: "steer" | "followUp";
}

export interface PixBridge {
  getSnapshot(): Promise<AppSnapshot>;
  openFolder(): Promise<ProjectInfo | null>;
  addFolder(folderPath: string): Promise<ProjectInfo>;
  selectProject(projectId: string): Promise<void>;
  newThread(): Promise<ThreadInfo>;
  openThread(threadId: string): Promise<void>;
  sendPrompt(text: string, options?: SendOptions): Promise<void>;
  abort(): Promise<void>;
  setModel(provider: string, modelId: string): Promise<void>;
  setThinkingLevel(level: ThinkingLevel): Promise<void>;
  setPermission(mode: PermissionMode): Promise<void>;
  setRunMode(mode: RunMode): Promise<void>;
  setTheme(theme: ThemePreference): Promise<void>;
  respondApproval(id: string, decision: "allow" | "deny"): Promise<void>;
  refresh(): Promise<void>;
  refreshAccounts(): Promise<void>;
  startLogin(providerId: string, authType: AuthMethod, apiKey?: string): Promise<void>;
  answerLogin(value: string): Promise<void>;
  cancelLogin(): Promise<void>;
  logoutProvider(providerId: string): Promise<void>;
  upsertCustomProvider(form: CustomProviderForm): Promise<void>;
  removeCustomProvider(providerId: string): Promise<void>;
  patchSetting(scope: ConfigScope, path: string, value: unknown): Promise<void>;
  writeConfigText(kind: Exclude<ConfigKind, "settings" | "models">, scope: ConfigScope, text: string): Promise<void>;
  openExternal(url: string): Promise<void>;
  onEvent(listener: (event: PixEvent) => void): () => void;
}
