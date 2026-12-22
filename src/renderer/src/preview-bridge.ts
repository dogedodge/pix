import { DEMO_MODELS, demoThreads, playTimedEvents, recordedPromptEvents } from "../../shared/demo";
import { titleFromPreview } from "../../shared/format";
import { applyAgentEvent, emptyTranscript } from "../../shared/transcript";
import type {
  AppSnapshot,
  ApprovalRequest,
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
        "In a terminal, run `pi` then `/login` and pick a provider.",
        "Or export ANTHROPIC_API_KEY / OPENAI_API_KEY / OPENROUTER_API_KEY.",
        "You can still replay a local demo thread without a key.",
      ],
    },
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

export function createPreviewBridge(): PixBridge {
  const search = new URLSearchParams(window.location.search);
  if (search.get("view") === "thread") {
    selectedThreadId = "demo-thread-greet";
    loadDemoThread("demo-thread-greet");
  }
  if (search.get("theme") === "dark") theme = "dark";
  if (search.get("theme") === "light") theme = "light";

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
      emit();
    },
    async setThinkingLevel(level) {
      thinkingLevel = level;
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
    onEvent(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

