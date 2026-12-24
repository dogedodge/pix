export type FieldKind = "boolean" | "string" | "number" | "enum" | "string[]" | "json" | "disabled-number";
export type FieldScope = "user" | "project" | "both";

export interface SettingField {
  path: string;
  label: string;
  description: string;
  group: string;
  kind: FieldKind;
  scope: FieldScope;
  terminalOnly?: boolean;
  options?: Array<{ value: string; label: string }>;
  min?: number;
  max?: number;
}

const thinking = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
const queue = ["one-at-a-time", "all"] as const;

export const SETTING_FIELDS: SettingField[] = [
  {
    path: "defaultProvider",
    label: "Default provider",
    description: "Startup AI provider id.",
    group: "Model and thinking",
    kind: "string",
    scope: "both",
  },
  {
    path: "defaultModel",
    label: "Default model",
    description: "Startup model id.",
    group: "Model and thinking",
    kind: "string",
    scope: "both",
  },
  {
    path: "defaultThinkingLevel",
    label: "Thinking level",
    description: "Startup thinking level.",
    group: "Model and thinking",
    kind: "enum",
    scope: "both",
    options: thinking.map((value) => ({ value, label: value })),
  },
  {
    path: "modelThinkingLevels",
    label: "Per-model thinking",
    description: "Startup thinking levels keyed by provider/modelId.",
    group: "Model and thinking",
    kind: "json",
    scope: "both",
  },
  {
    path: "thinkingBudgets",
    label: "Thinking budgets",
    description: "Token budgets for minimal, low, medium, and high.",
    group: "Model and thinking",
    kind: "json",
    scope: "both",
  },
  {
    path: "enabledModels",
    label: "Enabled models",
    description: "Patterns for startup selection and cycling, same as --models.",
    group: "Model and thinking",
    kind: "string[]",
    scope: "both",
  },
  {
    path: "hideThinkingBlock",
    label: "Hide thinking",
    description: "Hide thinking blocks in the transcript.",
    group: "Model and thinking",
    kind: "boolean",
    scope: "both",
  },
  {
    path: "cacheWarming",
    label: "Cache warming",
    description: "Keep eligible provider prompt caches warm.",
    group: "Model and thinking",
    kind: "enum",
    scope: "user",
    options: [
      { value: "off", label: "off" },
      { value: "streaming", label: "streaming" },
      { value: "idle", label: "idle" },
    ],
  },
  {
    path: "notices.cacheMisses",
    label: "Notice: cache misses",
    description: "Show when a response re-bills a significant prompt-cache miss.",
    group: "Model and thinking",
    kind: "boolean",
    scope: "both",
  },
  {
    path: "notices.cacheWarming",
    label: "Notice: cache warming",
    description: "Show the cost of cache warming requests.",
    group: "Model and thinking",
    kind: "boolean",
    scope: "both",
  },
  {
    path: "notices.compactionCosts",
    label: "Notice: compaction costs",
    description: "Show the cost of compactions and branch summaries.",
    group: "Model and thinking",
    kind: "boolean",
    scope: "both",
  },
  {
    path: "notices.reasoningDrops",
    label: "Notice: reasoning drops",
    description: "Show when a provider drops reasoning items.",
    group: "Model and thinking",
    kind: "boolean",
    scope: "both",
  },
  {
    path: "steeringMode",
    label: "Steering mode",
    description: "How queued steering messages are delivered.",
    group: "Interaction",
    kind: "enum",
    scope: "both",
    options: queue.map((value) => ({ value, label: value })),
  },
  {
    path: "followUpMode",
    label: "Follow-up mode",
    description: "How queued follow-up messages are delivered.",
    group: "Interaction",
    kind: "enum",
    scope: "both",
    options: queue.map((value) => ({ value, label: value })),
  },
  {
    path: "externalEditor",
    label: "External editor",
    description: "Command opened by the external-editor keybinding.",
    group: "Interaction",
    kind: "string",
    scope: "both",
  },
  {
    path: "doubleEscapeAction",
    label: "Double Escape",
    description: "Action for double Escape with an empty editor.",
    group: "Interaction",
    kind: "enum",
    scope: "both",
    options: [
      { value: "tree", label: "tree" },
      { value: "fork", label: "fork" },
      { value: "none", label: "none" },
    ],
  },
  {
    path: "treeFilterMode",
    label: "Tree filter",
    description: "Initial filter used by /tree.",
    group: "Interaction",
    kind: "enum",
    scope: "both",
    options: ["default", "no-tools", "user-only", "labeled-only", "all"].map((value) => ({ value, label: value })),
  },
  {
    path: "defaultProjectTrust",
    label: "Default project trust",
    description: "Fallback project-trust behavior. User settings only.",
    group: "Interaction",
    kind: "enum",
    scope: "user",
    options: [
      { value: "ask", label: "ask" },
      { value: "always", label: "always" },
      { value: "never", label: "never" },
    ],
  },
  {
    path: "defaultTools",
    label: "Default tools",
    description: "Tools enabled at startup. Plain names replace defaults; +name / -name modify.",
    group: "Tools",
    kind: "string[]",
    scope: "both",
  },
  {
    path: "codemode.mode",
    label: "Codemode",
    description: "How the codemode tool presents tools while it is active.",
    group: "Tools",
    kind: "enum",
    scope: "both",
    options: [
      { value: "on", label: "on" },
      { value: "only", label: "only" },
    ],
  },
  {
    path: "codemode.inlineBudget",
    label: "Codemode inline budget",
    description: "Estimated tokens the codemode prompt section may spend on declarations.",
    group: "Tools",
    kind: "number",
    scope: "both",
    min: 0,
  },
  {
    path: "sessionDir",
    label: "Session directory",
    description: "Session storage directory. Relative paths resolve from the working directory.",
    group: "Sessions",
    kind: "string",
    scope: "both",
  },
  {
    path: "sessionShareDestination",
    label: "Share destination",
    description: "Destination used by /share.",
    group: "Sessions",
    kind: "enum",
    scope: "both",
    options: [
      { value: "auto", label: "auto" },
      { value: "gist", label: "gist" },
      { value: "radius", label: "radius" },
    ],
  },
  {
    path: "compaction.enabled",
    label: "Compaction",
    description: "Enable automatic compaction.",
    group: "Sessions",
    kind: "boolean",
    scope: "both",
  },
  {
    path: "compaction.reserveTokens",
    label: "Compaction reserve tokens",
    description: "Free context tokens below which automatic compaction starts.",
    group: "Sessions",
    kind: "number",
    scope: "both",
    min: 0,
  },
  {
    path: "compaction.keepRecentTokens",
    label: "Keep recent tokens",
    description: "Recent tokens retained without summarization.",
    group: "Sessions",
    kind: "number",
    scope: "both",
    min: 0,
  },
  {
    path: "compaction.modelOverrides",
    label: "Compaction model overrides",
    description: "Per-model compaction token settings keyed by provider/modelId.",
    group: "Sessions",
    kind: "json",
    scope: "both",
  },
  {
    path: "branchSummary.reserveTokens",
    label: "Branch summary reserve",
    description: "Tokens reserved when summarizing branch history.",
    group: "Sessions",
    kind: "number",
    scope: "both",
    min: 0,
  },
  {
    path: "branchSummary.skipPrompt",
    label: "Skip branch-summary prompt",
    description: "Skip the branch-summary prompt and default to no summary.",
    group: "Sessions",
    kind: "boolean",
    scope: "both",
  },
  {
    path: "transport",
    label: "Transport",
    description: "Preferred transport for providers that support several.",
    group: "Network",
    kind: "enum",
    scope: "both",
    options: ["auto", "sse", "websocket", "websocket-cached"].map((value) => ({ value, label: value })),
  },
  {
    path: "httpProxy",
    label: "HTTP proxy",
    description: "Proxy URL applied as HTTP_PROXY and HTTPS_PROXY. User settings only.",
    group: "Network",
    kind: "string",
    scope: "user",
  },
  {
    path: "httpIdleTimeoutMs",
    label: "HTTP idle timeout",
    description: "Header and body idle timeout in milliseconds, or disabled.",
    group: "Network",
    kind: "disabled-number",
    scope: "both",
    min: 0,
  },
  {
    path: "websocketConnectTimeoutMs",
    label: "WebSocket connect timeout",
    description: "WebSocket connection timeout in milliseconds, or disabled.",
    group: "Network",
    kind: "disabled-number",
    scope: "both",
    min: 0,
  },
  {
    path: "retry.enabled",
    label: "Retry",
    description: "Automatic agent-level retry for transient failures.",
    group: "Network",
    kind: "boolean",
    scope: "both",
  },
  {
    path: "retry.maxRetries",
    label: "Max retries",
    description: "Maximum agent-level retry attempts.",
    group: "Network",
    kind: "number",
    scope: "both",
    min: 0,
  },
  {
    path: "retry.baseDelayMs",
    label: "Retry base delay",
    description: "Initial exponential-backoff delay in milliseconds.",
    group: "Network",
    kind: "number",
    scope: "both",
    min: 0,
  },
  {
    path: "retry.maxAgentDelayMs",
    label: "Retry max delay",
    description: "Maximum agent-level retry delay in milliseconds.",
    group: "Network",
    kind: "number",
    scope: "both",
    min: 0,
  },
  {
    path: "shellPath",
    label: "Shell path",
    description: "Custom shell executable. Supports a leading ~.",
    group: "Shell",
    kind: "string",
    scope: "both",
  },
  {
    path: "shellCommandPrefix",
    label: "Shell command prefix",
    description: "Prefix prepended to every shell command.",
    group: "Shell",
    kind: "string",
    scope: "both",
  },
  {
    path: "npmCommand",
    label: "npm command",
    description: "Command and arguments used for npm package lookup.",
    group: "Shell",
    kind: "string[]",
    scope: "both",
  },
  {
    path: "selfUpdateCommand",
    label: "Self-update command",
    description: "Command pi update runs. User settings only.",
    group: "Shell",
    kind: "string[]",
    scope: "user",
  },
  {
    path: "packages",
    label: "Packages",
    description: "npm, git, or local Pi package sources.",
    group: "Resources",
    kind: "json",
    scope: "both",
  },
  {
    path: "extensions",
    label: "Extensions",
    description: "Extension files or directories. Built-ins use builtin:name.",
    group: "Resources",
    kind: "string[]",
    scope: "both",
  },
  {
    path: "skills",
    label: "Skills",
    description: "Skill files or directories.",
    group: "Resources",
    kind: "string[]",
    scope: "both",
  },
  {
    path: "prompts",
    label: "Prompts",
    description: "Prompt-template files or directories.",
    group: "Resources",
    kind: "string[]",
    scope: "both",
  },
  {
    path: "themes",
    label: "Themes",
    description: "Theme files or directories.",
    group: "Resources",
    kind: "string[]",
    scope: "both",
  },
  {
    path: "enableSkillCommands",
    label: "Skill commands",
    description: "Register skills as /skill:name commands.",
    group: "Resources",
    kind: "boolean",
    scope: "both",
  },
  {
    path: "collapseChangelog",
    label: "Collapse changelog",
    description: "Show a condensed changelog after an update.",
    group: "Updates",
    kind: "boolean",
    scope: "both",
  },
  {
    path: "enableAnalytics",
    label: "Analytics",
    description: "Opt in to analytics data sharing.",
    group: "Updates",
    kind: "boolean",
    scope: "both",
  },
  {
    path: "warnings.anthropicExtraUsage",
    label: "Anthropic extra-usage warning",
    description: "Warn when Anthropic subscription authentication may use paid extra usage.",
    group: "Updates",
    kind: "boolean",
    scope: "both",
  },
  {
    path: "images.autoResize",
    label: "Auto-resize images",
    description: "Resize images to at most 2000×2000 before sending them to a model.",
    group: "Images",
    kind: "boolean",
    scope: "both",
  },
  {
    path: "images.blockImages",
    label: "Block images",
    description: "Prevent images from being sent to models.",
    group: "Images",
    kind: "boolean",
    scope: "both",
  },
  {
    path: "theme",
    label: "TUI theme",
    description: "Built-in or custom terminal theme name. Terminal-only.",
    group: "Terminal",
    kind: "string",
    scope: "both",
    terminalOnly: true,
  },
  {
    path: "quietStartup",
    label: "Quiet startup",
    description: "Hide the TUI startup header and/or loaded-resource listing.",
    group: "Terminal",
    kind: "enum",
    scope: "both",
    terminalOnly: true,
    options: [
      { value: "false", label: "off" },
      { value: "true", label: "true" },
      { value: "header", label: "header" },
    ],
  },
  {
    path: "tuiMode",
    label: "TUI mode",
    description: "Interactive terminal UI mode.",
    group: "Terminal",
    kind: "enum",
    scope: "both",
    terminalOnly: true,
    options: [
      { value: "regular", label: "regular" },
      { value: "fullscreen", label: "fullscreen" },
    ],
  },
  {
    path: "fullscreenExitOutput",
    label: "Fullscreen exit output",
    description: "Output printed when fullscreen mode exits.",
    group: "Terminal",
    kind: "enum",
    scope: "both",
    terminalOnly: true,
    options: [
      { value: "transcript", label: "transcript" },
      { value: "resume-hint", label: "resume-hint" },
    ],
  },
  {
    path: "showHardwareCursor",
    label: "Hardware cursor",
    description: "Use the terminal cursor instead of Pi's drawn cursor.",
    group: "Terminal",
    kind: "boolean",
    scope: "both",
    terminalOnly: true,
  },
  {
    path: "markdown.mermaid",
    label: "Mermaid",
    description: "Mermaid rendering mode in the TUI.",
    group: "Terminal",
    kind: "enum",
    scope: "both",
    terminalOnly: true,
    options: [
      { value: "off", label: "off" },
      { value: "final", label: "final" },
      { value: "streaming", label: "streaming" },
    ],
  },
];

export const CHAT_APIS = [
  "openai-completions",
  "openai-responses",
  "openai-codex-responses",
  "anthropic-messages",
  "google-generative-ai",
  "google-vertex",
  "mistral-conversations",
  "bedrock-converse-stream",
  "azure-openai-responses",
] as const;

export function fieldByPath(path: string): SettingField | undefined {
  return SETTING_FIELDS.find((field) => field.path === path);
}

export function validateSetting(path: string, value: unknown): string | undefined {
  const field = fieldByPath(path);
  if (!field) return "Unknown setting";
  if (value === undefined || value === null || value === "") return undefined;
  switch (field.kind) {
    case "boolean":
      return typeof value === "boolean" ? undefined : "Expected a boolean";
    case "string":
      return typeof value === "string" ? undefined : "Expected a string";
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value)) return "Expected a number";
      if (field.min != null && value < field.min) return `Minimum is ${field.min}`;
      if (field.max != null && value > field.max) return `Maximum is ${field.max}`;
      if (!Number.isSafeInteger(value) && (path.includes("Tokens") || path.includes("Retries"))) {
        return "Expected a safe integer";
      }
      return undefined;
    case "enum":
      if (field.path === "quietStartup") {
        if (value === true || value === false || value === "header") return undefined;
        if (value === "true" || value === "false") return undefined;
        return "Expected false, true, or header";
      }
      return field.options?.some((option) => option.value === value) ? undefined : "Invalid option";
    case "string[]":
      if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) return "Expected a string list";
      return undefined;
    case "json":
      return Array.isArray(value) || (value && typeof value === "object") ? undefined : "Expected JSON";
    case "disabled-number":
      if (value === "disabled" || value === 0) return undefined;
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "Expected a number or disabled";
      return undefined;
    default:
      return undefined;
  }
}

export function coerceSetting(field: SettingField, raw: string): unknown {
  const text = raw.trim();
  if (!text) return undefined;
  switch (field.kind) {
    case "boolean":
      return text === "true";
    case "number": {
      const next = Number(text);
      return Number.isFinite(next) ? next : text;
    }
    case "string[]":
      return text.split(",").map((item) => item.trim()).filter(Boolean);
    case "json":
      return JSON.parse(text);
    case "disabled-number":
      if (text === "disabled") return "disabled";
      return Number(text);
    case "enum":
      if (field.path === "quietStartup") {
        if (text === "true") return true;
        if (text === "false") return false;
      }
      return text;
    default:
      return text;
  }
}

export function displaySetting(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "boolean" || typeof value === "number") return String(value);
  return JSON.stringify(value);
}
