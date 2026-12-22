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
  onEvent(listener: (event: PixEvent) => void): () => void;
}
